import { useRef } from "react";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useSearchParams } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { renderWithQuery } from "../../test/render";
import { SiteManagerNavigationGuard } from "./SiteManagerNavigationGuard";
function Harness() {
  const allowedClose = useRef(false);
  const [params] = useSearchParams();
  return <><SiteManagerNavigationGuard dirty busy={false} allowedClose={allowedClose} /><output aria-label="Current report">{params.get("report")}</output></>;
}
describe("manager report navigation guard", () => {
  it("confirms a same-assignment report change before leaving its draft", async () => {
    const router = createMemoryRouter([{ path: "/work", element: <Harness /> }], { initialEntries: ["/work?assignment=one&report=a"] });
    renderWithQuery(<RouterProvider router={router} />);
    await act(async () => { await router.navigate("/work?assignment=one&report=b"); });
    expect(await screen.findByRole("alertdialog", { name: "Leave project with unsaved changes?" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Current report")).toHaveTextContent("a");
    await act(async () => { await router.navigate("/work?assignment=one&report=b"); });
    await userEvent.click(await screen.findByRole("button", { name: "Discard and leave" }));
    expect(screen.getByLabelText("Current report")).toHaveTextContent("b");
  });
});
