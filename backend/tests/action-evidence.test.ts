import { expect, it } from "vitest";
import { evaluateActions } from "../src/domain/action-evidence.js";

const due = "2026-12-18T00:00:00+05:30";
const now = new Date("2026-12-19T00:10:00+05:30");
const initial = { id: "init", type: "site_visit", due };
const call = { id: "a", type: "call", outcome: "no_answer", occurredAt: due, nextActionAt: due, nextActionType: "call" };

it("keeps the promised visit open after unrelated touches and counts documented call attempts only once", () => {
  const rows = evaluateActions({ initial, sends: [] }, [
    call, { ...call, id: "b" }, { ...call, id: "b" },
    { id: "c", type: "site_visit", outcome: "no_answer", occurredAt: due },
    { id: "d", type: "site_visit", outcome: "reached", occurredAt: "2026-12-18T18:30:00Z" }
  ], now);
  expect(rows.map(row => row.status)).toEqual(["late", "met", "overdue"]);
});

it("matches qualified sends once, including the last minute of the India day", () => {
  const send = { id: "v1", at: "2026-12-18T18:29:59Z" };
  const rows = evaluateActions({ initial: { ...initial, type: "send_estimate" }, sends: [send, send] },
    [{ ...call, nextActionType: "send_estimate" }], now);
  expect(rows.map(row => row.status)).toEqual(["met", "overdue"]);
});

it("keeps pending and unknown separate", () => {
  expect(evaluateActions({ initial, sends: [] }, [{ ...call, nextActionType: null }], new Date(due))
    .map(row => row.status)).toEqual(["pending", "unavailable"]);
});
