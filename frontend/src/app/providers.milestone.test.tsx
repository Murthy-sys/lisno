import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AppProviders } from "./providers";
import { useMilestoneFeedback } from "../components/feedback/FeedbackProvider";
const identity = vi.hoisted(() => ({ user: { id: "one" }, reviewSession: { id: "session-one" } }));
vi.mock("../auth/AuthProvider", () => ({ AuthProvider: ({ children }: { children: React.ReactNode }) => children, useAuth: () => identity }));
function Action() {
  const celebrate = useMilestoneFeedback();
  return <button onClick={() => celebrate({ kind: "estimate_approved", eventKey: "estimate:1" })}>Approve</button>;
}
it("clears active milestones on account/session change without remounting the app", () => {
  const view = render(<AppProviders><Action /></AppProviders>);
  fireEvent.click(screen.getByText("Approve"));
  expect(screen.getByRole("heading", { name: "Estimate approved" })).toBeInTheDocument();
  identity.user = { id: "two" }; identity.reviewSession = { id: "session-two" };
  view.rerender(<AppProviders><Action /></AppProviders>);
  expect(screen.queryByRole("heading", { name: "Estimate approved" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Approve"));
  expect(screen.getByRole("heading", { name: "Estimate approved" })).toBeInTheDocument();
});
