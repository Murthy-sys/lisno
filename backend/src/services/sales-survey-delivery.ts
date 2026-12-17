import { randomUUID } from "node:crypto";
import { hasPermission } from "../domain/authorization.js";
import { isReservedDevelopmentDemoIdentity } from "../domain/demo-identities.js";
import { ApiError } from "../middleware/errors.js";
import { SalesSurveyInvitationModel as Invitations } from "../models/SalesSurveyInvitation.js";
import { UserModel } from "../models/User.js";
import type { ChatMentionMailer } from "./chat-mention-mailer.js";
import { readSalesFeedback } from "./sales-feedback.service.js";
import type { Clock } from "./workflow.js";

interface Options {
  mailer: ChatMentionMailer;
  clock: Clock;
  allowDemoAccountExternalEmail?: boolean;
}

// Claim committed invitations only. A crashed worker releases its claim after the
// same 15-minute lease used by the project notification dispatcher.
export async function deliverNextSurvey({ mailer, clock, allowDemoAccountExternalEmail }: Options) {
  const now = clock();
  const token = randomUUID();
  const item = await Invitations.findOneAndUpdate(
    { status: { $in: ["pending", "leased"] }, availableAt: { $lte: now } },
    { $set: { status: "leased", availableAt: new Date(+now + 900_000), token }, $inc: { attempts: 1 } },
    { sort: { availableAt: 1, _id: 1 }, returnDocument: "after" }
  ).lean();
  if (!item) return false;
  const claim = { _id: item._id, token, status: "leased" };
  const finish = async (status: "pending" | "failed" | "suppressed" | "sent" | "disabled", failureCode?: string) => {
    const at = clock();
    await Invitations.updateOne(claim, { $set: {
      status, failureCode: failureCode ?? null, token: null, sentAt: status === "sent" ? at : null,
      availableAt: status === "pending" ? new Date(+at + 30_000 * 2 ** (item.attempts - 1)) : null
    } }, { runValidators: true });
    return true;
  };
  if (mailer.deliveryKind === "disabled") return finish("disabled", "EMAIL_DISABLED");
  if (item.attempts > 4) return finish("failed", "ATTEMPTS_EXHAUSTED");
  const user = await UserModel.findOne({ _id: item.clientId, role: "client", active: true, deletedAt: null })
    .select("name email emailNormalized accountKind").lean();
  if (!user?.email || !user.emailNormalized || !hasPermission("client", "sales.feedback.respond"))
    return finish("suppressed", "CLIENT_UNAVAILABLE");
  if (mailer.deliveryKind === "external" && !allowDemoAccountExternalEmail &&
      isReservedDevelopmentDemoIdentity({ id: item.clientId, emailNormalized: user.emailNormalized, accountKind: user.accountKind }))
    return finish("suppressed", "DEMO_EXTERNAL_DELIVERY_BLOCKED");

  const actor = { id: item.clientId, role: "client" as const, name: user.name, email: user.email };
  const survey = await readSalesFeedback(actor, item.projectId).catch(error => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (survey?.status !== "pending" || survey.signoffId !== item._id)
    return finish("suppressed", "SURVEY_UNAVAILABLE");
  if (!await Invitations.exists({ ...claim, availableAt: { $gt: clock() } })) return true;
  try {
    await mailer.sendMention({
      notificationId: "sales-survey-" + item._id, kind: "sales.feedback.requested",
      recipient: { name: user.name, email: user.email }, projectId: item.projectId,
      messageId: item._id, actorName: "Lisno", projectName: "", excerpt: ""
    });
  } catch {
    return finish(item.attempts < 4 ? "pending" : "failed", "SURVEY_DELIVERY_FAILED");
  }
  return finish("sent");
}
