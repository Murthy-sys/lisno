import { describe, expect, it } from "vitest";
import {
  defaultMaterialSignoffTemplate,
  validateMaterialSignoffAnswers,
  validateMaterialSignoffQuestions,
  type MaterialSignoffQuestion,
} from "../src/domain/material-signoff-template.js";

const designer = {
  D01: true, D02: true, D03: "preferred", D04: false, D06: "na", D07: true,
  D08: true, D09: false, D11: false, D14: true,
};
const procurement = {
  P01: "available", P02: "available", P03: "full", P04: "exact", P05: true,
  P06: "yes", P07: true, P08: "none", P09: 3.5, P10: 10000, P12: "2027-02-28",
  P13: "approved-vendor", P14: false, P19: true,
};
const procurementContext = { options: { vendors: ["approved-vendor"], materials: ["valid-alternative"] }, calculated: { P11: 35000 } };

describe("material signoff questions", () => {
  it("uses D01–D14, P01–P19 and A01–A07, and preserves an unchanged built-in template", () => {
    const template = defaultMaterialSignoffTemplate();
    for (const [prefix, count] of [["D", 14], ["P", 19], ["A", 7]] as const) {
      for (let index = 1; index <= count; index++) {
        expect(template.questions.some(question => question.id === `${prefix}${String(index).padStart(2, "0")}`)).toBe(true);
      }
    }
    expect(validateMaterialSignoffQuestions(template.questions)).toEqual(template.questions);
    template.questions[0]!.label = "Changed";
    expect(defaultMaterialSignoffTemplate().questions[0]?.label).toBe("Is the design finalized for this material?");
  });

  it("requires applicable alternatives and handling notes and accepts only offered brands", () => {
    const template = defaultMaterialSignoffTemplate();
    expect(validateMaterialSignoffAnswers(template, "designer", {
      ...designer, D05: ["discarded"], D12: "Discarded answers from an inactive branch",
    })).toEqual(designer);
    expect(() => validateMaterialSignoffAnswers(template, "designer", { ...designer, D01: false })).toThrow(/D01/);
    expect(() => validateMaterialSignoffAnswers(template, "designer", { ...designer, D04: true })).toThrow(/D05/);
    expect(() => validateMaterialSignoffAnswers(template, "designer", {
      ...designer, D04: true, D05: ["foreign-brand"],
    }, { options: { brands: ["allowed-brand"] } })).toThrow(/D05/);
    const answers = { ...designer, D04: true, D05: ["allowed-brand"], D11: true };
    expect(() => validateMaterialSignoffAnswers(template, "designer", answers, { options: { brands: ["allowed-brand"] } })).toThrow(/D12/);
    expect(validateMaterialSignoffAnswers(template, "designer", { ...answers, D12: "  Keep sealed. " }, {
      options: { brands: ["allowed-brand"] },
    })).toMatchObject({ D05: ["allowed-brand"], D12: "Keep sealed." });
  });

  it("validates availability, delivery, proposed alternatives and server-calculated totals", () => {
    const template = defaultMaterialSignoffTemplate();
    expect(validateMaterialSignoffAnswers(template, "procurement", { ...procurement, P11: 1 }, procurementContext))
      .toMatchObject({ P09: 3.5, P10: 10000, P11: 35000 });
    expect(validateMaterialSignoffAnswers(template, "procurement", { ...procurement, P11: 1 }, { options: procurementContext.options }))
      .not.toHaveProperty("P11");
    for (const [changes, id] of [
      [{ P01: "partial" }, /P03_available_quantity/],
      [{ P03: "partial", P03_available_quantity: 0.5 }, /P03_pending_quantity/],
      [{ P01: "unavailable" }, /P01_unavailable_reason/],
      [{ P01: "unavailable", P01_unavailable_reason: "Out of stock" }, /P17/],
      [{ P06: "pending" }, /P06_delivery_explanation/],
      [{ P14: true, P15: "other" }, /P16/],
      [{ P14: true, P15: "other", P16: "unknown" }, /P16/],
      [{ P04: "none" }, /P16_specification/],
      [{ P10: 10.25 }, /P10/],
      [{ P12: "2027-02-30" }, /P12/],
      [{ P13: "other-project-vendor" }, /P13/],
    ] as const) {
      expect(() => validateMaterialSignoffAnswers(template, "procurement", { ...procurement, ...changes }, procurementContext)).toThrow(id);
    }
    expect(() => validateMaterialSignoffAnswers(template, "procurement", procurement, {
      ...procurementContext, conditions: { sampleRequired: true },
    })).toThrow(/P20_sample_verified/);
  });

  it("requires the applicable Designer decision, attestation and return remarks", () => {
    const template = defaultMaterialSignoffTemplate();
    expect(() => validateMaterialSignoffAnswers(template, "approval", { A05: "approve", A07: true }, {
      conditions: { materialChanged: true, decision: "approve" },
    })).toThrow(/A01/);
    expect(() => validateMaterialSignoffAnswers(template, "approval", { A01: "reject", A05: "approve" }, {
      conditions: { materialChanged: true, decision: "reject" },
    })).toThrow(/A06/);
    expect(validateMaterialSignoffAnswers(template, "approval", {
      A01: "approve", A02: "approve", A03: "approve", A04: "approve", A05: "approve", A07: true,
    }, {
      conditions: { materialChanged: true, brandChanged: true, specificationChanged: true, priceReviewRequired: true, decision: "approve" },
    })).toMatchObject({ A01: "approve", A04: "approve", A07: true });
  });

  it("permits new category questions but rejects dependency cycles and changes to operational answers", () => {
    const { questions } = defaultMaterialSignoffTemplate();
    const extra: MaterialSignoffQuestion = { id: "TEST_finish_check", stage: "designer", label: "Sample finish required?", type: "checkbox",
      required: true, conditions: [{ id: "D09", value: true }] };
    expect(validateMaterialSignoffQuestions([...questions, extra]).at(-1)?.id).toBe(extra.id);
    expect(() => validateMaterialSignoffQuestions([...questions, { ...extra, conditions: [{ id: extra.id, value: true }] }]))
      .toThrow(/loop/);
    expect(() => validateMaterialSignoffQuestions(questions.map(question => question.id === "D01"
      ? { ...question, mustEqual: undefined } : question))).toThrow(/D01/);
  });
});
