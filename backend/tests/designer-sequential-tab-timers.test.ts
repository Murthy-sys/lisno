import { describe, expect, it } from "vitest";
import { projectWorkflowStageTiming } from "../src/domain/design-workflow-timing.js";
import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { CALENDAR_DAY_MS as DAY, emptyDesignWorkflowState } from "../src/domain/design-workflow-state.js";
import { projectOperationalStage } from "../src/services/design-workflow-state.service.js";

const date = (day: number) => new Date(Date.parse("2026-09-07T10:00:00Z") + day * DAY).toISOString();
const stages = createProjectDesignWorkflow("timers");
const designer = { designer: true, client: false, sales: false, finance: false, representative: false, manager: false };
function setup() {
  const state = emptyDesignWorkflowState("timers");
  const timing = (index: number, at: number, kickoff: string | null = date(0)) =>
    projectOperationalStage(stages[index]!, state, designer, new Date(date(at)), "designer", undefined, {
      paymentStatus: "awaiting_payment",
      kickoffTiming: { startsAt: kickoff, waitingReason: "Waiting for Designer assignment." },
      designTiming: { timezone: "Asia/Kolkata", duration: { workdays: 20, status: "calculated" } },
      keyCollectionAppointment: { mode: "within_48_hours", confirmedAt: date(0), deadlineAt: date(2),
        originalDeadlineAt: date(2), receivedAt: null, handedOverAt: null, completedAt: null,
        remainingMs: 0, overdue: true }
    }).timing;
  return { state, timing };
}

describe("Designer sequential tab timers", () => {
  it("keeps the kickoff clock independent of payment, future events, appointment dates and tab visits", () => {
    const { state, timing } = setup();
    expect(timing(0, 0, null)).toMatchObject({ state: "waiting", unavailableReason: "Waiting for Designer assignment." });
    expect(timing(0, 0, date(1))).toMatchObject({ state: "waiting", startsAt: null });
    expect(timing(0, 1)).toMatchObject({ state: "running", startsAt: date(0), remainingMs: 2 * DAY });
    expect(state.initialPaymentAt).toBeNull();
    state.initialPaymentAt = date(2);
    expect(timing(0, 4)).toMatchObject({ originalTargetAt: date(3), remainingMs: 0 });
    for (const index of [1, 2, 3, 4, 5]) {
      expect(timing(index, 4)).toMatchObject({ state: "waiting", startsAt: null, remainingMs: null, targetAt: null, band: null });
    }
    state.stages.internal_kickoff = { timingBasis: "sequential", completedAt: date(4) };
    expect(timing(0, 8)).toMatchObject({ state: "completed", startsAt: date(0), endsAt: date(4) });
    expect(timing(1, 4)).toMatchObject({ state: "running", startsAt: date(4), remainingMs: 2 * DAY });
    state.stages.client_kickoff = { scheduledAt: date(5) };
    expect(timing(2, 6).state).toBe("waiting");
    state.stages.client_kickoff.completedAt = date(5);
    expect(timing(2, 6)).toMatchObject({ state: "paused", startsAt: date(5), targetAt: "2026-09-15T18:30:00.000Z", remainingMs: 2 * DAY });
  });

  it("starts the upload allowance only after furniture completion and keeps the overall allowance intact", () => {
    const { state, timing } = setup();
    state.initialPaymentAt = date(0);
    state.stages = { internal_kickoff: { completedAt: date(0) }, client_kickoff: { completedAt: date(1) },
      key_collection: { completedAt: date(2), handedOverAt: date(2) } };
    expect(timing(3, 3).state).toBe("waiting");
    state.stages.key_collection!.receivedAt = date(3);
    expect(timing(3, 3)).toMatchObject({ startsAt: date(3), remainingMs: DAY * 3 });
    state.stages.site_measurement = { completedAt: date(4) };
    state.pauses.push({ startedAt: date(5), endedAt: date(6) });
    expect(timing(4, 7)).toMatchObject({ state: "running", designerElapsedMs: 37 * 3_600_000, targetAt: null, slaAllowanceMs: null });
    expect(timing(5, 7)).toMatchObject({ state: "waiting", targetAt: null });
    state.stages.existing_furniture_dimensions = { completedAt: date(7) };
    expect(timing(4, 9)).toMatchObject({ state: "completed", endsAt: date(7), designerElapsedMs: 37 * 3_600_000 });
    expect(timing(5, 7)).toMatchObject({ state: "running", startsAt: date(7), remainingMs: 10 * DAY });
    expect(state.initialPaymentAt).toBe(date(0));
  });
});

describe("Designer stage weekends in the project timezone", () => {
  const hour = 3_600_000;
  const cutoff = Date.parse("2026-12-12T07:30:00Z");
  const resume = Date.parse("2026-12-13T18:30:00Z");
  const iso = (at: number) => new Date(at).toISOString();
  const stage = (now: number, start = cutoff - hour / 2) => ({
    state: emptyDesignWorkflowState("timers"), now, startsAt: iso(start), completedAt: null,
    legacyCompleted: false, historicalAllowance: false, notApplicable: false, sequentialDesigner: true, manager: true,
    designTiming: { timezone: "Asia/Kolkata", duration: { workdays: 20, status: "calculated" as const } }
  });

  it.each(["internal_kickoff", "client_kickoff", "key_collection", "site_measurement",
    "existing_furniture_dimensions", "space_planning_tentative_look_feel"] as const)("freezes %s until Monday", type => {
    const clock = (at: number) => projectWorkflowStageTiming({ ...stage(at), type }).timing;
    expect(clock(cutoff - 1000)).toMatchObject({ state: "running", nextTransitionAt: iso(cutoff) });
    const paused = clock(cutoff);
    expect(paused).toMatchObject({ state: "paused", nextTransitionAt: iso(resume) });
    expect(clock(resume - 1)).toEqual(paused);
    expect(clock(resume)).toMatchObject({ state: "running", remainingMs: paused.remainingMs });
    const after = clock(resume + hour / 2);
    if (type === "existing_furniture_dimensions") expect(after.designerElapsedMs).toBe(hour);
    else expect(after.remainingMs).toBe(after.slaAllowanceMs! - hour);
  });

  it("merges overlapping site pauses with the weekend and suppresses automatic resume during a site pause", () => {
    const input = { ...stage(resume + hour / 2), type: "internal_kickoff" as const };
    input.state.pauses.push({ startedAt: iso(cutoff - hour / 4), endedAt: iso(resume) },
      { startedAt: iso(cutoff), endedAt: iso(resume + hour / 4) });
    const { timing } = projectWorkflowStageTiming(input);
    expect(timing.designerElapsedMs).toBe(hour / 2);
    expect(Date.parse(timing.targetAt!)).toBe(Date.parse(timing.originalTargetAt!) + hour / 2);
    input.state.pauses.push({ startedAt: iso(resume + hour / 3), endedAt: null });
    expect(projectWorkflowStageTiming(input).timing).not.toHaveProperty("nextTransitionAt");
  });

  it("retains overdue status and stops reminders until Monday", () => {
    const input = { ...stage(cutoff, cutoff - 5 * DAY - hour), type: "internal_kickoff" as const };
    expect(projectWorkflowStageTiming(input)).toMatchObject({ timing: { state: "paused", band: "Overdue" }, reminder: null });
    expect(projectWorkflowStageTiming({ ...input, now: resume }).reminder?.dueAt).toBe(iso(cutoff - hour));
    expect(projectWorkflowStageTiming({ ...input, designTiming: undefined }).timing.unavailableReason).toMatch(/time zone/);
  });
});
