import { SALES_DESIGN_HANDOFF_SECTIONS } from "../../src/contracts/sales-design-handoff-fields.js";
import type { HandoffAnswers, SalesDesignHandoff } from "../../src/domain/sales-design-handoff.js";

export const handoffAnswers: HandoffAnswers = Object.fromEntries(SALES_DESIGN_HANDOFF_SECTIONS.flatMap(section =>
  section.fields.flatMap(field => field.kind === "messaging" ? [] : [[field.key, field.kind === "boolean" ? true : field.kind === "multi" ? [field.options![0]!] : field.options![0]!]])));

export function acknowledgedHandoffFixture(salesId: string, designerId: string, at: string): SalesDesignHandoff {
  return { version: 2, answers: handoffAnswers,
    salesAcknowledgement: { actorId: salesId, at, version: 1 },
    designerAcknowledgement: { actorId: designerId, at, version: 1 } };
}
