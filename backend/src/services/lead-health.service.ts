import { indiaLocalDate } from "../domain/chat-hours.js";
import { wonStageMedians } from "../domain/lead-benchmarks.js";
import { indiaDateStart } from "../domain/lead-follow-up.js";
import { computeLeadHealth, isScoredLeadStage, type LeadHealthActivity } from "../domain/lead-health.js";
import type { LeadHealth } from "../contracts/lead-health.js";
import type { AppRepository, LeadActivityRecord, LeadRecord } from "../repositories/types.js";
import type { AuditService } from "./audit.service.js";
import { loadClosedDealFacts } from "./sales-benchmark-data.js";
import { systemClock, type Clock } from "./workflow.js";

/** Audit actor for band changes found by the daily run, like the other scheduled jobs' system actors. */
export const LEAD_HEALTH_SYSTEM_ACTOR_ID = "system:lead-health";
/** The daily run starts at the first tick at or after 09:00 Asia/Kolkata. */
export const LEAD_HEALTH_DAILY_RUN_MINUTE = 9 * 60;

export type WonStageMedians = ReturnType<typeof wonStageMedians>;
type HealthAudit = Pick<AuditService, "append">;

export interface LeadHealthRecalculation {
  /** The repository of the transaction that changed the lead. */
  tx: AppRepository;
  audit: HealthAudit;
  leadId: string;
  /** Recorded on the audit row when the band changes. */
  actorId: string;
  now: Date;
  /** The lead as the caller's last write in this transaction returned it; read (and claimed) here when omitted. */
  lead?: LeadRecord;
  /** Follow-ups appended in this transaction, in case the repository's read does not see them yet. */
  pendingActivities?: readonly LeadActivityRecord[];
  /** Won-deal medians loaded once for a batch; loaded here when omitted. */
  wonMedians?: WonStageMedians;
  /** The lead was created in this transaction: its first score is part of the creation, not a band change to audit. */
  created?: boolean;
}

const band = (health: LeadHealth | null | undefined) => health?.band ?? null;
// Follow-ups saved before the follow-up log carry a free-text type; the score only ever matches the known keys.
const healthActivities = (activities: readonly LeadActivityRecord[]) => activities as unknown as readonly LeadHealthActivity[];

/**
 * Recalculate one lead's stored health inside the transaction that changed it.
 * Writes only `health`; a band change on an existing lead (including to or from no score) adds one `lead_updated` audit row.
 */
export async function recalculateLeadHealth(input: LeadHealthRecalculation): Promise<LeadRecord> {
  const { tx, leadId, now } = input;
  // An empty write returns the lead as this transaction sees it and holds it against concurrent writers.
  const lead = input.lead ?? await tx.updateLead(leadId, {});
  const previous = lead.health ?? null;
  let health: LeadHealth | null = null;
  if (isScoredLeadStage(lead.stage)) {
    const stored = await tx.listLeadActivities(leadId);
    const known = new Set(stored.map((activity) => activity.id));
    const activities = [...stored, ...(input.pendingActivities ?? []).filter((activity) => !known.has(activity.id))];
    const wonMedians = input.wonMedians ?? wonStageMedians(await loadClosedDealFacts(tx));
    health = computeLeadHealth({ lead, evidence: await tx.actionEvidence(leadId, now), activities: healthActivities(activities), wonMedians, now });
  }
  if (previous === null && health === null) return lead;
  const saved = await tx.updateLead(leadId, { health });
  if (!input.created && band(previous) !== band(health)) await input.audit.append({ actorId: input.actorId, action: "lead_updated", entityType: "lead",
    entityId: leadId, occurredAt: now.toISOString(), oldValues: { healthBand: band(previous) }, newValues: { healthBand: band(health) } }, tx);
  return saved;
}

export interface LeadHealthRunReport {
  event: "lead_health_recalculation";
  startedAt: string;
  leads: number;
  failed: number;
}
export interface LeadHealthService {
  /** Recalculate one lead inside the caller's transaction. */
  recalculate(leadId: string, tx: AppRepository, options?: { actorId?: string; lead?: LeadRecord; pendingActivities?: readonly LeadActivityRecord[] }): Promise<LeadRecord>;
  /** Recalculate every lead in a scored stage, each in its own transaction. Safe to run again. */
  recalculateAll(): Promise<LeadHealthRunReport>;
  /** Run `recalculateAll` when it has not yet run for today's Asia/Kolkata date and the daily time has passed. */
  tick(): Promise<void>;
  start(): void;
  stop(): void;
}

export function createLeadHealthService(options: {
  repository: AppRepository;
  audit: HealthAudit;
  clock?: Clock;
  onReport?: (report: LeadHealthRunReport) => void;
}): LeadHealthService {
  const { repository, audit } = options;
  const clock = options.clock ?? systemClock;
  // Reports carry only a timestamp and counts.
  const report = options.onReport ?? ((value: LeadHealthRunReport) => { if (value.failed > 0) console.warn(JSON.stringify(value)); });
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastRunDate: string | null = null;
  let running: Promise<void> | null = null;
  return {
    recalculate(leadId, tx, extra = {}) {
      return recalculateLeadHealth({ tx, audit, leadId, actorId: extra.actorId ?? LEAD_HEALTH_SYSTEM_ACTOR_ID, now: clock(),
        lead: extra.lead, pendingActivities: extra.pendingActivities });
    },
    async recalculateAll() {
      const now = clock();
      const ids = await repository.listScoredStageLeadIds();
      // Closed deals do not change while open leads are rescored, so the medians are loaded once per run.
      const wonMedians = wonStageMedians(await loadClosedDealFacts(repository));
      let failed = 0;
      for (const leadId of ids) {
        try {
          await repository.runInTransaction((tx) => recalculateLeadHealth({ tx, audit, leadId, actorId: LEAD_HEALTH_SYSTEM_ACTOR_ID, now, wonMedians }));
        } catch {
          // One lead that cannot be rescored must not stop the rest; it keeps its last score and calculation time.
          failed += 1;
        }
      }
      const result: LeadHealthRunReport = { event: "lead_health_recalculation", startedAt: now.toISOString(), leads: ids.length, failed };
      report(result);
      return result;
    },
    tick() {
      if (running) return running;
      const at = clock();
      const today = indiaLocalDate(at);
      const minute = (at.getTime() - indiaDateStart(today).getTime()) / 60_000;
      if (lastRunDate === today || minute < LEAD_HEALTH_DAILY_RUN_MINUTE) return Promise.resolve();
      running = this.recalculateAll().then(() => { lastRunDate = today; }).finally(() => { running = null; });
      return running;
    },
    start() {
      if (timer) return;
      // Catch up at startup whatever the hour: leads that were never scored, or changed while the
      // process was down, would otherwise show no score until the next daily run.
      if (!running) {
        running = this.recalculateAll().then(() => {
          const at = clock();
          const today = indiaLocalDate(at);
          if ((at.getTime() - indiaDateStart(today).getTime()) / 60_000 >= LEAD_HEALTH_DAILY_RUN_MINUTE) lastRunDate = today;
        }).finally(() => { running = null; });
        void running.catch(() => {});
      }
      timer = setInterval(() => { void this.tick().catch(() => {}); }, 60_000);
      timer.unref();
    },
    stop() { if (timer) clearInterval(timer); timer = undefined; }
  };
}
