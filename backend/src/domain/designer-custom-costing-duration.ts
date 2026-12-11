import {
  WORKFLOW_TIMELINE_PERCENTAGES,
  type WorkflowTimelineBandId,
  type WorkflowTimelineConfiguration
} from "../contracts/workflow-timelines.js";
import type { CustomCostingProjectDuration } from "../contracts/estimate-custom-costing.js";
import { isCustomCostLine } from "./estimate-custom-costing.js";
import { readEstimatePmcPaymentSplit } from "./estimate-pmc-payment-split.js";

export interface DurationLine {
  included?: unknown;
  source?: unknown;
  itemType?: unknown;
  customizationType?: unknown;
  pricingMode?: unknown;
  amountPaise?: unknown;
  amount?: unknown;
  pmcPaymentSplit?: unknown;
  pmcMarginSnapshot?: { vendorAmountPaise?: unknown } | null | undefined;
}

const maxProjectValuePaise = 250_000_000n;
const unavailable: CustomCostingProjectDuration = { status: "unavailable", workdays: null };
const isMoney = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function projectValueBand(valuePaise: bigint): WorkflowTimelineBandId {
  if (valuePaise < 100_000_000n) return "below_10_lakh";
  if (valuePaise < 150_000_000n) return "10_to_15_lakh";
  if (valuePaise < 200_000_000n) return "15_to_20_lakh";
  return "20_to_25_lakh";
}

export function calculateWorkflowCostingDuration(
  estimate: { lineItems?: readonly DurationLine[] | null },
  configuration: WorkflowTimelineConfiguration,
  options: { capCustomPercentage?: boolean; phase?: "design" | "execution" } = {}
): WorkflowCostingDuration {
  let projectValue = 0n;
  let customValue = 0n;
  let hasCustom = false;
  let pendingCustom = false;

  for (const line of estimate.lineItems ?? []) {
    if (line.included !== true) continue;
    const custom = isCustomCostLine({ source: line.source, itemType: line.itemType, customizationType: line.customizationType });
    hasCustom ||= custom;
    const amountPaise = line.amountPaise ?? (typeof line.amount === "number" ? Math.round(line.amount * 100) : null);
    if (amountPaise === null) {
      pendingCustom ||= custom;
      continue;
    }
    if (!isMoney(amountPaise)) return unavailable;

    let lineValue = BigInt(amountPaise);
    if (line.pricingMode === "pmc") {
      const split = readEstimatePmcPaymentSplit(line.pmcPaymentSplit);
      if (split) {
        lineValue = BigInt(split.estimatedValuePaise);
      } else if (isMoney(line.pmcMarginSnapshot?.vendorAmountPaise)) {
        // Incomplete drafts can record the vendor amount before a public split is generated.
        lineValue += BigInt(line.pmcMarginSnapshot.vendorAmountPaise);
      } else {
        return unavailable;
      }
    }
    projectValue += lineValue;
    if (custom) customValue += lineValue;
  }

  if (projectValue <= 0n || projectValue > maxProjectValuePaise) return unavailable;

  let column = 0;
  if (pendingCustom) {
    column = WORKFLOW_TIMELINE_PERCENTAGES.indexOf(5);
  } else if (hasCustom) {
    if (customValue <= 0n) return unavailable;
    // Compare the approved quotient exactly without floating-point rounding at column boundaries.
    column = WORKFLOW_TIMELINE_PERCENTAGES.findIndex(percent => projectValue <= customValue * BigInt(percent));
    if (column < 0) {
      if (!options.capCustomPercentage) return unavailable;
      column = WORKFLOW_TIMELINE_PERCENTAGES.length - 1;
    }
  }

  const band = projectValueBand(projectValue);
  const workdays = configuration.matrices[options.phase ?? "design"].find(row => row.bandId === band)?.workdays[column];
  if (typeof workdays !== "number" || !Number.isSafeInteger(workdays) || workdays <= 0) return unavailable;
  return { status: pendingCustom ? "tentative" : "calculated", workdays, band, column: WORKFLOW_TIMELINE_PERCENTAGES[column]!, projectValuePaise: Number(projectValue), customValuePaise: Number(customValue) };
}

export interface WorkflowCostingDuration extends CustomCostingProjectDuration {
  band?: WorkflowTimelineBandId;
  column?: number;
  projectValuePaise?: number;
  customValuePaise?: number;
}

/** Preserve the established public Design shape and all selection semantics. */
export function calculateDesignerCostingDuration(
  estimate: { lineItems?: readonly DurationLine[] | null },
  configuration: WorkflowTimelineConfiguration,
  options: { capCustomPercentage?: boolean } = {}
): CustomCostingProjectDuration {
  const { status, workdays } = calculateWorkflowCostingDuration(estimate, configuration, options);
  return { status, workdays };
}
