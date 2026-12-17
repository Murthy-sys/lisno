import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import type { AdminProjectSummary } from "../../api/types";
import { SalesAssignment } from "./SalesAssignment";

it("requires a reason and explicit review before changing Sales ownership", async () => {
  const user = userEvent.setup();
  const commands: unknown[] = [];
  server.use(
    http.get("*/admin/estimators", () => HttpResponse.json({
      data: { items: [{ id: "b", name: "Ben", email: "ben@example.invalid" }], pagination: { hasMore: false } }
    })),
    http.put("*/admin/projects/p/sales-owner", async ({ request }) => {
      commands.push(await request.json());
      return HttpResponse.json({ data: { ownerId: "b" } });
    })
  );
  const project = { id: "p", name: "Home", estimator: { id: "a", name: "Ana" }, lead: { id: "l" } } as AdminProjectSummary;
  renderWithQuery(<SalesAssignment project={project} />);
  const button = (name: string) => screen.getByRole("button", { name });
  await user.click(button("Change Sales owner"));
  await user.selectOptions(screen.getByRole("combobox"), await screen.findByRole("option", { name: /Ben/ }));
  expect(button("Review assignment")).toBeDisabled();
  await user.type(screen.getByRole("textbox"), " Coverage ");
  await user.click(button("Review assignment"));
  expect(commands).toHaveLength(0);
  await user.click(button("Confirm assignment"));
  expect(await screen.findByText("Assigned to Ben.")).toBeInTheDocument();
  expect(commands).toEqual([{ commandId: expect.any(String), expectedOwnerId: "a", ownerId: "b",
    reason: "Coverage", leadId: "l", confirmed: true }]);
});
