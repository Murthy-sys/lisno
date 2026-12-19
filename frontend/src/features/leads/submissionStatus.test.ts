import { expect, it } from "vitest";
import { submissionStatus } from "./submissionStatus";

const clear = { isPending: false, isError: false, isFetching: false, data: { requirements: [{ status: "included" }] } };
it("separates zero open requests from design approval and stale scope", () => {
  expect(submissionStatus(clear).message).toBe("");
  expect(submissionStatus(clear, "pending").message).toBe("Awaiting design approval.");
  expect(submissionStatus(clear, "changed").message).toMatch(/Scope changed/);
});
it("ignores cached requests while checking and offers recovery when verification fails", () => {
  const open = { ...clear, data: { requirements: [{ status: "open" }, { status: "open" }] } };
  expect(submissionStatus(open, "pending").message).toMatch(/2 open client requests.*Awaiting/);
  expect(submissionStatus({ ...open, isFetching: true })).toMatchObject({ count: 0, message: "Checking client requests before submitting…" });
  expect(submissionStatus({ ...open, isError: true })).toMatchObject({ count: 0, retry: true });
  expect(submissionStatus({ ...clear, data: undefined }).retry).toBe(true);
});
