import type {
  KnowledgeCompletenessFinding,
  KnowledgeCompletenessSummary
} from "../contracts/ai-estimator-knowledge.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
  createKnowledgeContentDigest,
  type KnowledgeSectionApplicability,
  type KnowledgeSectionKey
} from "./ai-estimator-knowledge.js";

export interface KnowledgeCompletenessSectionInput {
  sectionKey: KnowledgeSectionKey;
  applicability: KnowledgeSectionApplicability;
  payload: unknown;
  validationFindings?: readonly Omit<KnowledgeCompletenessFinding, "sectionKey">[];
}

export interface KnowledgeCoreIdentityInput {
  basketId: string | null;
  mainLineId: string | null;
  uomId: string | null;
}

/** Keep this mapping aligned with the first-level Configuration tab registry in shared/. */
export const AI_ESTIMATOR_KNOWLEDGE_WORKSPACE_BACKEND_SECTIONS = {
  overview: ["overview"],
  mode: ["advanced", "pricing"],
  recommendations: ["recommendations"],
  quality: ["quality"]
} as const satisfies Readonly<Record<string, readonly KnowledgeSectionKey[]>>;

export function countConfiguredKnowledgeWorkspaceTabs(
  sections: readonly KnowledgeCompletenessSummary["sections"][number][],
  registry: Readonly<Record<string, readonly KnowledgeSectionKey[]>> = AI_ESTIMATOR_KNOWLEDGE_WORKSPACE_BACKEND_SECTIONS
): { configured: number; total: number; percentage: number } {
  const states = new Map(sections.map(({ sectionKey, state }) => [sectionKey, state]));
  const tabs = Object.values(registry);
  const configured = tabs.filter((backing) => backing.some((sectionKey) => states.get(sectionKey) === "complete")).length;
  const total = tabs.length;
  return { configured, total, percentage: total ? Math.round(configured * 100 / total) : 100 };
}

/*
 * Sections the configuration tool has no editor for. An author cannot fill them
 * in from any screen, so counting them would hold completeness below 100% for
 * every item forever and report warnings nobody can clear. Delete an entry here
 * when its editor ships.
 */
const AI_ESTIMATOR_KNOWLEDGE_UNCONFIGURABLE_SECTION_KEYS: ReadonlySet<KnowledgeSectionKey> =
  new Set<KnowledgeSectionKey>(["scope", "execution"]);

function hasConfiguredContent(sectionKey: KnowledgeSectionKey, payload: unknown): boolean {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return false;
  const record = payload as Record<string, unknown>;
  if (sectionKey === "recommendations") {
    return ["recommendations", "exclusions", "budgetAlterations"]
      .some((key) => Array.isArray(record[key]) && record[key].length > 0);
  }
  return Object.keys(record).some(key => key !== "tierConfigurations" && (sectionKey !== "overview" || key !== "closurePriority"));
}

export function deriveKnowledgeCompleteness(input: {
  identity: KnowledgeCoreIdentityInput;
  sections: readonly KnowledgeCompletenessSectionInput[];
}): KnowledgeCompletenessSummary {
  const byKey = new Map(input.sections.map((section) => [section.sectionKey, section]));
  const sectionResults = AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => {
    const section = byKey.get(sectionKey);
    const findings: KnowledgeCompletenessFinding[] = (section?.validationFindings ?? []).map(
      (finding) => ({ ...finding, sectionKey })
    );
    if (sectionKey === "overview") {
      for (const [field, value] of Object.entries(input.identity)) {
        if (value === null || value.length === 0) {
          findings.push({
            code: `MISSING_${field.replace(/Id$/u, "").toUpperCase()}`,
            sectionKey,
            message: `${field} is required before activation.`,
            blocking: true
          });
        }
      }
    }
    // Design rules are opt-in; old revisions with no questionnaire add no warning or blocker.
    if (sectionKey === "design" && (!section || !hasConfiguredContent(sectionKey, section.payload))) {
      return { sectionKey, state: "not_applicable" as const, findings };
    }
    if (
      section?.applicability === "not_applicable" ||
      AI_ESTIMATOR_KNOWLEDGE_UNCONFIGURABLE_SECTION_KEYS.has(sectionKey)
    ) {
      return { sectionKey, state: "not_applicable" as const, findings };
    }
    /* Content decides, not the stored flag. A section that holds real data is
       configured even if an older write left its applicability behind, so the
       percentage always reflects what the author can actually see saved. */
    if (!section || !hasConfiguredContent(sectionKey, section.payload)) {
      const optional = ["pricing", "recommendations", "quality", "execution"].includes(sectionKey);
      findings.push({
        code: "SECTION_NOT_CONFIGURED",
        sectionKey,
        message: `${sectionKey} is not configured.`,
        blocking: !optional && sectionKey === "overview"
      });
      return { sectionKey, state: "not_configured" as const, findings };
    }
    if (findings.length > 0) {
      return { sectionKey, state: "needs_attention" as const, findings };
    }
    return { sectionKey, state: "complete" as const, findings };
  });
  const findings = sectionResults.flatMap((section) => section.findings);
  return {
    percentage: countConfiguredKnowledgeWorkspaceTabs(sectionResults).percentage,
    sections: sectionResults,
    blockers: findings.filter((finding) => finding.blocking),
    warnings: findings.filter((finding) => !finding.blocking)
  };
}

export function createKnowledgeRevisionDigest(input: {
  category?: "work" | "material";
  material?: import("./ai-estimator-knowledge-material.js").KnowledgeMaterialConfiguration | null;
  materialItems?: readonly import("./ai-estimator-knowledge-material.js").KnowledgeMaterialItem[];
  mainLineId: string;
  revisionNumber: number;
  sections: readonly KnowledgeCompletenessSectionInput[];
}): string {
  const sections = [...input.sections]
    .sort(
      (left, right) =>
        AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.indexOf(left.sectionKey) -
        AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.indexOf(right.sectionKey)
    )
    .map(({ sectionKey, applicability, payload }) => ({
      sectionKey,
      applicability,
      payload
    }));
  return createKnowledgeContentDigest({
    digestVersion: "ai-estimator-knowledge-content-v1",
    mainLineId: input.mainLineId,
    revisionNumber: input.revisionNumber,
    ...(input.category === "material" || input.material != null ? { category: input.category ?? "work", material: input.material ?? null } : {}),
    ...(input.materialItems !== undefined ? { materialItems: input.materialItems } : {}),
    sections
  });
}
