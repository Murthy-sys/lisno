import { LEAD_NEXT_ACTION_TYPES } from "../contracts/lead-follow-up.js";
import { indiaLocalDate } from "./chat-hours.js";

type Time = Date | string;
type Touch = {
  id?: string; _id?: string; occurredAt: Time; type: string; outcome?: string | null;
  nextActionAt?: Time | null; nextActionType?: string | null;
};
export interface ActionEvidence {
  initial?: { id: string; type?: string | null; due: Time };
  sends: { id: string; at: Time }[];
}
export function actionType(label?: string | null) {
  const key = label?.trim().toLowerCase().replaceAll(" ", "_");
  return LEAD_NEXT_ACTION_TYPES.find(type => type === key);
}

/** FIFO by creation. Complete a promise before adding one from that same touch. */
export function evaluateActions(evidence: ActionEvidence, touches: readonly Touch[], now: Date) {
  type Result = { id: string; due: Date; at?: Date; event?: string;
    status: "unavailable" | "met" | "late" | "pending" | "overdue" };
  const results: Result[] = [];
  const pending = new Map<string, Result[]>();
  const today = indiaLocalDate(now);
  function add(id: string, label: string | null | undefined, deadline: Time) {
    const type = actionType(label);
    const due = new Date(deadline);
    const row: Result = { id, due, status: !type ? "unavailable" : indiaLocalDate(due) < today ? "overdue" : "pending" };
    results.push(row);
    if (!type) return;
    const queue = pending.get(type) ?? [];
    queue.push(row);
    pending.set(type, queue);
  }
  const initial = evidence.initial;
  if (initial) add(initial.id, initial.type, initial.due);
  const events = [
    ...touches.map((touch, i) => ({ id: "activity:" + (touch.id ?? touch._id ?? i), touch, at: new Date(touch.occurredAt) })),
    ...evidence.sends.map(send => ({ id: "send:" + send.id, touch: null, at: new Date(send.at) }))
  ].sort((a,b) => +a.at - +b.at || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  for (const { id, touch, at } of events) {
    if (at > now || seen.has(id)) continue;
    seen.add(id);
    const type = touch?.type ?? "send_estimate";
    const qualifies = !touch || type === "call" || type === "whatsapp" ||
      (["meeting","site_visit","design_meeting"].includes(type) && ["reached","asked_for_time"].includes(touch.outcome ?? ""));
    const row = qualifies ? pending.get(type)?.shift() : undefined;
    if (row) {
      row.event = id;
      row.at = at;
      row.status = indiaLocalDate(at) <= indiaLocalDate(row.due) ? "met" : "late";
    }
    if (touch?.nextActionAt) add(id, touch.nextActionType, touch.nextActionAt);
  }
  return results;
}
