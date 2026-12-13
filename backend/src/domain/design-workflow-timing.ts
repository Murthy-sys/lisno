import type { DesignerAssignmentDesignTiming, KeyCollectionAppointmentView } from "../contracts/designer-assignment.js";
import { calculateWorkflowWorkdays, WORKFLOW_TIMELINE_MAX_DAYS, WORKFLOW_TIMELINE_PERCENTAGES } from "../contracts/workflow-timelines.js";
import type { DesignStageType } from "./design-workflow.js";
import { CALENDAR_DAY_MS as DAY, workflowIsPaused, workflowPausedMs, workflowStageElapsedMs, type DesignWorkflowState } from "./design-workflow-state.js";
import { designerWeekendCalendar, designWorkdayCalendar } from "./designer-workday-countdown.js";

export const DESIGN_STAGE_ALLOCATION_POLICY = "design_stage_allocation";
export const INTERNAL_KICKOFF_DAYS = 3;
export const CLIENT_KICKOFF_DAYS = 2;
export const KEY_COLLECTION_DAYS = 2;
const MEASUREMENT_SHARE = 15;
const MAX_DESIGN_WORKDAYS = calculateWorkflowWorkdays(WORKFLOW_TIMELINE_MAX_DAYS, WORKFLOW_TIMELINE_PERCENTAGES.at(-1)!);
const FIXED_ALLOCATION = (INTERNAL_KICKOFF_DAYS + CLIENT_KICKOFF_DAYS + KEY_COLLECTION_DAYS) * DAY;
const REMINDER_INTERVAL = 3 * 60 * 60 * 1000;

type Bands = readonly [number, number, number];
type ClockState = "waiting" | "running" | "paused" | "completed" | "not_applicable";
type WorkdayCalendar = NonNullable<ReturnType<typeof designWorkdayCalendar>>;

export interface WorkflowStageTiming {
  state: ClockState;
  startsAt: string | null;
  originalTargetAt: string | null;
  targetAt: string | null;
  endsAt: string | null;
  slaAllowanceMs: number | null;
  remainingMs: number | null;
  band: "On track" | "Yellow" | "Late" | "Overdue" | null;
  clockOwner: string | null;
  designerElapsedMs: number;
  clientElapsedMs: number;
  nextTransitionAt?: string;
  tentative?: boolean;
  unavailableReason?: string;
}

function calendarBands(allowance: number, lateAfter = 1): Bands {
  return [allowance, allowance + lateAfter * DAY, allowance + (lateAfter + 1) * DAY];
}

interface StageClock {
  bands: Bands | null;
  calendar?: WorkdayCalendar;
  tentative?: boolean;
  unavailableReason?: string;
}

function stageClock(type: DesignStageType, timing: DesignerAssignmentDesignTiming | undefined, historicalAllowance: boolean): StageClock {
  switch (type) {
    case "internal_kickoff": return { bands: calendarBands(INTERNAL_KICKOFF_DAYS * DAY) };
    case "client_kickoff": return { bands: calendarBands((historicalAllowance ? 4 : CLIENT_KICKOFF_DAYS) * DAY) };
    case "key_collection": return { bands: calendarBands(KEY_COLLECTION_DAYS * DAY) };
    case "site_measurement":
      if (historicalAllowance) return { bands: calendarBands(6 * DAY, 2) };
      break;
    case "space_planning_tentative_look_feel": break;
    default: return { bands: null };
  }
  const workdays = timing?.duration.workdays;
  const calendar = timing && designWorkdayCalendar(timing.timezone);
  if (!calendar || typeof workdays !== "number" || !Number.isSafeInteger(workdays) || workdays < 1 ||
      workdays > MAX_DESIGN_WORKDAYS || !["calculated", "tentative"].includes(timing.duration.status)) {
    return { bands: null, unavailableReason: "Accepted Design Workdays or the project time zone are unavailable." };
  }
  const total = workdays * DAY;
  const measurement = Math.round(total * MEASUREMENT_SHARE / 100);
  const allowance = type === "site_measurement" ? measurement : total - FIXED_ALLOCATION - measurement;
  if (allowance <= 0) return { bands: null, unavailableReason: "The accepted Design duration leaves no time for the upload stage." };
  return { bands: calendarBands(allowance, type === "site_measurement" ? 2 : 1), calendar, tentative: timing.duration.status === "tentative" };
}

type PauseWindow = { start: number; end: number };

function pauseWindows(state: DesignWorkflowState, from: number, through: number): PauseWindow[] {
  const windows = state.pauses.map(pause => ({
    start: Math.max(from, Date.parse(pause.startedAt)),
    end: Math.min(through, pause.endedAt ? Date.parse(pause.endedAt) : through)
  })).filter(pause => pause.start < pause.end).sort((left, right) => left.start - right.start);
  const merged: PauseWindow[] = [];
  for (const window of windows) {
    const last = merged.at(-1);
    if (last && window.start <= last.end) last.end = Math.max(last.end, window.end);
    else merged.push(window);
  }
  return merged;
}

function workdayOffsetAt(calendar: WorkdayCalendar, start: number, offset: number, pauses: readonly PauseWindow[]) {
  for (const pause of pauses) {
    const available = calendar.elapsed(start, pause.start, offset);
    if (offset <= available) break;
    offset -= available;
    start = pause.end;
  }
  return calendar.advance(start, offset);
}

function calendarOffsetAt(start: number, offset: number, pauses: readonly PauseWindow[]) {
  let target = start + offset;
  for (const pause of pauses) {
    if (pause.start >= target) break;
    target += pause.end - pause.start;
  }
  return target;
}

function countedTime(calendar: WorkdayCalendar, from: number, at: number, pauses: readonly PauseWindow[]) {
  return calendar.elapsed(from, at) - pauses.reduce((total, pause) => total + calendar.elapsed(pause.start, pause.end), 0);
}

function clientKickoffAttribution(state: DesignWorkflowState, start: string, at: number, elapsed: number, allowance: number, calendar?: WorkdayCalendar) {
  const current = state.stages.client_kickoff;
  let clientElapsedMs = 0;
  let clockOwner = "Designer";
  if (current?.requestedAt) {
    const started = Date.parse(start);
    const elapsedAt = (time: number) => calendar
      ? countedTime(calendar, started, time, pauseWindows(state, started, Math.min(time, at)))
      : time - started - workflowPausedMs(state, Math.min(time, at), started);
    const requested = elapsedAt(Date.parse(current.requestedAt));
    const choices: Array<{ at: string; data?: Record<string, unknown> }> = state.history.filter(event =>
      event.action === "client_kickoff_schedule" && Date.parse(event.at) <= at);
    if (!choices.length && current.scheduledAt) choices.push({ at: current.requestedAt, data: { scheduledAt: current.scheduledAt } });
    choices.forEach((choice, index) => {
      const selected = choice.data?.scheduledAt ?? (index === choices.length - 1 ? current.scheduledAt : undefined);
      if (typeof selected !== "string") return;
      const selectedAt = Date.parse(selected);
      const selectedElapsed = elapsedAt(selectedAt);
      if (selectedElapsed <= allowance) return;
      const segmentStart = Math.max(allowance, requested, elapsedAt(Date.parse(choice.at)));
      const next = choices[index + 1];
      const segmentEnd = next ? elapsedAt(Date.parse(next.at)) : elapsed;
      clientElapsedMs += Math.max(0, segmentEnd - segmentStart);
      if (!next && elapsed > segmentStart) clockOwner = "Client";
    });
  }
  return { clientElapsedMs, clockOwner };
}

function timingBand(elapsed: number, [target, late, overdue]: Bands): WorkflowStageTiming["band"] {
  return elapsed <= target ? "On track" : elapsed <= late ? "Yellow" : elapsed <= overdue ? "Late" : "Overdue";
}

interface TimingInputs {
  state: DesignWorkflowState;
  type: DesignStageType;
  now: number;
  startsAt: string | null;
  completedAt: string | null;
  legacyCompleted: boolean;
  historicalAllowance: boolean;
  notApplicable: boolean;
  designTiming?: DesignerAssignmentDesignTiming;
  appointment?: KeyCollectionAppointmentView | null;
  sequentialDesigner?: boolean;
  designerTimezone?: string;
  manager: boolean;
}

export function projectWorkflowStageTiming(input: TimingInputs): {
  timing: WorkflowStageTiming;
  reminder: { offset: number; dueAt: string; label: string } | null;
} {
  const { state, type, now, startsAt, completedAt, legacyCompleted, notApplicable, appointment } = input;
  const { bands, calendar: legacyCalendar, tentative, unavailableReason } = stageClock(type, input.designTiming, input.historicalAllowance);
  const at = completedAt ? Date.parse(completedAt) : now;
  const timing: WorkflowStageTiming = {
    state: completedAt ? (notApplicable ? "not_applicable" : "completed") : startsAt ? "not_applicable" : "waiting",
    startsAt, originalTargetAt: null, targetAt: null, endsAt: completedAt, slaAllowanceMs: bands?.[0] ?? null,
    remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0,
    ...(tentative ? { tentative } : {}), ...(unavailableReason ? { unavailableReason } : {})
  };

  if (input.sequentialDesigner && !completedAt && !startsAt) {
    // An unavailable future allowance must not replace the waiting state.
    delete timing.unavailableReason;
    return { timing, reminder: null };
  }
  // Stop at completion using the same counted time. Keep legacy allowances and other roles independent.
  const useDesignerCalendar = input.sequentialDesigner && !input.historicalAllowance && !legacyCompleted;
  const calendar = useDesignerCalendar
    ? designerWeekendCalendar(input.designTiming?.timezone ?? input.designerTimezone ?? "")
    : legacyCalendar;
  if (useDesignerCalendar && !calendar) {
    return { timing: { ...timing, unavailableReason: "The project time zone is unavailable." }, reminder: null };
  }
  const activeSitePause = !completedAt && workflowIsPaused(state);
  if (input.sequentialDesigner && type === "existing_furniture_dimensions" && startsAt) {
    const start = Date.parse(startsAt);
    const elapsed = calendar ? countedTime(calendar, start, at, pauseWindows(state, start, at)) : workflowStageElapsedMs(state, startsAt, at);
    const period = completedAt ? null : calendar?.periodAt(at);
    return { timing: { ...timing, state: completedAt ? timing.state : activeSitePause || period?.working === false ? "paused" : "running",
      ...(period && !activeSitePause ? { nextTransitionAt: new Date(period.endsAt).toISOString() } : {}),
      designerElapsedMs: elapsed, clockOwner: "Designer" }, reminder: null };
  }
  if (!input.sequentialDesigner && type === "key_collection" && appointment) {
    return { timing: { ...timing, state: completedAt ? "completed" : "running", startsAt: appointment.confirmedAt,
      originalTargetAt: appointment.originalDeadlineAt, targetAt: appointment.deadlineAt,
      remainingMs: completedAt ? 0 : Math.max(0, Date.parse(appointment.deadlineAt) - now),
      band: at <= Date.parse(appointment.deadlineAt) ? "On track" : "Overdue", clockOwner: "Client · Designer" }, reminder: null };
  }
  if (!input.sequentialDesigner && type === "key_collection" && state.stages.key_collection?.appointment) {
    return { timing: { ...timing, state: completedAt ? "completed" : "not_applicable", slaAllowanceMs: null,
      unavailableReason: "The saved key collection appointment needs review." }, reminder: null };
  }
  if (!bands || !startsAt) {
    if (!completedAt && startsAt && workflowIsPaused(state)) timing.state = "paused";
    else if (unavailableReason && !completedAt) timing.state = "not_applicable";
    return { timing, reminder: null };
  }

  const start = Date.parse(startsAt);
  const pauses = pauseWindows(state, start, at);
  const elapsed = calendar
    ? countedTime(calendar, start, at, pauses)
    : Math.max(0, at - start - pauses.reduce((total, pause) => total + pause.end - pause.start, 0));
  const wallAt = (offset: number, effective = pauses) => new Date(calendar
    ? workdayOffsetAt(calendar, start, offset, effective)
    : calendarOffsetAt(start, offset, effective)).toISOString();

  const allowance = bands[0];
  const period = !completedAt && calendar && (useDesignerCalendar || elapsed < allowance) ? calendar.periodAt(at) : null;
  const legacyOffset = legacyCompleted && type !== "internal_kickoff" ? INTERNAL_KICKOFF_DAYS * DAY : 0;
  const attribution = type === "client_kickoff" ? clientKickoffAttribution(state, startsAt, at, elapsed, allowance, calendar ?? undefined) : {
    clockOwner: type === "key_collection" ? "Client · Designer" : "Designer", clientElapsedMs: 0
  };
  const activeTiming: WorkflowStageTiming = {
    ...timing,
    state: completedAt ? "completed" : activeSitePause || period?.working === false ? "paused" : "running",
    startsAt: legacyCompleted ? wallAt(legacyOffset) : startsAt,
    originalTargetAt: wallAt(allowance, []),
    targetAt: wallAt(allowance),
    remainingMs: Math.max(0, allowance - elapsed),
    band: type === "key_collection" ? elapsed <= allowance ? "On track" : "Overdue" : timingBand(elapsed, bands),
    ...attribution,
    designerElapsedMs: type === "key_collection" ? 0 : Math.max(0, elapsed - legacyOffset - attribution.clientElapsedMs),
    ...(period && !activeSitePause ? { nextTransitionAt: new Date(period.endsAt).toISOString() } : {})
  };

  const reportsSla = type === "internal_kickoff" || type === "client_kickoff" || type === "site_measurement";
  if (!reportsSla || !input.manager || completedAt || activeSitePause || period?.working === false) {
    return { timing: activeTiming, reminder: null };
  }
  const reachedTarget = elapsed >= allowance;
  const offset = reachedTarget ? allowance + Math.floor((elapsed - allowance) / REMINDER_INTERVAL) * REMINDER_INTERVAL : Math.max(0, allowance - DAY);
  return { timing: activeTiming, reminder: elapsed >= offset ? { offset, dueAt: wallAt(offset),
    label: reachedTarget ? "Stage SLA needs attention" : "Stage approaches Yellow in one day" } : null };
}
