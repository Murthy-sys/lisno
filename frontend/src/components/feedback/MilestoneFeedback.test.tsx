import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedbackProvider, useFeedback, useMilestoneFeedback } from "./FeedbackProvider";
function Harness() {
  const feedback = useFeedback();
  return <><button onClick={() => feedback.milestone({ kind: "estimate_approved", eventKey: "estimate:1:revision:2" })}>Approve</button>
    <button onClick={() => feedback.milestone({ kind: "estimate_approved", eventKey: "estimate:1:revision:3" })}>Next revision</button>
    <button onClick={() => feedback.clearMilestones()}>Clear session</button>
    <button onClick={() => feedback.success({title:"Ordinary saved"})}>Save</button></>;
}
const setup = () => render(<FeedbackProvider><Harness /></FeedbackProvider>);
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });
it("deduplicates an operation after dismissal but allows a new revision", () => {
  setup(); fireEvent.click(screen.getByText("Approve"));
  expect(screen.getAllByRole("heading", {name:"Estimate approved"})).toHaveLength(1);
  fireEvent.click(screen.getByText("Approve"));
  expect(screen.getAllByRole("heading", {name:"Estimate approved"})).toHaveLength(1);
  fireEvent.click(screen.getByLabelText("Dismiss Estimate approved"));
  fireEvent.click(screen.getByText("Approve"));
  expect(screen.queryByRole("heading", {name:"Estimate approved"})).toBeNull();
  fireEvent.click(screen.getByText("Next revision"));
  expect(screen.getByRole("heading", {name:"Estimate approved"})).toBeVisible();
});
it("automatically closes after static success despite pointer and focus ownership", () => {
  setup(); fireEvent.click(screen.getByText("Approve"));
  const dismiss=screen.getByLabelText("Dismiss Estimate approved"), toast=dismiss.closest("article")!;
  fireEvent.load(document.querySelector(".milestone-art__gif")!);
  fireEvent.pointerEnter(toast); dismiss.focus();
  act(() => vi.advanceTimersByTime(3649)); expect(dismiss).toBeVisible();
  act(() => vi.advanceTimersByTime(1)); expect(dismiss).not.toBeInTheDocument();
});
it("clears milestone session data without removing ordinary success", () => {
  setup(); fireEvent.click(screen.getByText("Save")); fireEvent.click(screen.getByText("Approve"));
  fireEvent.click(screen.getByText("Clear session"));
  expect(screen.queryByRole("heading",{name:"Estimate approved"})).toBeNull();
  expect(screen.getByRole("heading",{name:"Ordinary saved"})).toBeVisible();
  fireEvent.click(screen.getByText("Approve")); expect(screen.getByRole("heading",{name:"Estimate approved"})).toBeVisible();
});
it("cleans timers on unmount and permits isolated consumers", () => {
  const {unmount}=setup(); fireEvent.click(screen.getByText("Approve")); expect(vi.getTimerCount()).toBe(1);
  unmount(); expect(vi.getTimerCount()).toBe(0);
  function Isolated(){const milestone=useMilestoneFeedback();return <button onClick={()=>milestone({kind:"payment_receipt_verified",eventKey:"r1"})}>Isolated</button>}
  render(<Isolated/>); expect(()=>fireEvent.click(screen.getByText("Isolated"))).not.toThrow();
});

it("ignores callbacks retained from an earlier session", () => {
  let retained: ReturnType<typeof useMilestoneFeedback>;
  let latest: ReturnType<typeof useMilestoneFeedback>;
  function Capture() { latest=useMilestoneFeedback(); retained ??= latest; const feedback=useFeedback(); return <button onClick={feedback.clearMilestones}>Switch</button>; }
  render(<FeedbackProvider><Capture/></FeedbackProvider>);
  fireEvent.click(screen.getByText("Switch"));
  act(()=>{retained({kind:"estimate_approved",eventKey:"old"});});
  expect(screen.queryByRole("heading",{name:"Estimate approved"})).toBeNull();
  act(()=>{latest({kind:"estimate_approved",eventKey:"new"});});
  expect(screen.getByRole("heading",{name:"Estimate approved"})).toBeVisible();
});


it("updates the live region once for distinct milestones with identical copy, without replaying a duplicate", () => {
  setup();
  const region = screen.getByRole("status", { name: "Application announcements" });
  fireEvent.click(screen.getByText("Approve"));
  const firstAnnouncement = region.firstElementChild;
  expect(firstAnnouncement).toHaveTextContent("Estimate approved");
  fireEvent.click(screen.getByText("Approve"));
  expect(region.firstElementChild).toBe(firstAnnouncement);
  fireEvent.click(screen.getByText("Next revision"));
  expect(region.firstElementChild).toBe(firstAnnouncement);
  fireEvent.click(screen.getByLabelText("Dismiss Estimate approved"));
  expect(screen.getByRole("status", { name: "Application announcements" })).toBe(region);
  expect(region.firstElementChild).not.toBe(firstAnnouncement);
  expect(region).toHaveTextContent("Estimate approved");
  const nextAnnouncement = region.firstElementChild;
  fireEvent.click(screen.getByText("Next revision"));
  expect(region.firstElementChild).toBe(nextAnnouncement);
  fireEvent.click(screen.getByText("Clear session"));
  expect(region).toBeEmptyDOMElement();
  fireEvent.click(screen.getByText("Save"));
  const ordinaryAnnouncement = region.firstElementChild;
  fireEvent.click(screen.getByText("Save"));
  expect(region.firstElementChild).toBe(ordinaryAnnouncement);
});

function QueueHarness() {
  const feedback = useFeedback();
  return <>{(["estimate_approved", "client_kickoff_completed", "client_signoff_completed", "payment_receipt_verified"] as const).map(kind => <button key={kind} onClick={() => feedback.milestone({kind, eventKey:kind})}>{kind}</button>)}
    <button onClick={feedback.clearMilestones}>Reset queue</button>
    <button onClick={() => feedback.success({title:"Ordinary queued test"})}>Ordinary</button></>;
}
it("bounds pending events, preserves active and earliest pending, and starts clocks only on activation", () => {
  render(<FeedbackProvider><QueueHarness/></FeedbackProvider>);
  for (const kind of ["estimate_approved", "client_kickoff_completed", "client_signoff_completed", "payment_receipt_verified"]) fireEvent.click(screen.getByText(kind));
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(screen.getByRole("heading")).toHaveTextContent("Estimate approved");
  act(()=>vi.advanceTimersByTime(4999));
  expect(screen.queryByRole("heading",{name:"Client kick off completed"})).toBeNull();
  act(()=>vi.advanceTimersByTime(1));
  expect(screen.getByRole("heading")).toHaveTextContent("Client kick off completed");
  act(()=>vi.advanceTimersByTime(4999));
  expect(screen.getByRole("heading")).toHaveTextContent("Client kick off completed");
  act(()=>vi.advanceTimersByTime(1));
  expect(screen.getByRole("heading")).toHaveTextContent("Payment receipt verified");
  fireEvent.click(screen.getByText("client_signoff_completed"));
  fireEvent.click(screen.getByLabelText("Dismiss Payment receipt verified"));
  expect(screen.queryByRole("heading")).toBeNull();
});
it("resets active and pending milestones atomically while ordinary feedback survives", () => {
  render(<FeedbackProvider><QueueHarness/></FeedbackProvider>);
  fireEvent.click(screen.getByText("estimate_approved"));
  fireEvent.click(screen.getByText("client_kickoff_completed"));
  fireEvent.click(screen.getByText("Ordinary"));
  const region=screen.getByRole("status",{name:"Application announcements"});
  fireEvent.click(screen.getByText("Reset queue"));
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(region).toHaveTextContent("Ordinary queued test");
  act(()=>vi.advanceTimersByTime(6000));
  expect(screen.queryByRole("heading")).toBeNull();
  expect(region).not.toHaveTextContent("Client kick off completed");
});
it("keeps three ordinary notifications independent of the centered milestone", () => {
  render(<FeedbackProvider><QueueHarness/></FeedbackProvider>);
  fireEvent.click(screen.getByText("estimate_approved"));
  for(let i=0;i<4;i++)fireEvent.click(screen.getByText("Ordinary"));
  expect(screen.getAllByRole("heading",{name:"Ordinary queued test"})).toHaveLength(3);
  expect(screen.getByRole("heading",{name:"Estimate approved"})).toBeVisible();
});
