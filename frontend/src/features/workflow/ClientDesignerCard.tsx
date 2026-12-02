import type { ReactNode } from "react";
import type { DesignerHandoffView } from "../../../../shared/projects/designerAssignment";
import { collectionCountdown, collectionStatus } from "./keyCollectionClock";
import { SidebarIcon } from "../../components/layout/SidebarIcon";
import "./clientDesignerCard.css";

type Phase = "source_issue" | "completed" | "received" | "awaiting_designer" | "awaiting_client_schedule" | "scheduled";
type PillZone = "green" | "orange" | "red" | "action" | "done" | "neutral";

const dueDate = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] ?? "" : "";
  return `${first}${last}`.toUpperCase();
}

/** Client-only presentation of the designer handoff; every value is derived from the backend handoff view. */
export function ClientDesignerCard({ handoff, now, showTimer, schedule }: {
  handoff: DesignerHandoffView; now: number; showTimer: boolean; schedule: ReactNode;
}) {
  if (handoff.state === "awaiting_approval") return null;
  const { designer, appointment } = handoff;
  const phase: Phase = handoff.state === "source_issue" ? "source_issue"
    : handoff.state === "completed" || appointment?.completedAt ? "completed"
    : handoff.state === "received" || appointment?.receivedAt ? "received"
    : handoff.state;
  const deadline = appointment ? Date.parse(appointment.deadlineAt) : NaN;
  const remaining = deadline - now;
  const scheduledValid = phase === "scheduled" && Boolean(appointment) && Number.isFinite(deadline) && Number.isFinite(now);
  const status = scheduledValid && appointment ? collectionStatus(appointment, now) : null;
  const pill: { label: string; zone: PillZone } = phase === "awaiting_designer" ? { label: "Assigning designer", zone: "neutral" }
    : phase === "awaiting_client_schedule" ? { label: "Action needed", zone: "action" }
    : phase === "scheduled" ? status ?? { label: "Timing unavailable", zone: "neutral" }
    : phase === "received" ? { label: "Keys collected", zone: "done" }
    : phase === "completed" ? { label: "Completed", zone: "done" }
    : { label: "Needs attention", zone: "neutral" };

  const body = phase === "source_issue" ? <p role="status">Designer assignment details need attention. Refresh the project before scheduling key collection.</p>
    : phase === "awaiting_designer" ? <p>Your estimate is approved. We’ll assign your designer soon.</p>
    : phase === "awaiting_client_schedule" ? <>
      <p>Please confirm key collection within 48 hours or choose a date and time that works for you.</p>
      <p>The countdown starts when you confirm a time.</p>
    </>
    : phase === "scheduled" ? scheduledValid && appointment ? <>
      <p className="client-designer-card__due">Keys due by <time dateTime={appointment.deadlineAt}>{dueDate.format(deadline)}</time> IST</p>
      {showTimer ? <time className="client-designer-card__timer" role="timer" aria-live="off" aria-label={remaining < 0 ? "Key collection overdue" : remaining === 0 ? "Key collection due now" : "Time until key collection"} dateTime={appointment.deadlineAt}>
        {collectionCountdown(deadline, now)}
      </time> : null}
    </> : <p role="status">The collection deadline is unavailable. Refresh the project before continuing.</p>
    : phase === "received" ? <p role="status">The Designer has received the keys.{appointment?.handedOverAt ? "" : " Your handover confirmation is still required."}</p>
    : <p role="status">Key collection completed.</p>;

  return <section className="client-designer-card" aria-label="Designer handoff">
    <header className="client-designer-card__identity">
      <span className="client-designer-card__monogram" aria-hidden="true">{designer ? initials(designer.name) : ""}</span>
      <div className="client-designer-card__who">
        <h3>{designer ? designer.name : "We’re assigning your designer"}</h3>
        {designer ? <p className="client-designer-card__role">Your interior designer</p> : null}
      </div>
      <p className="client-designer-card__status" data-zone={pill.zone}><span className="sr-only">Key collection status: </span><span>{pill.label}</span></p>
    </header>
    <div className="client-designer-card__section client-designer-card__collection">
      <span className="client-designer-card__collection-icon"><SidebarIcon destination="" name="key" /></span>
      <div>
        <h4>Key collection</h4>
        {scheduledValid ? <p>Awaiting key collection</p> : null}
      </div>
      <div className="client-designer-card__collection-details">{body}</div>
    </div>
    {handoff.blockers.length > 0 ? <div className="client-designer-card__section client-designer-card__blockers">
      <h4>Before key collection</h4>
      <div className="client-designer-card__blocker-details">
        <ul>{handoff.blockers.map((blocker, index) => <li key={`${index}:${blocker}`}>{blocker}</li>)}</ul>
        {scheduledValid ? <p className="client-designer-card__note">The deadline keeps running while these are open.</p> : null}
      </div>
    </div> : null}
    {schedule}
  </section>;
}
