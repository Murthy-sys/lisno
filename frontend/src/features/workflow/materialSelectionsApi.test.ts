import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { prepareMaterialSelectionRow, actOnMaterialSelectionRow, uploadMaterialSelectionRowImage, removeMaterialSelectionRowImage, configureMaterialSelection, actOnMaterialSelection, addMaterialSelection, getMaterialSelectionCandidates, initializeMaterialSelectionImages, getMaterialSelections, materialSelectionImagePath, removeMaterialSelectionImage, saveMaterialSelectionDraft, uploadMaterialSelectionImage, type MaterialSelectionDetail } from "./materialSelectionsApi";
const detail: MaterialSelectionDetail = { projectId: "project a", origin: "automatic", requiresPhysicalApproval: true, id: "selection a", mainLineId: "main-a", lineItemId: "line-a", lineName: "Joinery", roomId: "room-a", roomName: "Kitchen", version: 2, sourceToken: "source-a", status: "needs_options", issues: [], availableMaterials: [], configuredMaterials: [], preparationMode: "image_only", preparationSourceToken: "prep-source", rounds: [], currentRoundId: null, availableActions: [] };
const base = { expectedVersion: 1, sourceToken: "source-a", idempotencyKey: "request-key" };
afterEach(() => vi.restoreAllMocks());
describe("material selection API", () => {
  it("loads project candidates and uses explicit versioned add/initialization endpoints", async () => {
    const candidates = { projectId: "project a", canAdd: true, issues: [], items: [] };
    const get = vi.spyOn(apiClient, "get").mockResolvedValue(candidates); const post = vi.spyOn(apiClient, "post").mockResolvedValue(detail);
    expect(await getMaterialSelectionCandidates("project a")).toEqual(candidates);
    expect(get).toHaveBeenCalledWith("/projects/project%20a/material-selections/available-main-lines", { signal: undefined, showGlobalLoader: false });
    const command = { ...base, expectedVersion: 0 as const, selectionId: "selection a" };
    await addMaterialSelection("project a", command); await initializeMaterialSelectionImages("project a", "selection a", base);
    expect(post).toHaveBeenCalledWith("/projects/project%20a/material-selections", command, { showGlobalLoader: false });
    expect(post).toHaveBeenCalledWith("/projects/project%20a/material-selections/selection%20a/image-draft", base, { showGlobalLoader: false });
    get.mockResolvedValue({ ...candidates, projectId: "other" }); await expect(getMaterialSelectionCandidates("project a")).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IDENTITY_MISMATCH" });
    post.mockResolvedValue({ ...detail, id: "other" }); await expect(addMaterialSelection("project a", command)).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IDENTITY_MISMATCH" });
  });
  it("scopes and encodes draft/action routes without changing commands", async () => {
    const put = vi.spyOn(apiClient, "put").mockResolvedValue(detail); const post = vi.spyOn(apiClient, "post").mockResolvedValue(detail);
    const command = { ...base, options: [{ id: "option-1" as const, materialItemId: "material-a", note: "Oak" }] };
    await saveMaterialSelectionDraft("project a", "selection a", command);
    expect(put).toHaveBeenCalledWith("/projects/project%20a/material-selections/selection%20a/draft", command, { showGlobalLoader: false });
    await actOnMaterialSelection("project a", "selection a", "round a", { ...base, action: "approve", optionId: "option-2" });
    expect(post).toHaveBeenCalledWith("/projects/project%20a/material-selections/selection%20a/rounds/round%20a/actions", { ...base, action: "approve", optionId: "option-2" }, { showGlobalLoader: false });
  });
  it("uploads the image and concurrency fields together and uses authenticated image paths", async () => {
    const upload = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue(detail); const remove = vi.spyOn(apiClient, "delete").mockResolvedValue(detail);
    const file = new File(["image"], "sample.png", { type: "image/png" }); const controller = new AbortController(); const progress = vi.fn();
    await uploadMaterialSelectionImage("project a", "selection a", "round a", "option-1", base, file, controller.signal, progress);
    const [path, form, callback, options] = upload.mock.calls[0]!;
    expect(path).toBe("/projects/project%20a/material-selections/selection%20a/rounds/round%20a/options/option-1/image");
    expect(form.get("image")).toBe(file); expect(form.get("expectedVersion")).toBe("1"); expect(form.get("sourceToken")).toBe("source-a"); expect(form.get("idempotencyKey")).toBe("request-key"); expect(callback).toBe(progress); expect(options?.signal).toBe(controller.signal);
    await removeMaterialSelectionImage("project a", "selection a", "round a", "option-1", base);
    expect(remove).toHaveBeenCalledWith(path, base, { showGlobalLoader: false });
    expect(materialSelectionImagePath("project a", "selection a", "image a")).toBe("/projects/project%20a/material-selections/selection%20a/images/image%20a");
  });
  it("rejects mismatched project or selection responses", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue({ projectId: "other", items: [] });
    await expect(getMaterialSelections("project a")).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IDENTITY_MISMATCH" });
    vi.spyOn(apiClient, "put").mockResolvedValue({ ...detail, id: "other" });
    await expect(saveMaterialSelectionDraft("project a", "selection a", { ...base, options: [] })).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IDENTITY_MISMATCH" });
  });
  it("sends configured IDs and explicit retained image IDs unchanged and checks response identity", async () => {
    const put = vi.spyOn(apiClient, "put").mockResolvedValue(detail);
    const command = { ...base, options: [{ id: "option-1" as const, materialItemId: "material-a", retainImageId: "image-a" }, { id: "option-2" as const, materialItemId: "material-b" }] };
    await configureMaterialSelection("project a", "selection a", command);
    expect(put).toHaveBeenCalledWith("/projects/project%20a/material-selections/selection%20a/configured-draft", command, { showGlobalLoader: false });
    put.mockResolvedValue({ ...detail, projectId: "other" }); await expect(configureMaterialSelection("project a", "selection a", command)).rejects.toMatchObject({ code: "MATERIAL_SELECTION_IDENTITY_MISMATCH" });
  });

});


describe("material row API", () => {
  const command = { ...base, generation: 3 };
  const response: MaterialSelectionDetail = { ...detail, materialRowsGeneration: 3, materialRows: [{ materialItemId: "material a", generation: 3, version: 2, sourceToken: "source-a", material: null, status: "needs_options", issues: [], rounds: [], currentRoundId: null, availableActions: [] }] };
  it("encodes the exact saved material identity for preparation, actions, upload and removal", async () => {
    const put = vi.spyOn(apiClient, "put").mockResolvedValue(response); const post = vi.spyOn(apiClient, "post").mockResolvedValue(response);
    const upload = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue(response); const remove = vi.spyOn(apiClient, "delete").mockResolvedValue(response);
    const path = "/projects/project%20a/material-selections/selection%20a/material-items/material%20a";
    const prepare = { ...command, retainImages: [{ optionId: "option-2" as const, imageId: "image-a" }] };
    await prepareMaterialSelectionRow("project a", "selection a", "material a", prepare);
    expect(put).toHaveBeenCalledWith(`${path}/draft`, prepare, { showGlobalLoader: false });
    const action = { ...command, action: "approve" as const, optionId: "option-2" as const };
    await actOnMaterialSelectionRow("project a", "selection a", "material a", "round a", action);
    expect(post).toHaveBeenCalledWith(`${path}/rounds/round%20a/actions`, action, { showGlobalLoader: false });
    const file = new File(["image"], "pair.png", { type: "image/png" }); const controller = new AbortController(); const progress = vi.fn();
    await uploadMaterialSelectionRowImage("project a", "selection a", "material a", "round a", "option-1", command, file, controller.signal, progress);
    const [url, form, callback, options] = upload.mock.calls[0]!;
    expect(url).toBe(`${path}/rounds/round%20a/options/option-1/image`); expect(form.get("generation")).toBe("3"); expect(form.get("expectedVersion")).toBe("1"); expect(form.get("sourceToken")).toBe("source-a"); expect(form.get("idempotencyKey")).toBe("request-key"); expect(form.get("image")).toBe(file); expect(callback).toBe(progress); expect(options?.signal).toBe(controller.signal);
    await removeMaterialSelectionRowImage("project a", "selection a", "material a", "round a", "option-1", command);
    expect(remove).toHaveBeenCalledWith(url, command, { showGlobalLoader: false });
  });
  it.each(["parent", "project", "material", "generation", "active generation"])("rejects a mismatched %s response before caching it", async mismatch => {
    const changed = structuredClone(response);
    if (mismatch === "parent") changed.id = "other";
    if (mismatch === "project") changed.projectId = "other";
    if (mismatch === "material") changed.materialRows![0]!.materialItemId = "other";
    if (mismatch === "generation") changed.materialRows![0]!.generation = 2;
    if (mismatch === "active generation") changed.materialRowsGeneration = 4;
    vi.spyOn(apiClient, "put").mockResolvedValue(changed);
    await expect(prepareMaterialSelectionRow("project a", "selection a", "material a", command)).rejects.toMatchObject({ status: 409 });
  });
});
