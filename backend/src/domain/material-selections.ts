import { createKnowledgeContentDigest } from "./ai-estimator-knowledge.js";
import type { KnowledgeMaterialConfiguration } from "./ai-estimator-knowledge-material.js";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { MaterialSelectionMaterial, MaterialSelectionOptionId, MaterialSelectionRound, MaterialSelectionImage, MaterialSelectionConfiguredRow, MaterialSelectionConfiguredSnapshot } from "../contracts/material-selections.js";

export const materialSelectionDigest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const materialSelectionId = (projectId: string, estimateId: string, lineItemId: string, mainLineId: string) => `material-selection-${materialSelectionDigest([projectId, estimateId, lineItemId, mainLineId]).slice(0, 40)}`;
const base = { expectedVersion: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER), sourceToken: z.string().regex(/^[a-f0-9]{64}$/u), idempotencyKey: z.string().trim().min(8).max(160) };
const optionId = z.enum(["option-1", "option-2"]);
export const materialSelectionAddSchema = z.object({ ...base, expectedVersion: z.literal(0), selectionId: z.string().min(1).max(200) }).strict();
export const materialSelectionCommandSchema = z.object(base).strict();
export const materialSelectionConfigureSchema = z.object({ ...base, options: z.array(z.object({ id: optionId, materialItemId: z.string().min(1).max(200), retainImageId: z.string().min(1).max(200).optional() }).strict()).length(2) }).strict()
  .refine(value => new Set(value.options.map(option => option.id)).size === 2 && new Set(value.options.map(option => option.materialItemId)).size === 2, "Choose two distinct materials for both option slots.");
export type MaterialSelectionConfigureInput = z.infer<typeof materialSelectionConfigureSchema>;
export const materialSelectionDraftSchema = z.object({ ...base, options: z.array(z.object({ id: optionId, materialItemId: z.string().min(1).max(200).nullable(), note: z.string().trim().max(2000) }).strict()).length(2) }).strict().refine(value => new Set(value.options.map(option => option.id)).size === 2, "Supply both option slots.");
export const materialSelectionActionSchema = z.object({ ...base, action: z.enum(["publish", "withdraw", "revise", "approve", "request_changes"]), optionId: optionId.optional(), note: z.string().trim().max(2000).optional() }).strict().superRefine((value, context) => {
  if (value.action === "approve" ? !value.optionId : value.optionId !== undefined) context.addIssue({ code: "custom", path: ["optionId"], message: "Choose exactly one option only when approving." });
  if (["withdraw", "revise", "request_changes"].includes(value.action) && !value.note?.trim()) context.addIssue({ code: "custom", path: ["note"], message: "Record a reason." });
});
export type MaterialSelectionDraftInput = z.infer<typeof materialSelectionDraftSchema>;
export type MaterialSelectionActionInput = z.infer<typeof materialSelectionActionSchema>;
export type MaterialSelectionCommand = z.infer<typeof materialSelectionCommandSchema>;
export interface MaterialSelectionSourceLine {
  id: string; estimateId: string; lineItemId: string; mainLineId: string; lineName: string;
  roomId: string | null; roomName: string | null; sourceToken: string; sourceRevisionId: string;
  materials: MaterialSelectionMaterial[]; issues: string[];
  configuredMaterials?: MaterialSelectionConfiguredRow[]; configuredReferenceIds?: Record<string, { brandId: string | null; materialTypeId: string | null }>; configuredIdentityToken?: string; configuredIssues?: string[];
  imageSourceToken?: string; catalogueIssues?: string[]; requiresPhysicalApproval?: boolean;
}
export interface MaterialSelectionSource { projectId: string; lines: MaterialSelectionSourceLine[]; candidates?: MaterialSelectionSourceLine[]; issues: string[] }
export interface StoredMaterialSelectionImage extends MaterialSelectionImage { storageReference: string; sha256: string }
export interface StoredMaterialSelectionOption { id: MaterialSelectionOptionId; materialItemId: string | null; material: MaterialSelectionMaterial | null; note: string; image: StoredMaterialSelectionImage | null; configuredMaterial?: MaterialSelectionConfiguredSnapshot | null; configuredBindingToken?: string }
export interface StoredMaterialSelectionRound extends Omit<MaterialSelectionRound, "options" | "optionMode"> { optionMode?: "catalogue" | "image_only" | "configured" | "material_pair"; sourceToken: string; sourceRevisionId: string; options: StoredMaterialSelectionOption[] }
export interface MaterialSelectionEvent { id: string; action: string; actorId: string; occurredAt: string; roundId: string; note: string; optionId?: MaterialSelectionOptionId; idempotencyKey: string; requestDigest: string }
export interface StoredMaterialSelectionRow { brandChoice?: { typeId: string; brandId: string; version: number }; materialItemId: string; generation: number; version: number; rounds: StoredMaterialSelectionRound[] }
export interface MaterialSelectionState {
  id: string; projectId: string; estimateId: string; lineItemId: string; mainLineId: string; lineName: string;
  roomId: string | null; roomName: string | null; origin?: "automatic" | "manual"; materialRows?: StoredMaterialSelectionRow[]; materialRowsGeneration?: number; materialRowsSourceToken?: string; version: number; rounds: StoredMaterialSelectionRound[]; history: MaterialSelectionEvent[];
}
/** Repository-level invariants, shared by memory and Mongo persistence. */
export function materialSelectionSaveIsValid(current: MaterialSelectionState | null, next: MaterialSelectionState, expectedVersion: number): boolean {
  if ((current?.version ?? 0) !== expectedVersion || next.version !== expectedVersion || next.history.length !== (current?.history.length ?? 0) + 1 || next.rounds.length > 100 || new Set(next.rounds.map(round => round.id)).size !== next.rounds.length) return false;
  if (next.rounds.some(round => round.optionMode !== undefined && !["catalogue", "image_only", "configured"].includes(round.optionMode))) return false;
  if (next.rounds.some(round => (round.optionMode === "image_only" || round.optionMode === "configured") && (round.options.length !== 2 || new Set(round.options.map(option => option.id)).size !== 2 || round.options.some(option => !["option-1", "option-2"].includes(option.id))))) return false;
  if (next.materialRowsGeneration && !isDeepStrictEqual(next.rounds, current?.rounds ?? [])) return false;
  if (!materialSelectionRowsSaveIsValid(current, next)) return false;
  if (!current) return expectedVersion === 0 && (next.rounds.length === 1 || next.rounds.length === 0 && next.materialRows?.length === 1);
  if (["id", "projectId", "estimateId", "lineItemId", "mainLineId"].some(key => current[key as keyof MaterialSelectionState] !== next[key as keyof MaterialSelectionState]) || !isDeepStrictEqual(next.history.slice(0, -1), current.history)) return false;
  if (current.origin !== next.origin) return false;
  if (next.rounds.length < current.rounds.length || next.rounds.length > current.rounds.length + 1) return false;
  return current.rounds.every((round, index) => {
    const saved = next.rounds[index];
    if (!saved || saved.id !== round.id || saved.number !== round.number || saved.createdAt !== round.createdAt) return false;
    if (round.status === "draft") return round.optionMode !== "configured" ? round.optionMode !== "image_only" || ["image_only", "configured"].includes(saved.optionMode ?? "catalogue") : saved.optionMode === "configured";
    if (round.optionMode !== saved.optionMode || !isDeepStrictEqual(round.options, saved.options) || round.sourceToken !== saved.sourceToken || round.sourceRevisionId !== saved.sourceRevisionId || round.submittedAt !== saved.submittedAt) return false;
    if (round.status !== "published") return isDeepStrictEqual(round, saved);
    return ["published", "withdrawn", "changes_requested", "approved"].includes(saved.status);
  });
}

export function materialSelectionSpecificationFingerprint(material: KnowledgeMaterialConfiguration): string | undefined {
  return material.specification || material.packQuantity
    ? createKnowledgeContentDigest({ specification: material.specification, packQuantity: material.packQuantity })
    : undefined;
}

export const materialSelectionConfiguredRows = (line: MaterialSelectionSourceLine): MaterialSelectionConfiguredRow[] => line.configuredMaterials ?? line.materials.map(item => ({ ...item, minimumOrderQuantity: null, selectable: true, issues: [] }));
export function materialSelectionConfiguredSnapshot(row: MaterialSelectionConfiguredRow): MaterialSelectionConfiguredSnapshot {
  if (!row.selectable || !row.description || !row.brandName || !row.materialTypeName) throw new Error("Material is not selectable.");
  return { id: row.id, description: row.description, brandName: row.brandName, materialTypeName: row.materialTypeName, packSize: row.packSize, minimumOrderQuantity: row.minimumOrderQuantity,
    ...(row.specificationFingerprint ? { specificationFingerprint: row.specificationFingerprint } : {}) };
}
export const materialSelectionPreparationToken = (line: MaterialSelectionSourceLine) => materialSelectionDigest(["configured_preparation", line.configuredIdentityToken ?? line.imageSourceToken ?? line.sourceToken,
  [...materialSelectionConfiguredRows(line)].sort((a, b) => a.id.localeCompare(b.id)).map(row => [row, line.configuredReferenceIds?.[row.id] ?? null]), line.configuredIssues ?? []]);
export function materialSelectionConfiguredToken(line: MaterialSelectionSourceLine, round: StoredMaterialSelectionRound): string {
  const rows = materialSelectionConfiguredRows(line);
  return materialSelectionDigest(["configured_pair", line.configuredIdentityToken ?? line.imageSourceToken ?? line.sourceToken,
    [...round.options].sort((a, b) => a.id.localeCompare(b.id)).map(option => { const row = rows.find(row => row.id === option.materialItemId); return [option.id, option.materialItemId, row?.selectable ? materialSelectionConfiguredSnapshot(row) : null, line.configuredReferenceIds?.[option.materialItemId ?? ""] ?? null]; })]);
}
export const materialSelectionSourceToken = (line: MaterialSelectionSourceLine, round?: StoredMaterialSelectionRound) => round?.optionMode === "configured" ? materialSelectionConfiguredToken(line, round) : round?.optionMode === "image_only" || !round ? line.imageSourceToken ?? line.sourceToken : line.sourceToken;
export const materialSelectionSourceIssues = (line: MaterialSelectionSourceLine, round?: StoredMaterialSelectionRound) => round?.optionMode === "configured" ? [...line.issues, ...(line.configuredIssues ?? []),
  ...(round.options.some(option => !materialSelectionConfiguredRows(line).some(row => row.id === option.materialItemId && row.selectable)) ? ["Choose two available saved materials."] : [])] : round && round.optionMode !== "image_only" ? [...line.issues, ...(line.catalogueIssues ?? [])] : line.issues;

export const materialSelectionBindingToken = (line: MaterialSelectionSourceLine, row: MaterialSelectionConfiguredRow) => materialSelectionDigest([materialSelectionConfiguredSnapshot(row), line.configuredReferenceIds?.[row.id] ?? null]);

const rowBase = { ...base, generation: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER) };
export const materialSelectionRowCommandSchema = z.object(rowBase).strict();
export const materialSelectionRowPrepareSchema = z.object({ ...rowBase, selectBrand: z.literal(true).optional(), retainImages: z.array(z.object({ optionId, imageId: z.string().min(1).max(200) }).strict()).max(2).optional() }).strict().refine(value => !value.selectBrand || !value.retainImages?.length, "Select a brand separately from confirming photos.").refine(value => new Set(value.retainImages?.map(image => image.optionId)).size === (value.retainImages?.length ?? 0), "Confirm each option image once.");
export const materialSelectionRowActionSchema = z.object({ ...rowBase, action: z.enum(["publish", "withdraw", "revise", "approve", "request_changes"]), optionId: optionId.optional(), note: z.string().trim().max(2000).optional() }).strict().superRefine((value, context) => {
  if (value.action === "approve" ? !value.optionId : value.optionId !== undefined) context.addIssue({ code: "custom", path: ["optionId"], message: "Choose exactly one option only when approving." });
  if (["withdraw", "revise", "request_changes"].includes(value.action) && !value.note?.trim()) context.addIssue({ code: "custom", path: ["note"], message: "Record a reason." });
});
export const materialSelectionRowsIdentity = (line: MaterialSelectionSourceLine) => materialSelectionDigest(["material_rows", line.configuredIdentityToken ?? line.imageSourceToken ?? [line.id, line.estimateId, line.lineItemId, line.mainLineId, line.roomId, line.roomName, line.lineName], materialSelectionConfiguredRows(line).map(row => row.id).sort()]);
export const materialSelectionRowsGeneration = (line: MaterialSelectionSourceLine, state?: MaterialSelectionState) => state?.materialRowsGeneration ? state.materialRowsGeneration + (state.materialRowsSourceToken === materialSelectionRowsIdentity(line) ? 0 : 1) : 1;
export const materialSelectionRowToken = (line: MaterialSelectionSourceLine, materialItemId: string, generation: number) => materialSelectionDigest([materialSelectionRowsIdentity(line), generation, materialSelectionConfiguredRows(line).find(row => row.id === materialItemId) ?? null, line.configuredReferenceIds?.[materialItemId] ?? null]);
export const materialSelectionAllRounds = (state: MaterialSelectionState) => [...state.rounds, ...(state.materialRows ?? []).flatMap(row => row.rounds)];
/** A saved item stays the identity of its evidence even when several brands share a type. */
export function materialSelectionBrandGroup(line: MaterialSelectionSourceLine, state: MaterialSelectionState | undefined, materialItemId: string) {
  const typeId = line.configuredReferenceIds?.[materialItemId]?.materialTypeId;
  const variants = materialSelectionConfiguredRows(line).filter(item => typeId
    ? line.configuredReferenceIds?.[item.id]?.materialTypeId === typeId
    : item.id === materialItemId);
  const generation = materialSelectionRowsGeneration(line, state);
  const saved = (state?.materialRows ?? []).filter(row => row.generation === generation && variants.some(item => item.id === row.materialItemId));
  const eligible = variants.filter(item => item.selectable);
  const choice = typeId ? saved.filter(row => row.brandChoice?.typeId === typeId)
    .sort((a, b) => b.brandChoice!.version - a.brandChoice!.version)[0] : undefined;
  const valid = (row: StoredMaterialSelectionRow) => {
    const material = eligible.find(item => item.id === row.materialItemId);
    const head = row.rounds.at(-1);
    return Boolean(material && head && head.options.every(option => option.configuredBindingToken === materialSelectionBindingToken(line, material)));
  };
  const latest = (status: "approved" | "published") => saved.filter(row => row.rounds.at(-1)?.status === status && valid(row))
    .sort((a, b) => (b.rounds.at(-1)!.submittedAt ?? "").localeCompare(a.rounds.at(-1)!.submittedAt ?? ""))[0];
  const recorded = choice ?? latest("approved") ?? latest("published");
  const stillLinked = !choice || choice.brandChoice!.brandId === line.configuredReferenceIds?.[choice.materialItemId]?.brandId;
  const selectedId = recorded
    ? stillLinked ? eligible.find(item => item.id === recorded.materialItemId)?.id : undefined
    : eligible.length === 1 ? eligible[0]!.id : undefined;
  const selected = saved.find(row => row.materialItemId === selectedId);
  const head = selected?.rounds.at(-1);
  const locked = Boolean(selected && valid(selected) && (head?.status === "published" || head?.status === "approved"));
  return { typeId, selectedId, explicit: Boolean(choice), choiceVersion: choice?.brandChoice?.version, locked, selected,
    approved: Boolean(selected && valid(selected) && head?.status === "approved") };
}

/** One current, still-bound approval contributes to each required material type. */
export function materialSelectionContributingApprovals(line: MaterialSelectionSourceLine, state: MaterialSelectionState) {
  if (line.issues.length || line.configuredIssues?.length) return [];
  const groups = new Map<string, ReturnType<typeof materialSelectionBrandGroup>>();
  for (const item of materialSelectionConfiguredRows(line)) {
    const typeId = line.configuredReferenceIds?.[item.id]?.materialTypeId;
    const key = typeId ? "type:" + typeId : "item:" + item.id;
    if (!groups.has(key)) groups.set(key, materialSelectionBrandGroup(line, state, item.id));
  }
  if (!groups.size || [...groups.values()].some(group => !group.approved)) return [];
  return [...groups.values()].map(group => group.selected!.rounds.at(-1)!);
}
export function materialSelectionRowsApproved(line: MaterialSelectionSourceLine, state: MaterialSelectionState): boolean {
  return materialSelectionContributingApprovals(line, state).length > 0;
}
function materialSelectionRowsSaveIsValid(current: MaterialSelectionState | null, next: MaterialSelectionState): boolean {
  const rows = next.materialRows ?? [], before = current?.materialRows ?? [];
  if (!rows.length && !before.length) return !next.materialRowsGeneration;
  if (!Number.isSafeInteger(next.materialRowsGeneration) || !next.materialRowsSourceToken || next.materialRowsGeneration! < (current?.materialRowsGeneration ?? 1) || next.materialRowsGeneration! > (current?.materialRowsGeneration ?? 0) + 1) return false;
  if (current?.materialRowsGeneration && next.materialRowsGeneration === current.materialRowsGeneration && next.materialRowsSourceToken !== current.materialRowsSourceToken) return false;
  if (new Set(rows.map(row => `${row.generation}:${row.materialItemId}`)).size !== rows.length || rows.length < before.length || rows.length > before.length + 1) return false;
  if (rows.some(row => !Number.isSafeInteger(row.version) || row.version < 1 || !Number.isSafeInteger(row.generation) || row.generation < 1 || row.generation > next.materialRowsGeneration! || row.rounds.length < 1 || row.rounds.length > 100 || new Set(row.rounds.map(round => round.id)).size !== row.rounds.length || row.rounds.some(round => round.optionMode !== "material_pair" || round.options.length !== 2 || new Set(round.options.map(option => option.id)).size !== 2 || round.options.some(option => !["option-1", "option-2"].includes(option.id) || option.materialItemId !== row.materialItemId || option.configuredMaterial?.id !== row.materialItemId)))) return false;
  const choiceEvent = next.history.at(-1);
  const updatedChoices = rows.filter(row => {
    const old = before.find(previous => previous.generation === row.generation && previous.materialItemId === row.materialItemId);
    return !isDeepStrictEqual(old?.brandChoice, row.brandChoice);
  });
  if (choiceEvent?.action === "row_select_brand") {
    const selected = updatedChoices[0];
    if (updatedChoices.length !== 1 || !selected?.brandChoice?.typeId || !selected.brandChoice.brandId || selected.brandChoice.version !== next.version + 1 ||
      selected.generation !== next.materialRowsGeneration || selected.rounds.at(-1)?.id !== choiceEvent.roundId) return false;
    const old = before.find(row => row.generation === selected.generation && row.materialItemId === selected.materialItemId);
    if (old && !isDeepStrictEqual(old.rounds, selected.rounds)) return false;
  } else if (updatedChoices.length) return false;
  let changed = rows.length - before.length;
  for (const old of before) {
    const row = rows.find(row => row.generation === old.generation && row.materialItemId === old.materialItemId);
    if (!row) return false;
    if (isDeepStrictEqual(old, row)) continue;
    changed++;
    if (old.generation !== next.materialRowsGeneration || row.version !== old.version + 1 || row.rounds.length < old.rounds.length || row.rounds.length > old.rounds.length + 1) return false;
    if (row.rounds.length > old.rounds.length && (old.rounds.at(-1)?.status === "draft" || old.rounds.at(-1)?.status === "published" || row.rounds.at(-1)?.status !== "draft" || row.rounds.at(-1)?.number !== old.rounds.length + 1)) return false;
    for (const [index, round] of old.rounds.entries()) {
      const saved = row.rounds[index]!;
      if (round.id !== saved.id || round.number !== saved.number || round.createdAt !== saved.createdAt) return false;
      if (round.status === "draft") { if (!["draft", "published"].includes(saved.status)) return false; continue; }
      if (round.status !== "published") { if (!isDeepStrictEqual(round, saved)) return false; continue; }
      if (!isDeepStrictEqual(round.options, saved.options) || round.sourceToken !== saved.sourceToken || round.sourceRevisionId !== saved.sourceRevisionId || round.submittedAt !== saved.submittedAt || !["published", "withdrawn", "approved", "changes_requested"].includes(saved.status)) return false;
    }
  }
  return changed === 1 && rows.filter(row => !before.some(old => old.generation === row.generation && old.materialItemId === row.materialItemId)).every(row => row.version === 1 && row.generation === next.materialRowsGeneration && row.rounds.length === 1 && row.rounds[0]?.number === 1 && row.rounds[0]?.status === "draft");
}
