import type { ProposalPaymentStage } from "../../../shared/estimation/estimateProposal.js";

export function proposalPayments(totalPaise: number, stages: readonly ProposalPaymentStage[]): Array<ProposalPaymentStage & { amountPaise: number }> {
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0 || stages.length !== 5 ||
    stages.some(stage => !Number.isSafeInteger(stage.basisPoints) || stage.basisPoints <= 0 || stage.basisPoints > 10_000) ||
    stages.reduce((sum, stage) => sum + stage.basisPoints, 0) !== 10_000) throw new TypeError("Invalid proposal payment basis.");
  let remaining = totalPaise;
  return stages.map((stage, index) => {
    // Whole paise only. The final stage receives the sub-paise allocation remainder.
    const amountPaise = index === stages.length - 1 ? remaining : Number(BigInt(totalPaise) * BigInt(stage.basisPoints) / 10_000n);
    remaining -= amountPaise;
    return { ...stage, amountPaise };
  });
}
