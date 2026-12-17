import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { SalesFeedback } from "./SalesFeedback";

const session = vi.hoisted(() => ({ id: "login-a", userId: "client-a" }));
vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({ reviewSession: session, user: { role: "client", id: "client-a" }, authorization: { permissions: ["sales.feedback.respond"] } })
}));

it("collects two independent ratings and confirms the saved response after reload", async () => {
  let submitted = false;
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    if (init?.method === "POST") {
      writes.push(JSON.parse(init.body));
      submitted = true;
    }
    return Response.json({ data: submitted ? { status: "submitted" } : { status: "pending", signoffId: "signed" } });
  }));
  const mount = () => render(<QueryClientProvider client={new QueryClient()}><SalesFeedback projectId="project-a" /></QueryClientProvider>);
  const user = userEvent.setup();
  const view = mount();
  const groups = await screen.findAllByRole("group");
  expect(groups).toHaveLength(2);
  await user.click(within(groups[0]!).getByRole("radio", { name: "4" }));
  await user.click(screen.getByRole("button", { name: "Submit feedback" }));
  expect(writes).toEqual([]);
  await user.click(within(groups[1]!).getByRole("radio", { name: "5" }));
  await user.click(screen.getByRole("button", { name: "Submit feedback" }));
  expect(await screen.findByText(/ratings have been recorded/)).toBeVisible();
  expect(writes).toEqual([{ signoffId: "signed", clarity: 4, knowledge: 5 }]);
  view.unmount();
  mount();
  expect(await screen.findByText(/ratings have been recorded/)).toBeVisible();
  expect(screen.queryByRole("radio")).toBeNull();
});

afterEach(() => {
  session.userId = "client-a";
  vi.unstubAllGlobals();
});

it("does not load a survey when the login session belongs to another client", () => {
  session.userId = "client-b";
  vi.stubGlobal("fetch", vi.fn());
  const view = render(<QueryClientProvider client={new QueryClient()}><SalesFeedback projectId="project-a" /></QueryClientProvider>);
  expect(view.container).toBeEmptyDOMElement();
  expect(fetch).not.toHaveBeenCalled();
});


it("focuses the survey once authenticated project data loads from an invitation link", async () => {
  const previous = window.location.href;
  window.history.replaceState(null, "", "#sales-feedback");
  try {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { status: "pending", signoffId: "signed" } })));
    render(<QueryClientProvider client={new QueryClient()}><SalesFeedback projectId="project-a" /></QueryClientProvider>);
    expect(await screen.findByRole("heading", { name: "Sales feedback" })).toHaveFocus();
  } finally {
    window.history.replaceState(null, "", previous);
  }
});
