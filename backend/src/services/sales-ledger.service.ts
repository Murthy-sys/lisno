import { ClientSignoffPaymentReceiptModel } from "../models/ClientSignoffPaymentReceipt.js";
import { readCurrentSignoffAgreementAcceptance } from "./signoff-agreement.service.js";
import type { SalesLedgerRow } from "../contracts/sales-performance.js";
import {
  winOwner,
  feedbackEligibilityBps,
  projectProcess,
  type SalesHistory,
  type SalesPeriod,
} from "../domain/sales-performance.js";
import { ProjectModel } from "../models/Project.js";
import { ClientDesignSignoffModel } from "../models/ClientDesignSignoff.js";
import { SignoffAgreementAcceptanceModel } from "../models/SignoffAgreement.js";
import { SalesFeedbackModel } from "../models/SalesFeedback.js";
import { readDesignSignoff } from "./design-signoff.service.js";

export async function salesLedger(
  records: SalesHistory[],
  period: SalesPeriod,
  ids: Set<string>,
  team: boolean,
  all: boolean,
): Promise<SalesLedgerRow[]> {
  const wins = new Map<string, SalesHistory>();
  for (const row of records) {
    const win = row.stages.at(-1);
    const id = row.lead.projectId;
    const owner = winOwner(row);
    if (
      !id ||
      win?.toStage !== "won" ||
      win.occurredAt < period.start ||
      win.occurredAt > period.end ||
      (!all && (!owner || !ids.has(owner)))
    )
      continue;
    const prior = wins.get(id);
    if (!prior || prior.stages.at(-1)!.occurredAt > win.occurredAt) wins.set(id, row);
  }
  if (!wins.size) return [];
  const projects = await ProjectModel.find({
    _id: { $in: [...wins.keys()] },
    ...(team ? {} : { assignedEstimatorId: { $in: [...ids] } }),
  })
    .select("name assignedEstimatorId clientId")
    .sort({ _id: 1 })
    .lean<Array<{ _id: string; name: string; assignedEstimatorId: string | null; clientId: string | null }>>();
  const scope = { projectId: { $in: projects.map((p) => p._id) } };
  const [agreements, surveys, signed] = await Promise.all([
    SignoffAgreementAcceptanceModel.find(scope)
      .select("projectId signerId acceptedAt sourceDigest")
      .sort({ acceptedAt: 1 })
      .lean<Array<{ projectId: string; _id: string; signerId: string; sourceDigest: string; acceptedAt: Date }>>(),
    SalesFeedbackModel.find({ ...scope, ...(team ? {} : { ownerId: { $in: [...ids] } }) })
      .select("projectId clientId clarity knowledge submittedAt")
      .lean<
        Array<{
          _id: string;
          projectId: string;
          clientId: string;
          clarity: number;
          knowledge: number;
          submittedAt: Date;
        }>
      >(),
    ClientDesignSignoffModel.distinct("projectId", scope),
  ]);
  const clients = new Map(projects.map((p) => [p._id, p.clientId]));
  const accepted = new Map(
    agreements.filter((a) => clients.get(a.projectId) === a.signerId).map((a) => [a.projectId, a]),
  );
  const feedback = new Map(surveys.filter((s) => clients.get(s.projectId) === s.clientId).map((s) => [s.projectId, s]));
  const approvals = new Set(signed);
  const rows: SalesLedgerRow[] = [];
  for (let i = 0; i < projects.length; i += 5) {
    rows.push(
      ...(await Promise.all(
        projects.slice(i, i + 5).map(async (p): Promise<SalesLedgerRow> => {
          const id = p._id,
            row = wins.get(id)!,
            win = row.stages.at(-1)!;
          const owners = [row.assignedTo, row.lead.ownerId, winOwner(row), ...(row.assignments ?? []).map(a => a.ownerId), p.assignedEstimatorId];
          const agreement = accepted.get(id),
            survey = feedback.get(id);
          const average = survey ? (survey.clarity + survey.knowledge) / 2 : null;
          const view = approvals.has(id) || agreement?.sourceDigest ? await readDesignSignoff(id) : null;
          const current = agreement?.sourceDigest && agreement.sourceDigest === view?.source?.sourceDigest &&
            await readCurrentSignoffAgreementAcceptance(id, agreement.signerId, agreement.sourceDigest, undefined, agreement._id);
          const receipt = current ? await ClientSignoffPaymentReceiptModel.findOne({
            projectId: id, signerId: agreement.signerId, sourceDigest: agreement.sourceDigest,
            agreementAcceptanceId: agreement._id, status: "verified", purpose: "booking_advance",
            decidedAt: { $gte: agreement.acceptedAt }, decidedById: { $type: "string", $ne: "" }
          }).select("_id decidedAt").sort({ decidedAt: 1, _id: 1 }).lean<{ _id: string; decidedAt: Date }>() : null;
          const unknown = current && !receipt && await ClientSignoffPaymentReceiptModel.exists({
            projectId: id, signerId: agreement.signerId, status: "verified",
            $or: [{ purpose: null }, { purpose: "booking_advance" }]
          });
          const approval = view?.clientSignoff;
          const design =
            approval && approval.signerId === p.clientId && approval.sourceDigest === view?.source?.sourceDigest
              ? { id: approval.id, at: approval.signedAt }
              : null;
          return {
            projectId: id,
            name: p.name,
            leadId: row.lead._id,
            wonAt: win.occurredAt.toISOString(),
            ownership:
              new Set(owners.filter(Boolean)).size > 1
                ? "reassigned"
                : owners.every(Boolean)
                  ? "consistent"
                  : "unknown",
            agreement: agreement ? { id: agreement._id, at: agreement.acceptedAt.toISOString() } : null,
            bookingAdvance: receipt ? "verified" : current && !unknown ? "unmet" : "unavailable",
            bookingReceipt: receipt ? { id: receipt._id, at: receipt.decidedAt.toISOString() } : null,
            design,
            designStatus: design ? "verified" : view?.state === "source_issue" || !p.clientId ? "unavailable" : "unmet",
            feedback:
              survey && average !== null
                ? {
                    id: survey._id,
                    at: survey.submittedAt.toISOString(),
                    average,
                    eligibilityBps: feedbackEligibilityBps(average),
                  }
                : null,
            process: projectProcess(row, period.end),
          };
        }),
      )),
    );
  }
  return rows;
}
