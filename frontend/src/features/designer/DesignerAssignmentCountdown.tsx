import { useEffect } from "react";
import { useServerAdjustedClock } from "../workflow/keyCollectionClock";
import type { DesignWorkflowView } from "../workflow/projectWorkflowApi";

type DesignCountdown = NonNullable<DesignWorkflowView["designerHandoff"]>["designCountdown"];

function formatRemaining(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  const days = Math.floor(seconds / 86_400);
  const clock = [Math.floor(seconds % 86_400 / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
  return days ? `${days}d ${clock}` : clock;
}

export function DesignerAssignmentCountdown({ timing, receivedAt, signedOff, refresh }: {
  timing: DesignCountdown;
  receivedAt?: number;
  signedOff: boolean;
  refresh: () => unknown;
}) {
  const complete = signedOff || timing?.status === "complete";
  const active = !complete && (timing?.status === "running" || timing?.status === "paused");
  const now = useServerAdjustedClock(active ? timing.serverNow : undefined, receivedAt);
  const transition = Date.parse(active ? timing.nextTransitionAt ?? "" : "");
  const crossed = Number.isFinite(now) && Number.isFinite(transition) && now >= transition;
  const transitioning = active && crossed;
  useEffect(() => {
    if (transitioning) void refresh();
  }, [transitioning, transition, refresh]);

  const elapsed = timing?.status === "running" && Number.isFinite(now)
    ? Math.max(0, (crossed ? transition : now) - Date.parse(timing.serverNow)) : 0;
  const remaining = timing ? Math.max(0, timing.remainingMs - elapsed) : null;
  const overdue = timing?.status === "overdue" || active && remaining === 0;
  const paused = timing?.status === "paused" || transitioning;

  return <dl className="designer-plan-workday-timing" aria-label="Overall design timing">
    <div>
      <dt>Total Design Workdays</dt>
      <dd>{timing?.workdays != null ? `${timing.workdays} ${timing.workdays === 1 ? "day" : "days"}` : "Unavailable"}
        {timing?.workdays != null && timing.tentative ? <span className="designer-plan-workday-timing__detail"> · Tentative</span> : null}
      </dd>
    </div>
    <div>
      <dt>Design time remaining</dt>
      <dd data-overdue={!complete && overdue || undefined}>
        {complete ? "Design complete" : overdue ? "Overdue" : active && remaining != null && Number.isFinite(remaining)
          ? <><span role="timer" aria-live="off">{formatRemaining(remaining)}</span>{paused ? <span className="designer-plan-workday-timing__detail"> · Paused for weekend</span> : null}</>
          : "Unavailable"}
      </dd>
    </div>
  </dl>;
}
