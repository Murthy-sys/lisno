import { apiClient, ApiError } from "../../api/client";
import type { MaterialSelectionAddCommand, MaterialSelectionCandidatesView, MaterialSelectionCommandBase, MaterialSelectionConfigureCommand, MaterialSelectionDetail, MaterialSelectionDraftCommand, MaterialSelectionOptionId, MaterialSelectionRoundCommand, MaterialSelectionRowCommand, MaterialSelectionRowPrepareCommand, MaterialSelectionRowRoundCommand, MaterialSelectionsView } from "../../../../shared/projects/materialSelections";
export type * from "../../../../shared/projects/materialSelections";

export const materialSelectionKeys = {
  all: ["material-selections"] as const,
  candidates: (projectId: string, identity: string) => ["material-selections", projectId, identity, "available-main-lines"] as const,
  project: (projectId: string, identity: string) => ["material-selections", projectId, identity] as const
};
const base = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/material-selections`;
const item = (projectId: string, id: string) => `${base(projectId)}/${encodeURIComponent(id)}`;
function checked(detail: MaterialSelectionDetail, projectId: string, id: string) {
  if (detail.projectId !== projectId || detail.id !== id) throw new ApiError(409, "MATERIAL_SELECTION_IDENTITY_MISMATCH", "The material selection response did not match this item. Refresh before continuing.");
  return detail;
}
export async function getMaterialSelections(projectId: string, signal?: AbortSignal) {
  const result = await apiClient.get<MaterialSelectionsView>(base(projectId), { signal, showGlobalLoader: false });
  if (result.projectId !== projectId || result.items.some(row => row.projectId !== projectId)) throw new ApiError(409, "MATERIAL_SELECTION_IDENTITY_MISMATCH", "The material selections did not match this project.");
  return result;
}
export async function getMaterialSelectionCandidates(projectId: string, signal?: AbortSignal) {
  const result = await apiClient.get<MaterialSelectionCandidatesView>(`${base(projectId)}/available-main-lines`, { signal, showGlobalLoader: false });
  if (result.projectId !== projectId) throw new ApiError(409, "MATERIAL_SELECTION_IDENTITY_MISMATCH", "The available Main Lines did not match this project.");
  return result;
}
export async function addMaterialSelection(projectId: string, command: MaterialSelectionAddCommand) {
  return checked(await apiClient.post<MaterialSelectionDetail>(base(projectId), command, { showGlobalLoader: false }), projectId, command.selectionId);
}
export async function initializeMaterialSelectionImages(projectId: string, id: string, command: MaterialSelectionCommandBase) {
  return checked(await apiClient.post<MaterialSelectionDetail>(`${item(projectId, id)}/image-draft`, command, { showGlobalLoader: false }), projectId, id);
}
export async function configureMaterialSelection(projectId: string, id: string, command: MaterialSelectionConfigureCommand) {
  return checked(await apiClient.put<MaterialSelectionDetail>(`${item(projectId, id)}/configured-draft`, command, { showGlobalLoader: false }), projectId, id);
}
export async function saveMaterialSelectionDraft(projectId: string, id: string, command: MaterialSelectionDraftCommand) {
  return checked(await apiClient.put<MaterialSelectionDetail>(`${item(projectId, id)}/draft`, command, { showGlobalLoader: false }), projectId, id);
}
export async function actOnMaterialSelection(projectId: string, id: string, roundId: string, command: MaterialSelectionRoundCommand) {
  return checked(await apiClient.post<MaterialSelectionDetail>(`${item(projectId, id)}/rounds/${encodeURIComponent(roundId)}/actions`, command, { showGlobalLoader: false }), projectId, id);
}
const optionImage = (projectId: string, id: string, roundId: string, optionId: MaterialSelectionOptionId) => `${item(projectId, id)}/rounds/${encodeURIComponent(roundId)}/options/${optionId}/image`;
export async function uploadMaterialSelectionImage(projectId: string, id: string, roundId: string, optionId: MaterialSelectionOptionId, command: MaterialSelectionCommandBase, file: File, signal: AbortSignal, onProgress: (progress: number) => void) {
  const body = new FormData();
  body.append("image", file);
  body.append("expectedVersion", String(command.expectedVersion)); body.append("sourceToken", command.sourceToken); body.append("idempotencyKey", command.idempotencyKey);
  return checked(await apiClient.postMultipartWithProgress<MaterialSelectionDetail>(optionImage(projectId, id, roundId, optionId), body, onProgress, { signal, showGlobalLoader: false }), projectId, id);
}
export async function removeMaterialSelectionImage(projectId: string, id: string, roundId: string, optionId: MaterialSelectionOptionId, command: MaterialSelectionCommandBase) {
  return checked(await apiClient.delete<MaterialSelectionDetail>(optionImage(projectId, id, roundId, optionId), command, { showGlobalLoader: false }), projectId, id);
}
export const materialSelectionImagePath = (projectId: string, id: string, imageId: string) => `${item(projectId, id)}/images/${encodeURIComponent(imageId)}`;

const materialRow = (projectId: string, id: string, materialItemId: string) => `${item(projectId, id)}/material-items/${encodeURIComponent(materialItemId)}`;
function checkedRow(detail: MaterialSelectionDetail, projectId: string, id: string, materialItemId: string, generation: number) {
  checked(detail, projectId, id);
  if (detail.materialRowsGeneration !== generation || !detail.materialRows?.some(row => row.materialItemId === materialItemId && row.generation === generation)) {
    throw new ApiError(409, "MATERIAL_SELECTION_ROW_IDENTITY_MISMATCH", "The material row changed. Refresh before continuing.");
  }
  return detail;
}
export async function prepareMaterialSelectionRow(projectId: string, id: string, materialItemId: string, command: MaterialSelectionRowPrepareCommand) {
  return checkedRow(await apiClient.put<MaterialSelectionDetail>(`${materialRow(projectId, id, materialItemId)}/draft`, command, { showGlobalLoader: false }), projectId, id, materialItemId, command.generation);
}
export async function actOnMaterialSelectionRow(projectId: string, id: string, materialItemId: string, roundId: string, command: MaterialSelectionRowRoundCommand) {
  return checkedRow(await apiClient.post<MaterialSelectionDetail>(`${materialRow(projectId, id, materialItemId)}/rounds/${encodeURIComponent(roundId)}/actions`, command, { showGlobalLoader: false }), projectId, id, materialItemId, command.generation);
}
const rowOptionImage = (projectId: string, id: string, materialItemId: string, roundId: string, optionId: MaterialSelectionOptionId) => `${materialRow(projectId, id, materialItemId)}/rounds/${encodeURIComponent(roundId)}/options/${optionId}/image`;
export async function uploadMaterialSelectionRowImage(projectId: string, id: string, materialItemId: string, roundId: string, optionId: MaterialSelectionOptionId, command: MaterialSelectionRowCommand, file: File, signal: AbortSignal, onProgress: (progress: number) => void) {
  const body = new FormData();
  body.append("image", file);
  body.append("expectedVersion", String(command.expectedVersion)); body.append("sourceToken", command.sourceToken);
  body.append("idempotencyKey", command.idempotencyKey); body.append("generation", String(command.generation));
  return checkedRow(await apiClient.postMultipartWithProgress<MaterialSelectionDetail>(rowOptionImage(projectId, id, materialItemId, roundId, optionId), body, onProgress, { signal, showGlobalLoader: false }), projectId, id, materialItemId, command.generation);
}
export async function removeMaterialSelectionRowImage(projectId: string, id: string, materialItemId: string, roundId: string, optionId: MaterialSelectionOptionId, command: MaterialSelectionRowCommand) {
  return checkedRow(await apiClient.delete<MaterialSelectionDetail>(rowOptionImage(projectId, id, materialItemId, roundId, optionId), command, { showGlobalLoader: false }), projectId, id, materialItemId, command.generation);
}
