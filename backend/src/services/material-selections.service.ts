import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Readable } from "node:stream";
import type { MaterialSelectionRowAction, MaterialSelectionRowDetail, MaterialSelectionRowCommand, MaterialSelectionRowPrepareCommand, MaterialSelectionRowRoundCommand, MaterialSelectionAction, MaterialSelectionDetail, MaterialSelectionOptionId, MaterialSelectionsView, MaterialSelectionRound, MaterialSelectionCandidatesView, MaterialSelectionAddCommand, MaterialSelectionConfiguredSnapshot } from "../contracts/material-selections.js";
import { materialSelectionBrandGroup, materialSelectionRowsApproved, materialSelectionAllRounds, materialSelectionRowsIdentity, materialSelectionRowsGeneration, materialSelectionRowToken, materialSelectionRowCommandSchema, materialSelectionRowPrepareSchema, materialSelectionRowActionSchema, type StoredMaterialSelectionRow, materialSelectionBindingToken, materialSelectionConfiguredRows, materialSelectionConfiguredSnapshot, materialSelectionPreparationToken, materialSelectionConfiguredToken, materialSelectionConfigureSchema, type MaterialSelectionConfigureInput, materialSelectionAddSchema, materialSelectionSourceToken, materialSelectionSourceIssues, materialSelectionActionSchema, materialSelectionCommandSchema, materialSelectionDraftSchema, materialSelectionDigest, type MaterialSelectionState, type MaterialSelectionSourceLine, type MaterialSelectionCommand, type MaterialSelectionDraftInput, type MaterialSelectionActionInput, type StoredMaterialSelectionRound, type StoredMaterialSelectionImage } from "../domain/material-selections.js";
import { emptyDesignWorkflowState, workflowStageStartAt, workflowClientKickoffCompleted } from "../domain/design-workflow-state.js";
import { RepositoryConflictError, type AppRepository } from "../repositories/types.js";
import { ApiError } from "../middleware/errors.js";
import type { ValidatedUpload } from "../middleware/upload.js";
import type { FileStorage } from "../storage/storage.js";
import type { PublicUser } from "./auth.service.js";
import type { AuditService } from "./audit.service.js";
import { hydrateDesignWorkflowState, requireDesignWorkflowReadScope } from "./design-workflow-state.service.js";
import { requireActor } from "./workflow.js";

function notFound(): never { throw new ApiError(404, "NOT_FOUND", "The requested material selection was not found."); }
function conflict(message = "Material selection changed. Refresh before continuing."): never { throw new ApiError(409, "MATERIAL_SELECTION_CONFLICT", message); }
function denied(): never { throw new ApiError(403, "MATERIAL_SELECTION_ACTION_FORBIDDEN", "This material selection action is not available."); }
const optionIds: MaterialSelectionOptionId[] = ["option-1", "option-2"];
const current = (state?: MaterialSelectionState) => state?.rounds.at(-1);
const imagePublic = (image: StoredMaterialSelectionImage | null) => image ? { id: image.id, filename: image.filename, mimeType: image.mimeType, byteSize: image.byteSize } : null;
const publicRound = (round: StoredMaterialSelectionRound): MaterialSelectionRound => ({ optionMode: round.optionMode ?? "catalogue", id: round.id, number: round.number, status: round.status, createdAt: round.createdAt, submittedAt: round.submittedAt, approvedAt: round.approvedAt, decidedAt: round.decidedAt, selectedOptionId: round.selectedOptionId, decisionNote: round.decisionNote, options: round.options.map(({ configuredBindingToken: _privateBindingToken, ...option }) => ({ ...option, image: imagePublic(option.image) })) });
export function createMaterialSelectionsService(input: { repository: AppRepository; audit: AuditService; storage: FileStorage; clock?: () => Date }) {
  const { repository, audit, storage } = input;
  const clock = input.clock ?? (() => new Date());
  async function context(tx: AppRepository, actor: PublicUser, projectId: string, lock = false) {
    if (lock) { await tx.coordinateAuthorizationMutation(); await requireActor(tx, actor); }
    const scope = await requireDesignWorkflowReadScope(tx, actor, projectId);
    const source = await tx.findMaterialSelectionSource(projectId, lock); if (!source) notFound();
    const states = await tx.listMaterialSelections(projectId);
    const workflow = await hydrateDesignWorkflowState(tx, projectId, await tx.findDesignWorkflowState(projectId) ?? emptyDesignWorkflowState(projectId), lock);
    const kickoffAvailable = Boolean(workflowStageStartAt(workflow, "client_kickoff", clock().getTime()) || workflowClientKickoffCompleted(workflow));
    const completed = scope.project.status === "completed";
    const designer = actor.role === "designer" && scope.capabilities.designer;
    const client = actor.role === "client" && scope.project.clientId === actor.id;
    return { source, states, kickoffAvailable, completed, designer, client, readOnly: completed || !kickoffAvailable || source.issues.length > 0 };
  }
  type Context = Awaited<ReturnType<typeof context>>;
  const allLines = (ctx: Context) => [...ctx.source.lines, ...(ctx.source.candidates ?? [])];
  const memberLine = (ctx: Context, id: string) => ctx.source.lines.find(row => row.id === id) ?? (ctx.states.some(row => row.id === id) ? ctx.source.candidates?.find(row => row.id === id) : undefined);
  function preparationMode(ctx: Context, line: MaterialSelectionSourceLine, state?: MaterialSelectionState): "configured" | "image_only" {
    const manual = state?.origin === "manual" || !ctx.source.lines.some(row => row.id === line.id);
    return manual && !materialSelectionConfiguredRows(line).length && !(line.configuredIssues?.length) ? "image_only" : "configured";
  }
  function configuredComplete(line: MaterialSelectionSourceLine, round: StoredMaterialSelectionRound) {
    const rows = materialSelectionConfiguredRows(line);
    return round.options.length === 2 && new Set(round.options.map(option => option.materialItemId)).size === 2 && optionIds.every(id => round.options.filter(option => option.id === id).length === 1) && round.options.every(option => {
      const row = rows.find(row => row.id === option.materialItemId);
      return row?.selectable && option.configuredMaterial && isDeepStrictEqual(option.configuredMaterial, materialSelectionConfiguredSnapshot(row)) && option.configuredBindingToken === materialSelectionBindingToken(line, row);
    });
  }
  function actions(ctx: Context, line: MaterialSelectionSourceLine | undefined, state: MaterialSelectionState | undefined): MaterialSelectionAction[] {
    if (ctx.readOnly || !line || state?.materialRowsGeneration) return [];
    const round = current(state);
    if (ctx.designer) {
      const mode = preparationMode(ctx, line, state);
      if (!round || round.status === "draft") {
        if (mode === "configured") {
          const requiresBrandChoice = Object.values(line.configuredReferenceIds ?? {}).some(ref => ref.materialTypeId);
          const ready = round?.optionMode === "configured" && configuredComplete(line, round) && !materialSelectionSourceIssues(line, round).length && round.sourceToken === materialSelectionSourceToken(line, round);
          return ["configure_materials", ...(round ? ["remove_image"] as const : []), ...(ready ? ["upload_image"] as const : []), ...(ready && !requiresBrandChoice && round.options.every(option => option.image) ? ["publish"] as const : [])];
        }
        if (!round) return ["initialize_images"];
        if (round.optionMode === "configured") return ["configure_materials", "remove_image"];
        const imageOnly = round.optionMode === "image_only";
        const complete = round.options.length === 2 && optionIds.every(id => round.options.filter(option => option.id === id && option.image).length === 1);
        const validMaterials = imageOnly || round.options.every(option => option.material) && round.options[0]?.materialItemId !== round.options[1]?.materialItemId;
        return [...(!imageOnly || round.sourceToken !== materialSelectionSourceToken(line, round) ? ["initialize_images"] as const : []), "upload_image", "remove_image", ...(!materialSelectionSourceIssues(line, round).length && round.sourceToken === materialSelectionSourceToken(line, round) && complete && validMaterials ? ["publish"] as const : [])];
      }
      return round.status === "published" ? ["withdraw"] : ["revise"];
    }
    return ctx.client && round?.status === "published" && !materialSelectionSourceIssues(line, round).length && round.sourceToken === materialSelectionSourceToken(line, round) && (round.optionMode !== "configured" || configuredComplete(line, round)) ? ["approve", "request_changes"] : [];
  }
  function present(ctx: Context, id: string): MaterialSelectionDetail {
    const line = memberLine(ctx, id);
    const state = ctx.states.find(item => item.id === id);
    const identity = line ?? state; if (!identity) notFound();
    if (ctx.client && (!state || !materialSelectionAllRounds(state).some(round => round.status !== "draft"))) notFound();
    const visible = state?.rounds.filter(round => !ctx.client || round.status !== "draft") ?? [];
    const head = ctx.client ? visible.at(-1) : current(state);
    const missingSource = !line || ctx.source.issues.length > 0;
    const stale = (head?.status === "published" || head?.status === "draft" && head.optionMode === "configured") && (!line || head.sourceToken !== materialSelectionSourceToken(line, head));
    const rowMode = rowsEnabled(line, state);
    const materialRows = rowMode ? presentRows(ctx, line, state) : undefined;
    const preparation = rowMode ? "material_rows" : line ? preparationMode(ctx, line, state) : null;
    const preparationIssues = line && preparation === "material_rows" && !materialSelectionConfiguredRows(line).length ? ["Save a material item in Configuration."] : line && preparation === "configured" && (!head || head.status === "draft") ? [...(line.configuredIssues ?? []), ...(materialSelectionConfiguredRows(line).filter(row => row.selectable).length < 2 ? ["Add two selectable saved materials to this Main Line in Configuration."] : [])] : [];
    const issues = [...preparationIssues, ...ctx.source.issues, ...(line ? state?.materialRowsGeneration ? [...line.issues, ...(line.configuredIssues ?? [])] : materialSelectionSourceIssues(line, head) : []), ...(!line ? ["This item is no longer available in the current approved scope."] : []), ...(stale && !state?.materialRowsGeneration ? ["Configuration changed. The Designer must publish a new options revision."] : [])];
    let status: MaterialSelectionDetail["status"];
    if (rowMode && (state?.materialRowsGeneration || !head)) {
      const generation = line && materialSelectionRowsGeneration(line, state);
      const active = materialRows?.filter(row => row.generation === generation) ?? [];
      const applicable = active.filter(row => {
        if (!row.materialTypeId || row.selectedForType) return true;
        return !active.some(sibling => sibling.materialTypeId === row.materialTypeId &&
          (sibling.selectedForType || sibling.status !== "configuration_issue" && row.status === "configuration_issue"));
      });
      if (line && state?.materialRowsGeneration && materialSelectionRowsApproved(line, state)) status = "approved";
      else if (!line || !materialSelectionConfiguredRows(line).length || applicable.some(row => row.status === "configuration_issue")) status = "configuration_issue";
      else status = applicable.some(row => row.status === "awaiting_client") ? "awaiting_client" : "needs_options";
    } else {
      status = head?.status === "approved" ? "approved" : missingSource || stale || (line && materialSelectionSourceIssues(line, head).length) ? "configuration_issue" : head?.status === "published" ? "awaiting_client" : head?.status === "changes_requested" ? "changes_requested" : "needs_options";
    }
    return { origin: state?.origin ?? "automatic", requiresPhysicalApproval: line?.requiresPhysicalApproval ?? true, projectId: ctx.source.projectId, id, lineItemId: identity.lineItemId, mainLineId: identity.mainLineId, lineName: identity.lineName, roomId: identity.roomId, roomName: identity.roomName,
      materialRows, materialRowsGeneration: rowMode && line ? materialSelectionRowsGeneration(line, state) : state?.materialRowsGeneration ?? null,
      version: state?.version ?? 0, sourceToken: line ? materialSelectionSourceToken(line, head) : null, status, issues: ctx.client && issues.length ? ["These options need Designer review before a decision can be recorded."] : issues,
      configuredMaterials: ctx.client || !line ? [] : materialSelectionConfiguredRows(line), preparationMode: ctx.client ? null : preparation,
      preparationSourceToken: ctx.client || !line ? null : preparation !== "image_only" ? materialSelectionPreparationToken(line) : materialSelectionSourceToken(line, head),
      availableMaterials: ctx.client ? [] : line?.materials ?? [], rounds: visible.map(publicRound), currentRoundId: head?.id ?? null, availableActions: actions(ctx, line, state) };
  }
  function view(ctx: Context): MaterialSelectionsView {
    const ids = [...new Set([...(ctx.kickoffAvailable && !ctx.completed ? ctx.source.lines.map(line => line.id) : []), ...ctx.states.map(state => state.id)])];
    const items = ids.filter(id => !ctx.client || ctx.states.some(state => state.id === id && materialSelectionAllRounds(state).some(round => round.status !== "draft"))).map(id => present(ctx, id));
    return { projectId: ctx.source.projectId, kickoffAvailable: ctx.kickoffAvailable, readOnly: ctx.readOnly, canPrepare: ctx.designer && !ctx.readOnly, pendingCount: items.filter(item => item.status !== "approved").length, issues: ctx.client && ctx.source.issues.length ? ["Material selections need Designer review."] : ctx.source.issues, items };
  }
  async function transaction<T>(fn: (tx: AppRepository) => Promise<T>): Promise<T> {
    try { return await repository.runInTransaction(fn); }
    catch (error) { if (error instanceof RepositoryConflictError) conflict(error.message); throw error; }
  }
  function parse<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }, value: unknown): T {
    const parsed = schema.safeParse(value); if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Supply valid material selection options, versions and a decision reason."); return parsed.data;
  }
  function freshRound(line: MaterialSelectionSourceLine, number: number, old?: StoredMaterialSelectionRound, optionMode: "catalogue" | "image_only" | "configured" = "image_only"): StoredMaterialSelectionRound {
    return { id: `material-round-${randomUUID()}`, number, optionMode, status: "draft", sourceToken: optionMode === "image_only" ? line.imageSourceToken ?? line.sourceToken : line.sourceToken, sourceRevisionId: line.sourceRevisionId,
      createdAt: clock().toISOString(), submittedAt: null, approvedAt: null, decidedAt: null, selectedOptionId: null, decisionNote: null,
      options: optionIds.map(id => { const before = old?.options.find(option => option.id === id); const material = optionMode === "catalogue" ? line.materials.find(item => item.id === before?.materialItemId) ?? null : null;
        return { id, materialItemId: material?.id ?? null, material, note: optionMode === "catalogue" ? before?.note ?? "" : "", image: optionMode === "image_only" ? before?.image ?? null : material && before ? before.image : null }; }) };
  }
  async function mutate(actor: PublicUser, projectId: string, id: string, command: MaterialSelectionCommand, operation: string, payload: unknown,
    apply: (ctx: Context, line: MaterialSelectionSourceLine, state: MaterialSelectionState) => void | Promise<void>): Promise<MaterialSelectionDetail> {
    let obsoleteImages: string[] = [];
    const result = await transaction(async tx => {
      obsoleteImages = [];
      const ctx = await context(tx, actor, projectId, true);
      const line = operation === "add_main_line" ? allLines(ctx).find(row => row.id === id) : memberLine(ctx, id);
      const existing = ctx.states.find(row => row.id === id);
      if (!line && !existing) notFound();
      if (!(ctx.designer || ctx.client)) denied();
      const requestDigest = materialSelectionDigest([actor.id, projectId, id, operation, command, payload]);
      const replay = existing?.history.find(event => event.idempotencyKey === command.idempotencyKey);
      if (replay) { if (replay.actorId !== actor.id || replay.requestDigest !== requestDigest) conflict("The retry key belongs to a different action."); return present(ctx, id); }
      if (ctx.readOnly || !line) conflict("Material selection is not available for the current project stage or source.");
      if (existing?.materialRowsGeneration) conflict("Use the material row workflow for this selection.");
      const expectedSource = operation === "configure_materials" ? materialSelectionPreparationToken(line) : materialSelectionSourceToken(line, current(existing));
      const legacyInitialDraft = operation === "save_draft" && !existing && command.sourceToken === line.sourceToken;
      if ((existing?.version ?? 0) !== command.expectedVersion || expectedSource !== command.sourceToken && !legacyInitialDraft) conflict();
      const state: MaterialSelectionState = existing ? structuredClone(existing) : { id, projectId, estimateId: line.estimateId, lineItemId: line.lineItemId, mainLineId: line.mainLineId, lineName: line.lineName, roomId: line.roomId, roomName: line.roomName, origin: operation === "add_main_line" ? "manual" : "automatic", version: 0, rounds: [], history: [] };
      await apply(ctx, line, state);
      state.history.push({ id: `material-event-${randomUUID()}`, action: operation, actorId: actor.id, occurredAt: clock().toISOString(), roundId: current(state)!.id, note: typeof (payload as { note?: unknown })?.note === "string" ? (payload as { note: string }).note : "", idempotencyKey: command.idempotencyKey, requestDigest });
      const retainedReferences = new Set(state.rounds.flatMap(round => round.options.flatMap(option => option.image ? [option.image.storageReference] : [])));
      obsoleteImages = [...new Set(existing?.rounds.flatMap(round => round.options.flatMap(option => option.image && !retainedReferences.has(option.image.storageReference) ? [option.image.storageReference] : [])) ?? [])];
      const saved = await tx.saveMaterialSelection(state, command.expectedVersion);
      await audit.append({ actorId: actor.id, action: "material_selection_action_recorded", entityType: "material_selection", entityId: id, occurredAt: clock().toISOString(), oldValues: { version: command.expectedVersion }, newValues: { projectId, version: saved.version, roundId: current(saved)!.id, action: operation, selectedOptionId: current(saved)!.selectedOptionId }, reason: state.history.at(-1)!.note || null }, tx);
      ctx.states = [...ctx.states.filter(row => row.id !== id), saved];
      return present(ctx, id);
    });
    const cleanup = await Promise.allSettled(obsoleteImages.map(reference => storage.delete(reference)));
    if (cleanup.some(result => result.status === "rejected")) console.warn("[material-selection] orphan-cleanup-failed replaced-draft-image");
    return result;
  }
  function requireDraft(ctx: Context, state: MaterialSelectionState, roundId: string, option: string) {
    if (!ctx.designer) denied();
    const round = current(state); if (!round || round.id !== roundId || round.status !== "draft") conflict("Only the current draft can be edited.");
    const slot = round.options.find(row => row.id === option); if (!slot) notFound();
    return { round, slot };
  }
  function rowsEnabled(line: MaterialSelectionSourceLine | undefined, state?: MaterialSelectionState) {
    return Boolean(state?.materialRowsGeneration || line && !["published", "approved"].includes(current(state)?.status ?? "") && !(state?.origin === "manual" && !materialSelectionConfiguredRows(line).length && !line.configuredIssues?.length));
  }
  function rowCommandToken(line: MaterialSelectionSourceLine, state: MaterialSelectionState | undefined, materialItemId: string) {
    const base = materialSelectionRowToken(line, materialItemId, materialSelectionRowsGeneration(line, state));
    const group = materialSelectionBrandGroup(line, state, materialItemId);
    return group.choiceVersion ? materialSelectionDigest([base, group.typeId, group.choiceVersion]) : base;
  }
  function rowActions(ctx: Context, line: MaterialSelectionSourceLine, state: MaterialSelectionState | undefined, materialItemId: string): MaterialSelectionRowAction[] {
    if (ctx.readOnly) return [];
    const generation = materialSelectionRowsGeneration(line, state);
    const row = state?.materialRows?.find(row => row.generation === generation && row.materialItemId === materialItemId);
    const round = row?.rounds.at(-1);
    const material = materialSelectionConfiguredRows(line).find(row => row.id === materialItemId);
    const ready = material?.selectable && !line.issues.length && !line.configuredIssues?.length;
    const fresh = round?.sourceToken === materialSelectionRowToken(line, materialItemId, generation);
    const group = materialSelectionBrandGroup(line, state, materialItemId);
    if (group.typeId && group.selectedId !== materialItemId) {
      if (round?.status === "published" && !group.explicit) {
        if (ctx.designer) return ["withdraw"];
        if (ctx.client && ready && fresh) return ["approve", "request_changes"];
      }
      return ctx.designer && ready && line.configuredReferenceIds?.[materialItemId]?.brandId && !group.locked ? ["select_brand"] : [];
    }
    if (ctx.designer) {
      if (!round || round.status === "draft") return [...(ready ? ["prepare"] as const : []), ...(round ? ["remove_image"] as const : []), ...(ready && fresh ? ["upload_image"] as const : []), ...(ready && fresh && round?.options.every(option => option.image) ? ["publish"] as const : [])];
      return round.status === "published" ? ["withdraw"] : ["revise"];
    }
    return ctx.client && round?.status === "published" && ready && fresh ? ["approve", "request_changes"] : [];
  }
  function presentRows(ctx: Context, line: MaterialSelectionSourceLine | undefined, state?: MaterialSelectionState): MaterialSelectionRowDetail[] {
    const generation = line ? materialSelectionRowsGeneration(line, state) : state?.materialRowsGeneration ?? 1;
    const ids = [...new Set([...(line ? materialSelectionConfiguredRows(line).map(row => row.id) : []), ...(state?.materialRows ?? []).filter(row => row.generation === generation).map(row => row.materialItemId)])];
    const active: MaterialSelectionRowDetail[] = ids.flatMap(materialItemId => {
      const saved = state?.materialRows?.find(row => row.generation === generation && row.materialItemId === materialItemId);
      const all = saved?.rounds ?? [];
      const rounds = all.filter(round => !ctx.client || round.status !== "draft");
      if (ctx.client && !rounds.length) return [];
      const head = saved?.rounds.at(-1);
      const material = line && materialSelectionConfiguredRows(line).find(row => row.id === materialItemId);
      const token = material && line ? rowCommandToken(line, state, materialItemId) : null;
      const bindingToken = line && materialSelectionRowToken(line, materialItemId, generation);
      const group = line && materialSelectionBrandGroup(line, state, materialItemId);
      const issues = [...ctx.source.issues, ...(line?.issues ?? []), ...(line?.configuredIssues ?? []), ...(!material ? ["This saved material is no longer available."] : material.issues), ...(head && ["draft", "published"].includes(head.status) && head.sourceToken !== bindingToken ? ["Confirm or replace the images for the changed material."] : [])];
      const visibleHead = ctx.client ? rounds.at(-1) : head;
      const approvedStillBound = head?.status === "approved" && material?.selectable &&
        head.options.every(option => option.configuredBindingToken === materialSelectionBindingToken(line!, material));
      if (head?.status === "approved" && !approvedStillBound) issues.push("The approved brand details changed in Configuration. Review the saved decision before preparing a revision.");
      const status = approvedStillBound ? "approved" : issues.length || !material?.selectable ? "configuration_issue" : head?.status === "published" ? "awaiting_client" : head?.status === "changes_requested" ? "changes_requested" : "needs_options";
      const groupFields = ctx.client || !group?.typeId ? {} : { materialTypeId: group.typeId, brandId: line?.configuredReferenceIds?.[materialItemId]?.brandId ?? null, selectedForType: group.selectedId === materialItemId };
      return [{ ...groupFields, materialItemId, generation, version: saved?.version ?? 0, sourceToken: token, material: ctx.client || head && head.status !== "draft" ? visibleHead?.options[0]?.configuredMaterial ?? null : material?.selectable ? materialSelectionConfiguredSnapshot(material) : null, status, issues: ctx.client && issues.length ? ["These options need Designer review."] : issues, rounds: rounds.map(publicRound), currentRoundId: visibleHead?.id ?? null, availableActions: line && material ? rowActions(ctx, line, state, materialItemId) : [] }];
    });
    const historical: MaterialSelectionRowDetail[] = (state?.materialRows ?? []).filter(row => row.generation !== generation).flatMap(row => {
      const rounds = row.rounds.filter(round => !ctx.client || round.status !== "draft"), head = rounds.at(-1);
      if (!head) return [];
      return [{ materialItemId: row.materialItemId, generation: row.generation, version: row.version, sourceToken: null, material: head.options[0]?.configuredMaterial ?? null, status: head.status === "approved" ? "approved" : "needs_options", issues: [], rounds: rounds.map(publicRound), currentRoundId: head.id, availableActions: [] }];
    });
    return [...active, ...historical];
  }
  async function mutateRow(actor: PublicUser, projectId: string, id: string, materialItemId: string, command: MaterialSelectionRowCommand, operation: string, payload: unknown,
    apply: (ctx: Context, line: MaterialSelectionSourceLine, row: StoredMaterialSelectionRow) => void | Promise<void>): Promise<MaterialSelectionDetail> {
    let obsolete: string[] = [];
    const result = await transaction(async tx => {
      obsolete = [];
      const ctx = await context(tx, actor, projectId, true);
      const existing = ctx.states.find(state => state.id === id), line = memberLine(ctx, id);
      if (!line && !existing) notFound();
      if (!(ctx.designer || ctx.client)) denied();
      const requestDigest = materialSelectionDigest([actor.id, projectId, id, materialItemId, operation, command, payload]);
      const replay = existing?.history.find(event => event.idempotencyKey === command.idempotencyKey);
      if (replay) { if (replay.actorId !== actor.id || replay.requestDigest !== requestDigest) conflict("The retry key belongs to a different action."); return present(ctx, id); }
      if (ctx.readOnly || !line || !rowsEnabled(line, existing)) conflict("Material rows are not available for this source or legacy round.");
      const material = materialSelectionConfiguredRows(line).find(row => row.id === materialItemId);
      if (!material) notFound();
      const generation = materialSelectionRowsGeneration(line, existing);
      const before = existing?.materialRows?.find(row => row.generation === generation && row.materialItemId === materialItemId);
      if (command.generation !== generation || (before?.version ?? 0) !== command.expectedVersion || command.sourceToken !== rowCommandToken(line, existing, materialItemId)) conflict();
      if (!rowActions(ctx, line, existing, materialItemId).includes(operation as MaterialSelectionRowAction)) denied();
      const state: MaterialSelectionState = existing ? structuredClone(existing) : { id, projectId, estimateId: line.estimateId, lineItemId: line.lineItemId, mainLineId: line.mainLineId, lineName: line.lineName, roomId: line.roomId, roomName: line.roomName, origin: "automatic", version: 0, rounds: [], history: [] };
      state.materialRows ??= [];
      let row = state.materialRows.find(row => row.generation === generation && row.materialItemId === materialItemId);
      if (!row) { if (operation !== "prepare" && operation !== "select_brand") conflict("Prepare this material first."); row = { materialItemId, generation, version: 0, rounds: [] }; state.materialRows.push(row); }
      state.materialRowsGeneration = generation; state.materialRowsSourceToken = materialSelectionRowsIdentity(line);
      if (operation === "select_brand") {
        const refs = line.configuredReferenceIds?.[materialItemId];
        if (!refs?.materialTypeId || !refs.brandId) conflict("Review this brand in Configuration.");
        row.brandChoice = { typeId: refs.materialTypeId, brandId: refs.brandId, version: state.version + 1 };
      }
      await apply(ctx, line, row);
      row.version++;
      const round = row.rounds.at(-1)!;
      state.history.push({ id: `material-event-${randomUUID()}`, action: `row_${operation}`, actorId: actor.id, occurredAt: clock().toISOString(), roundId: round.id, note: typeof (payload as { note?: unknown })?.note === "string" ? (payload as { note: string }).note : "", idempotencyKey: command.idempotencyKey, requestDigest });
      const retained = new Set(materialSelectionAllRounds(state).flatMap(round => round.options.flatMap(option => option.image ? [option.image.storageReference] : [])));
      obsolete = [...new Set((existing ? materialSelectionAllRounds(existing) : []).flatMap(round => round.options.flatMap(option => option.image && !retained.has(option.image.storageReference) ? [option.image.storageReference] : [])))];
      const saved = await tx.saveMaterialSelection(state, existing?.version ?? 0);
      await audit.append({ actorId: actor.id, action: "material_selection_action_recorded", entityType: "material_selection", entityId: id, occurredAt: clock().toISOString(), oldValues: { version: existing?.version ?? 0, rowVersion: before?.version ?? 0 }, newValues: { projectId, materialItemId, generation, version: saved.version, rowVersion: row.version, roundId: round.id, action: operation, selectedOptionId: round.selectedOptionId }, reason: state.history.at(-1)!.note || null }, tx);
      ctx.states = [...ctx.states.filter(state => state.id !== id), saved];
      return present(ctx, id);
    });
    const cleanup = await Promise.allSettled(obsolete.map(reference => storage.delete(reference)));
    if (cleanup.some(result => result.status === "rejected")) console.warn("[material-selection] orphan-cleanup-failed replaced-draft-image");
    return result;
  }
  function pairRound(line: MaterialSelectionSourceLine, row: StoredMaterialSelectionRow): StoredMaterialSelectionRound {
    const material = materialSelectionConfiguredRows(line).find(material => material.id === row.materialItemId)!;
    if (!material.selectable) conflict("Review this saved material in Configuration.");
    const round = freshRound(line, row.rounds.length + 1);
    round.optionMode = "material_pair"; round.sourceToken = materialSelectionRowToken(line, material.id, row.generation);
    round.options = optionIds.map(id => ({ id, materialItemId: material.id, material: null, configuredMaterial: materialSelectionConfiguredSnapshot(material), configuredBindingToken: materialSelectionBindingToken(line, material), note: "", image: null }));
    return round;
  }
  function rowDraft(row: StoredMaterialSelectionRow, roundId: string, optionId: string) {
    const round = row.rounds.at(-1); if (!round || round.id !== roundId || round.status !== "draft") conflict("Only the current material draft can be edited.");
    const slot = round.options.find(option => option.id === optionId); if (!slot) notFound(); return slot;
  }

  return {
    async prepareRow(actor: PublicUser, projectId: string, id: string, materialItemId: string, raw: MaterialSelectionRowPrepareCommand) {
      const command = parse(materialSelectionRowPrepareSchema, raw);
      if (command.selectBrand) {
        return mutateRow(actor, projectId, id, materialItemId, command, "select_brand", command, (_ctx, line, row) => {
          if (!row.rounds.length) row.rounds.push(pairRound(line, row));
        });
      }
      return mutateRow(actor, projectId, id, materialItemId, command, "prepare", command, (_ctx, line, row) => {
        const old = row.rounds.at(-1);
        if (old && old.status !== "draft") conflict("Create a new revision before preparing images.");
        const replacement = pairRound(line, row);
        for (const retain of command.retainImages ?? []) if (!old?.options.some(option => option.id === retain.optionId && option.image?.id === retain.imageId)) conflict("The image to confirm has changed.");
        if (old) {
          replacement.id = old.id; replacement.number = old.number; replacement.createdAt = old.createdAt;
          for (const option of replacement.options) {
            const before = old.options.find(item => item.id === option.id)!;
            if (before.image && (old.sourceToken === replacement.sourceToken || command.retainImages?.some(retain => retain.optionId === option.id && retain.imageId === before.image!.id))) option.image = before.image;
          }
          row.rounds[row.rounds.length - 1] = replacement;
        } else row.rounds.push(replacement);
      });
    },
    async actRow(actor: PublicUser, projectId: string, id: string, materialItemId: string, roundId: string, raw: MaterialSelectionRowRoundCommand) {
      const command = parse(materialSelectionRowActionSchema, raw);
      return mutateRow(actor, projectId, id, materialItemId, command, command.action, { ...command, roundId }, async (_ctx, line, row) => {
        const round = row.rounds.at(-1); if (!round || round.id !== roundId) conflict();
        if (command.action === "publish") {
          for (const option of round.options) await verifiedBytes(option.image!);
          round.status = "published"; round.submittedAt = clock().toISOString();
        } else if (command.action === "revise") {
          if (row.rounds.length >= 100) throw new ApiError(422, "MATERIAL_SELECTION_REVISION_LIMIT", "This material has reached the supported revision limit.");
          row.rounds.push(pairRound(line, row));
        } else {
          if (command.action === "approve") for (const option of round.options) await verifiedBytes(option.image!);
          round.status = command.action === "approve" ? "approved" : command.action === "withdraw" ? "withdrawn" : "changes_requested";
          round.decidedAt = clock().toISOString(); round.decisionNote = command.note ?? null;
          if (command.action === "approve") { round.approvedAt = round.decidedAt; round.selectedOptionId = command.optionId!; }
        }
      });
    },
    async authorizeRowUpload(actor: PublicUser, projectId: string, id: string, materialItemId: string, roundId: string, optionId: string) {
      return transaction(async tx => {
        const ctx = await context(tx, actor, projectId); const state = ctx.states.find(row => row.id === id); if (!state) notFound();
        if (!ctx.designer || !state.materialRows?.some(row => row.materialItemId === materialItemId && row.rounds.some(round => round.id === roundId && round.options.some(option => option.id === optionId)))) denied();
      });
    },
    async uploadRowImage(actor: PublicUser, projectId: string, id: string, materialItemId: string, roundId: string, optionId: string, raw: MaterialSelectionRowCommand, upload: ValidatedUpload) {
      const command = parse(materialSelectionRowCommandSchema, raw);
      if (!["image/jpeg", "image/png", "image/webp"].includes(upload.mimeType)) throw new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Choose a JPEG, PNG or WebP image.");
      await this.authorizeRowUpload(actor, projectId, id, materialItemId, roundId, optionId);
      const sha256 = createHash("sha256").update(upload.data).digest("hex"), payload = { roundId, optionId, sha256, filename: upload.originalFilename };
      const replay = await transaction(async tx => {
        const ctx = await context(tx, actor, projectId), state = ctx.states.find(row => row.id === id)!;
        const event = state.history.find(event => event.idempotencyKey === command.idempotencyKey);
        if (!event) return null;
        const digest = materialSelectionDigest([actor.id, projectId, id, materialItemId, "upload_image", command, payload]);
        if (event.actorId !== actor.id || event.requestDigest !== digest) conflict("The retry key belongs to a different action.");
        return present(ctx, id);
      });
      if (replay) return replay;
      const saved = await storage.save(upload);
      const media: StoredMaterialSelectionImage = { id: `material-image-${randomUUID()}`, filename: upload.originalFilename, mimeType: upload.mimeType as StoredMaterialSelectionImage["mimeType"], byteSize: upload.sizeBytes, sha256, storageReference: saved.reference };
      let retained = false;
      try {
        const result = await mutateRow(actor, projectId, id, materialItemId, command, "upload_image", payload, (_ctx, _line, row) => { rowDraft(row, roundId, optionId).image = media; });
        retained = result.materialRows?.some(row => row.rounds.some(round => round.options.some(option => option.image?.id === media.id))) ?? false;
        return result;
      } finally { if (!retained) await storage.delete(saved.reference).catch(() => console.warn("[material-selection] orphan-cleanup-failed uncommitted-upload")); }
    },
    async removeRowImage(actor: PublicUser, projectId: string, id: string, materialItemId: string, roundId: string, optionId: string, raw: MaterialSelectionRowCommand) {
      const command = parse(materialSelectionRowCommandSchema, raw);
      return mutateRow(actor, projectId, id, materialItemId, command, "remove_image", { roundId, optionId }, (_ctx, _line, row) => { rowDraft(row, roundId, optionId).image = null; });
    },
    async list(actor: PublicUser, projectId: string) { return transaction(async tx => view(await context(tx, actor, projectId))); },
    async get(actor: PublicUser, projectId: string, id: string) { return transaction(async tx => present(await context(tx, actor, projectId), id)); },
    async availableMainLines(actor: PublicUser, projectId: string): Promise<MaterialSelectionCandidatesView> {
      return transaction(async tx => {
        const ctx = await context(tx, actor, projectId); if (!ctx.designer) denied();
        const canAdd = !ctx.readOnly;
        return { projectId, canAdd, issues: ctx.source.issues, items: canAdd ? (ctx.source.candidates ?? []).filter(line => !ctx.states.some(state => state.id === line.id) && !line.issues.length).map(line => ({ selectionId: line.id, lineItemId: line.lineItemId, mainLineId: line.mainLineId, lineName: line.lineName, roomId: line.roomId, roomName: line.roomName, sourceToken: materialSelectionSourceToken(line) })) : [] };
      });
    },
    async addMainLine(actor: PublicUser, projectId: string, raw: MaterialSelectionAddCommand) {
      const command = parse(materialSelectionAddSchema, raw);
      return mutate(actor, projectId, command.selectionId, command, "add_main_line", command, (ctx, line, state) => {
        if (!ctx.designer) denied();
        if (state.rounds.length || ctx.source.lines.some(row => row.id === line.id)) conflict("This Main Line is already listed.");
        state.rounds.push(freshRound(line, 1, undefined, preparationMode(ctx, line, state)));
      });
    },
    async configureMaterials(actor: PublicUser, projectId: string, id: string, raw: MaterialSelectionConfigureInput) {
      const command = parse(materialSelectionConfigureSchema, raw);
      return mutate(actor, projectId, id, command, "configure_materials", command.options, (ctx, line, state) => {
        if (!ctx.designer) denied();
        if (preparationMode(ctx, line, state) !== "configured" || line.configuredIssues?.length) conflict("Review the current saved materials before configuring these options.");
        let round = current(state);
        if (!round) { round = freshRound(line, 1, undefined, "configured"); state.rounds.push(round); }
        if (round.status !== "draft") conflict("Create a new revision before changing submitted options.");
        const rows = materialSelectionConfiguredRows(line);
        round.options = optionIds.map(id => {
          const choice = command.options.find(option => option.id === id)!;
          const row = rows.find(row => row.id === choice.materialItemId);
          if (!row?.selectable) conflict("A selected material is unavailable. Review this Main Line's saved materials.");
          const snapshot: MaterialSelectionConfiguredSnapshot = materialSelectionConfiguredSnapshot(row);
          const before = round!.options.find(option => option.id === id);
          if (choice.retainImageId && before?.image?.id !== choice.retainImageId) conflict("The image to confirm has changed. Refresh before continuing.");
          const unchanged = round!.optionMode === "configured" && before?.materialItemId === row.id && isDeepStrictEqual(before.configuredMaterial, snapshot) && before.configuredBindingToken === materialSelectionBindingToken(line, row);
          return { id, materialItemId: row.id, material: null, configuredMaterial: snapshot, configuredBindingToken: materialSelectionBindingToken(line, row), note: "", image: before?.image && (unchanged || choice.retainImageId === before.image.id) ? before.image : null };
        });
        round.optionMode = "configured";
        round.sourceToken = materialSelectionConfiguredToken(line, round);
        round.sourceRevisionId = line.sourceRevisionId;
      });
    },
    async initializeImages(actor: PublicUser, projectId: string, id: string, raw: MaterialSelectionCommand) {
      const command = parse(materialSelectionCommandSchema, raw);
      return mutate(actor, projectId, id, command, "initialize_images", command, (ctx, line, state) => {
        if (!ctx.designer) denied();
        const round = current(state);
        if (preparationMode(ctx, line, state) !== "image_only" || round?.optionMode === "configured") conflict("Link this Main Line’s saved materials before uploading images.");
        if (!round) state.rounds.push(freshRound(line, 1));
        else {
          if (round.status !== "draft" || round.optionMode === "image_only" && round.sourceToken === materialSelectionSourceToken(line, round)) conflict("Refresh the current image draft before continuing.");
          round.optionMode = "image_only";
          round.sourceToken = line.imageSourceToken ?? line.sourceToken;
          round.sourceRevisionId = line.sourceRevisionId;
        }
      });
    },
    async saveDraft(actor: PublicUser, projectId: string, id: string, raw: MaterialSelectionDraftInput) {
      const command = parse(materialSelectionDraftSchema, raw);
      return mutate(actor, projectId, id, command, "save_draft", command.options, (ctx, line, state) => {
        if (!ctx.designer) denied();
        if (preparationMode(ctx, line, state) === "configured") conflict("Link the current saved materials before editing these options.");
        let round = current(state);
        if (!round) { round = freshRound(line, 1, undefined, "catalogue"); state.rounds.push(round); }
        if (round.optionMode === "image_only" || round.optionMode === "configured") conflict("This item uses image options. Refresh before continuing.");
        if (round.status !== "draft") conflict("Create a new revision before editing submitted options.");
        const chosen = command.options.flatMap(option => option.materialItemId ? [option.materialItemId] : []);
        if (new Set(chosen).size !== chosen.length) throw new ApiError(400, "MATERIAL_SELECTION_DUPLICATE_OPTION", "Choose two different saved material items.");
        round.options = optionIds.map(id => { const value = command.options.find(option => option.id === id)!; const material = value.materialItemId ? line.materials.find(item => item.id === value.materialItemId) : null;
          if (value.materialItemId && !material) conflict("A selected material is unavailable. Review the current saved materials.");
          const old = round!.options.find(option => option.id === id)!;
          return { ...value, material: material ?? null, image: old.materialItemId === value.materialItemId ? old.image : null }; });
        round.sourceToken = line.sourceToken; round.sourceRevisionId = line.sourceRevisionId;
      });
    },
    async act(actor: PublicUser, projectId: string, id: string, roundId: string, raw: MaterialSelectionActionInput) {
      const command = parse(materialSelectionActionSchema, raw);
      return mutate(actor, projectId, id, command, command.action, { ...command, roundId }, async (ctx, line, state) => {
        const round = current(state); if (!round || round.id !== roundId || !actions(ctx, line, state).includes(command.action)) denied();
        if (command.action === "publish") {
          for (const option of round.options) await verifiedBytes(option.image!);
          round.status = "published"; round.submittedAt = clock().toISOString();
        } else if (command.action === "withdraw") { round.status = "withdrawn"; round.decisionNote = command.note!; round.decidedAt = clock().toISOString(); }
        else if (command.action === "revise") {
          if (state.rounds.length >= 100) throw new ApiError(422, "MATERIAL_SELECTION_REVISION_LIMIT", "This item has reached the supported revision limit.");
          state.rounds.push(freshRound(line, state.rounds.length + 1, preparationMode(ctx, line, state) === "image_only" ? round : undefined, preparationMode(ctx, line, state)));
        } else {
          if (command.action === "approve") for (const option of round.options) await verifiedBytes(option.image!);
          round.status = command.action === "approve" ? "approved" : "changes_requested";
          round.decidedAt = clock().toISOString(); round.decisionNote = command.note ?? null;
          if (command.action === "approve") { round.selectedOptionId = command.optionId!; round.approvedAt = round.decidedAt; }
        }
      });
    },
    async authorizeUpload(actor: PublicUser, projectId: string, id: string, roundId: string, optionId: string) {
      return transaction(async tx => { const ctx = await context(tx, actor, projectId); const state = ctx.states.find(row => row.id === id); if (!state) notFound(); if (!ctx.designer || !state.rounds.some(round => round.id === roundId && round.options.some(option => option.id === optionId))) denied(); });
    },
    async uploadImage(actor: PublicUser, projectId: string, id: string, roundId: string, optionId: string, raw: MaterialSelectionCommand, upload: ValidatedUpload) {
      const command = parse(materialSelectionCommandSchema, raw);
      if (!["image/jpeg", "image/png", "image/webp"].includes(upload.mimeType)) throw new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Choose a JPEG, PNG or WebP image.");
      await this.authorizeUpload(actor, projectId, id, roundId, optionId);
      const sha256 = createHash("sha256").update(upload.data).digest("hex");
      const replay = await transaction(async tx => {
        const ctx = await context(tx, actor, projectId);
        const state = ctx.states.find(row => row.id === id); if (!state) notFound();
        const payload = { roundId, optionId, sha256, filename: upload.originalFilename };
        const requestDigest = materialSelectionDigest([actor.id, projectId, id, "upload_image", command, payload]);
        const event = state.history.find(row => row.idempotencyKey === command.idempotencyKey);
        if (event) { if (event.actorId !== actor.id || event.requestDigest !== requestDigest) conflict("The retry key belongs to a different action."); return present(ctx, id); }
        if (ctx.readOnly || !allLines(ctx).some(line => line.id === id && materialSelectionSourceToken(line, current(state)) === command.sourceToken) || state.version !== command.expectedVersion) conflict();
        requireDraft(ctx, state, roundId, optionId);
        if (!actions(ctx, memberLine(ctx, id), state).includes("upload_image")) conflict("Link or refresh the saved materials before uploading images.");
        return null;
      });
      if (replay) return replay;
      const saved = await storage.save(upload);
      const media: StoredMaterialSelectionImage = { id: `material-image-${randomUUID()}`, filename: upload.originalFilename, mimeType: upload.mimeType as StoredMaterialSelectionImage["mimeType"], byteSize: upload.sizeBytes, sha256, storageReference: saved.reference };
      let retained = false;
      try {
        const result = await mutate(actor, projectId, id, command, "upload_image", { roundId, optionId, sha256, filename: media.filename }, (ctx, line, state) => { if (!actions(ctx, line, state).includes("upload_image")) conflict("Link or refresh the saved materials before uploading images."); const { slot, round } = requireDraft(ctx, state, roundId, optionId); if (round.optionMode !== "image_only" && !slot.materialItemId) throw new ApiError(400, "MATERIAL_SELECTION_OPTION_REQUIRED", "Choose and save this option's material before uploading its image."); slot.image = media; });
        retained = result.rounds.some(round => round.options.some(option => option.image?.id === media.id));
        return result;
      } finally { if (!retained) await storage.delete(saved.reference).catch(() => { console.warn("[material-selection] orphan-cleanup-failed uncommitted-upload"); }); }
    },
    async removeImage(actor: PublicUser, projectId: string, id: string, roundId: string, optionId: string, raw: MaterialSelectionCommand) {
      const command = parse(materialSelectionCommandSchema, raw);
      return mutate(actor, projectId, id, command, "remove_image", { roundId, optionId }, (ctx, _line, state) => { requireDraft(ctx, state, roundId, optionId).slot.image = null; });
    },
    async image(actor: PublicUser, projectId: string, id: string, imageId: string) {
      const image = await transaction(async tx => { const ctx = await context(tx, actor, projectId); const state = ctx.states.find(row => row.id === id); if (!state) notFound();
        const media = materialSelectionAllRounds(state).filter(round => !ctx.client || round.status !== "draft").flatMap(round => round.options).find(option => option.image?.id === imageId)?.image;
        if (!media) notFound(); return media; });
      const bytes = await verifiedBytes(image);
      return { stream: Readable.from(bytes), mimeType: image.mimeType, byteSize: image.byteSize };
    }
  };
  async function verifiedBytes(media: StoredMaterialSelectionImage): Promise<Buffer> {
    let bytes: Buffer;
    try { bytes = await storage.read(media.storageReference); } catch { throw new ApiError(409, "MATERIAL_SELECTION_IMAGE_UNAVAILABLE", "An option image is unavailable. Ask the Designer to publish a new revision."); }
    if (bytes.length !== media.byteSize || createHash("sha256").update(bytes).digest("hex") !== media.sha256) throw new ApiError(409, "MATERIAL_SELECTION_IMAGE_CHANGED", "An option image does not match the submitted evidence.");
    return bytes;
  }
}
export type MaterialSelectionsService = ReturnType<typeof createMaterialSelectionsService>;
