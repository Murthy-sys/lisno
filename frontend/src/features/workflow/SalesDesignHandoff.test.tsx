import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SALES_DESIGN_HANDOFF_SECTIONS } from "../../../../shared/projects/salesDesignHandoffFields";
import { apiClient } from "../../api/client";
import { SalesDesignHandoff } from "./SalesDesignHandoff";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "actor-1" } }) }));

const initial = {
  version: 0,
  answers: {},
  groupsCreated: false,
  header: { projectId: "project-1", leadId: "lead-1", clientName: "Client test", salesOwner: "Sales test", designer: "Designer test", createdAt: "2026-12-03T08:00:00.000Z" },
  salesAcknowledgement: null,
  designerAcknowledgement: null,
  canEdit: true,
  canAcknowledge: true
};

afterEach(() => vi.restoreAllMocks());

async function open(audience: "sales" | "designer") {
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}>
    {audience === "sales"
      ? <SalesDesignHandoff audience="sales" estimateId="estimate-1" projectId="project-1" leadId="lead-1" />
      : <SalesDesignHandoff audience="designer" projectId="project-1" />}
  </QueryClientProvider>);
  const user = userEvent.setup();
  expect(apiClient.get).not.toHaveBeenCalled();
  await user.click(screen.getByText("Sales to Design handoff"));
  await screen.findByText("Client test");
  return { user, ...view };
}

describe("Sales to Design handoff", () => {
  it("keeps every section and its remarks available in the grouped Sales layout", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue(initial);
    await open("sales");
    for (const section of SALES_DESIGN_HANDOFF_SECTIONS) {
      const region = within(screen.getByRole("region", { name: section.title }));
      for (const field of section.fields) {
        expect(region.getAllByText(field.label, { exact: false })[0]).toBeVisible();
      }
      expect(region.getByRole("textbox", { name: `${section.title} remarks (optional)` })).toBeVisible();
    }
    const persona = within(screen.getByRole("region", { name: "Client persona" }));
    expect(persona.getByRole("heading", { name: "Family & Members" })).toBeVisible();
    expect(persona.getByRole("heading", { name: "Decision Makers" })).toBeVisible();
    expect(persona.getByRole("heading", { name: "Influencer & Channels" })).toBeVisible();
  });

  it("lets Sales save a partial draft but blocks an incomplete acknowledgement", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue(initial);
    const put = vi.spyOn(apiClient, "put").mockResolvedValue({ ...initial, version: 1, answers: { family_type: "Couple" } });
    const { user, container } = await open("sales");
    await user.selectOptions(screen.getByRole("combobox", { name: "Family type" }), "Couple");
    await user.click(screen.getByLabelText(/Everything I know about the client/));
    expect(screen.getByRole("button", { name: "Acknowledge as Sales" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Save handoff draft" }));
    expect(await screen.findByText("Handoff draft saved.")).toBeVisible();
    expect(put).toHaveBeenCalledWith(
      "/estimates/estimate-1/sales-design-handoff",
      { expectedVersion: 0, answers: { family_type: "Couple" }, acknowledge: false }
    );
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("records a complete Sales acknowledgement and locks the saved answers", async () => {
    const answers = Object.fromEntries(SALES_DESIGN_HANDOFF_SECTIONS.flatMap(section => section.fields.flatMap(field => {
      if (field.kind === "messaging") return [];
      const option = field.options?.[0] ?? "";
      return [[field.key, field.kind === "boolean" ? field.mustBeYes === true : field.kind === "multi" ? [option] : option]];
    })));
    const submitted = { ...initial, answers, version: 1 };
    vi.spyOn(apiClient, "get").mockResolvedValue(submitted);
    const put = vi.spyOn(apiClient, "put").mockResolvedValue({
      ...submitted, version: 2, canEdit: false, canAcknowledge: false,
      salesAcknowledgement: { actorId: "actor-1", at: "2026-12-03T08:05:00.000Z", version: 2 }
    });
    const { user } = await open("sales");
    await user.click(screen.getByLabelText(/Everything I know about the client/));
    await user.click(screen.getByRole("button", { name: "Acknowledge as Sales" }));
    expect(await screen.findByText(/Sales acknowledged/)).toBeVisible();
    expect(put).toHaveBeenCalledWith("/estimates/estimate-1/sales-design-handoff", { expectedVersion: 1, answers, acknowledge: true });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("shows the Designer the waiting state before Sales acknowledgement", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue({ ...initial, canEdit: false, canAcknowledge: false });
    await open("designer");
    expect(screen.getByText("Awaiting Sales acknowledgement.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Client persona" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Acknowledge as Designer" })).not.toBeInTheDocument();
  });

  it("lets the Designer acknowledge the Sales version and then keeps it read-only", async () => {
    const salesAcknowledgement = { actorId: "sales-1", at: "2026-12-03T08:05:00.000Z", version: 1 };
    const submitted = { ...initial, version: 1, answers: { family_type: "Couple" }, canEdit: false, salesAcknowledgement };
    vi.spyOn(apiClient, "get").mockResolvedValue(submitted);
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({
      ...submitted, version: 2, canAcknowledge: false,
      designerAcknowledgement: { actorId: "actor-1", at: "2026-12-03T10:00:00.000Z", version: 1 }
    });
    const { user } = await open("designer");
    const persona = screen.getByRole("region", { name: "Client persona" });
    expect(within(persona).getByText("Couple")).toBeVisible();
    expect(within(persona).queryByRole("combobox")).not.toBeInTheDocument();
    await user.click(screen.getByLabelText(/I have collected all information needed/));
    await user.click(screen.getByRole("button", { name: "Acknowledge as Designer" }));
    expect(await screen.findByText(/Designer acknowledged/)).toBeVisible();
    expect(post).toHaveBeenCalledWith("/projects/project-1/sales-design-handoff", { expectedVersion: 1 });
    expect(screen.queryByRole("button", { name: "Acknowledge as Designer" })).not.toBeInTheDocument();
  });
});
