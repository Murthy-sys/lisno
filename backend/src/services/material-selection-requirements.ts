import { materialSelectionSourceToken, materialSelectionContributingApprovals, materialSelectionRowsIdentity, materialSelectionRowsGeneration } from "../domain/material-selections.js";
import type { AppRepository } from "../repositories/types.js";
import type { DesignRequirementEntry, DesignRequirementsSource, DesignRequirementsState } from "../domain/design-requirements.js";
import { designRequirementsDigest } from "../domain/design-requirements.js";

/** The material aggregate is authoritative even when a mutable estimate projection omitted an approved line. */
export async function withMaterialSelectionRequirements(repository: AppRepository, source: DesignRequirementsSource,
  state: DesignRequirementsState, entries: DesignRequirementEntry[], lock = false): Promise<{ entries: DesignRequirementEntry[]; issues: string[] }> {
  const project = await repository.findProjectById(source.projectId);
  if (project?.status === "completed") return { entries, issues: [] };
  const materialSource = await repository.findMaterialSelectionSource(source.projectId, lock);
  if (!materialSource) return { entries, issues: [] };
  const selections = await repository.listMaterialSelections(source.projectId);
  const result = entries.map(entry => ({ ...entry }));
  for (const line of [...materialSource.lines, ...(materialSource.candidates ?? []).filter(line => selections.some(row => row.id === line.id))]) {
    if (line.requiresPhysicalApproval === false) continue;
    const selection = selections.find(row => row.id === line.id);
    const round = selection?.rounds.at(-1);
    const index = result.findIndex(entry => entry.lineItemId === line.lineItemId && entry.mainLineId === line.mainLineId && entry.ruleKey === "physicalSampleApproval");
    const id = index >= 0 ? result[index]!.id : `design-requirement-${designRequirementsDigest([line.estimateId, line.lineItemId, line.mainLineId, "physicalSampleApproval"]).slice(0, 40)}`;
    const generation = selection?.materialRowsGeneration ? materialSelectionRowsGeneration(line, selection) : null;
    const rowRounds = selection?.materialRows?.filter(row => row.generation === generation).map(row => row.rounds.at(-1)!) ?? [];
    const requirementDigest = selection?.materialRowsGeneration ? designRequirementsDigest([materialSelectionRowsIdentity(line), generation, rowRounds.map(round => round.id).sort()]) : designRequirementsDigest([materialSelectionSourceToken(line, round), round?.id ?? null]);
    const legacyUninitializedDigest = !round && !selection?.materialRowsGeneration ? designRequirementsDigest([line.sourceToken, null]) : null;
    const event = [...state.history].reverse().find(event => event.entryId === id && (event.sourceDigest === requirementDigest || event.sourceDigest === legacyUninitializedDigest));
    const approvals = selection?.materialRowsGeneration ? materialSelectionContributingApprovals(line, selection) : [];
    const approved = selection?.materialRowsGeneration ? approvals.length > 0 : round?.status === "approved";
    const completedRound = selection?.materialRowsGeneration ? approvals.sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "")).at(-1) : round;
    const deferred = event?.action === "defer";
    const entry: DesignRequirementEntry = { ...(index >= 0 ? result[index]! : { id, lineItemId: line.lineItemId, mainLineId: line.mainLineId, lineName: line.lineName, ruleKey: "physicalSampleApproval", label: "Physical sample approval", category: "selection", details: "", checklist: [], checkedPointIds: [], dueAt: null, availableActions: [] }),
      materialSelectionId: line.id, sourceDigest: requirementDigest, status: approved ? "approved" : deferred ? "deferred" : "pending", note: approved ? completedRound?.decisionNote ?? "" : deferred ? event!.note : "",
      completedAt: approved ? completedRound?.approvedAt ?? null : null, completedById: approved ? selection!.history.find(event => event.roundId === completedRound?.id && ["approve", "row_approve"].includes(event.action))?.actorId ?? null : null, deferredReason: deferred ? event!.note : null };
    if (index >= 0) result[index] = entry; else result.push(entry);
  }
  return { entries: result, issues: materialSource.issues };
}
