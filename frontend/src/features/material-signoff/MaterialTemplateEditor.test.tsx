import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { MaterialTemplateEditorButton } from "./MaterialTemplateEditor";
import { readMaterialTemplates, publishMaterialTemplate, saveMaterialTemplate, type TemplateRevision } from "./materialSignoffApi";

const auth = vi.hoisted(() => ({ allowed: true }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "admin", role: "super_admin" }, authorization: authorizationFor("super_admin", auth.allowed ? ["material_signoff.templates.manage"] : []) }) }));
vi.mock("../ai-estimator-knowledge/knowledgeApi", () => ({
  listKnowledgeBaskets: vi.fn().mockResolvedValue({ items: [{ id: "interiors", name: "Interior finishes" }], pagination: { hasMore: false } }),
  listKnowledgeMainLines: vi.fn().mockResolvedValue({ items: [], pagination: { hasMore: false } }),
  listKnowledgeSubBaskets: vi.fn().mockResolvedValue({ items: [], pagination: { hasMore: false } }),
  listKnowledgeMaterialOptions: vi.fn().mockResolvedValue({ items: [] })
}));
vi.mock("./materialSignoffApi", async importOriginal => ({ ...await importOriginal<typeof import("./materialSignoffApi")>(),
  readMaterialTemplates: vi.fn(), saveMaterialTemplate: vi.fn(), publishMaterialTemplate: vi.fn()
}));
const initial: TemplateRevision = { id: "default", scope: {}, version: 1, status: "published", actorId: null, updatedAt: null,
  questions: [{ id: "D01", stage: "designer", type: "radio", label: "Is the design finalized?", order: 1,
    options: [{ label: "Yes", value: true }, { label: "No", value: false }], required: true }] };

beforeEach(() => { auth.allowed = true; vi.clearAllMocks(); });
describe("material template configuration", () => {
  it("saves and publishes a scoped draft without changing the base version", async () => {
    const draft: TemplateRevision = { ...initial, id: "interior-draft", version: 1, status: "draft", scope: { mainBasketId: "interiors" }, questions: [{ ...initial.questions[0]!, label: "Is the interior design finalized?" }] };
    const published: TemplateRevision = { ...draft, id: "interior-published", version: 2, status: "published" };
    vi.mocked(readMaterialTemplates).mockResolvedValueOnce([initial]).mockResolvedValueOnce([initial, draft]).mockResolvedValue([initial, draft, published]);
    vi.mocked(saveMaterialTemplate).mockResolvedValue(draft);
    vi.mocked(publishMaterialTemplate).mockResolvedValue(published);
    renderWithQuery(<MaterialTemplateEditorButton />);
    fireEvent.click(screen.getByRole("button", { name: "Material sign-off templates" }));
    const panel = await screen.findByRole("dialog");
    await within(panel).findByRole("option", { name: "Interior finishes" });
    fireEvent.change(within(panel).getByLabelText("Main Basket"), { target: { value: "interiors" } });
    fireEvent.click(within(panel).getByText(/D01 ·/));
    fireEvent.change(within(panel).getByRole("textbox", { name: "Question" }), { target: { value: "Is the interior design finalized?" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saveMaterialTemplate).toHaveBeenCalledWith(expect.objectContaining({ scope: { mainBasketId: "interiors" }, expectedVersion: null,
      questions: [{ ...initial.questions[0]!, label: "Is the interior design finalized?" }] })));
    const publish = await within(panel).findByRole("button", { name: "Publish template" });
    await waitFor(() => expect(publish).toBeEnabled());
    fireEvent.click(publish);
    await within(panel).findByRole("option", { name: "Current version 2 (published)" });
    expect(publishMaterialTemplate).toHaveBeenCalledWith({ id: "interior-draft", expectedVersion: 1, idempotencyKey: expect.any(String) });
    expect(initial.questions[0]!.label).toBe("Is the design finalized?");
  });

  it("does not load templates without the management permission", () => {
    auth.allowed = false;
    renderWithQuery(<MaterialTemplateEditorButton />);
    expect(screen.queryByText("Material sign-off templates")).not.toBeInTheDocument();
    expect(readMaterialTemplates).not.toHaveBeenCalled();
  });
});
