import { model, models, Schema } from "./mongoose.js";
const schema = new Schema({
  _id: {type: String, required: true, immutable: true},
  recipientId: {type: String, required: true, immutable: true},
  projectId: {type: String, required: true, immutable: true},
  messageId: {type: String, required: true, immutable: true},
  type: {type: String, enum: ["chat.mention", "chat.mention.oversight", "chat.assistant.route", "estimate.change.requested", "material.signoff.updated", "pmc.payment.updated", "pmc.award.updated", "vendor.payment.updated"], required: true, immutable: true},
  projectName: {type: String, required: true, immutable: true},
  actor: {type: new Schema({id: {type: String, required: true}, name: {type: String, required: true}}, {_id: false}), required: true, immutable: true},
  excerpt: {type: String, required: true, maxlength: 240, immutable: true},
  createdAt: {type: String, required: true, immutable: true},
  readAt: {type: String, default: null},
  routing: {type: new Schema({priority: {type: String, enum: ["important", "critical"], required: true}, messageVersion: {type: Number, required: true, min: 1}, lastAlertAt: {type: String, required: true}}, {_id: false})},
  estimateChange: {type: new Schema({
    requestId: {type: String, required: true},
    changeKind: {type: String, enum: ["add", "edit"], required: true},
    approverRole: {type: String, enum: ["estimator_sales", "super_admin"], required: true}
  }, {_id: false}), immutable: true},
  estimateChangeRecipientRole: {type: String, enum: ["estimator_sales", "super_admin"], immutable: true},
  materialSignoffRole: {type: String, enum: ["designer", "procurement"], immutable: true},
  pmcAward: {type: new Schema({
    awardId: {type: String, required: true}, proposalRevisionId: {type: String, required: true},
    clientId: {type: String, required: true}, recipientRole: {type: String, enum: ["client", "procurement"], required: true}
  }, {_id: false}), immutable: true},
  vendorPayment: {type: new Schema({ requestId: {type: String, required: true}, vendorId: {type: String, required: true}, recipientRole: {type: String, enum: ["finance_head", "vendor"], required: true} }, {_id: false}), immutable: true},
  pmcPayment: {type: new Schema({
    requestId: {type: String, required: true}, vendorId: {type: String, required: true},
    recipientRole: {type: String, enum: ["client", "vendor", "procurement"], required: true}
  }, {_id: false}), immutable: true},
  email: {type: new Schema({
    status: {type: String, enum: ["pending", "leased", "sent", "failed", "disabled", "suppressed"], required: true},
    attempts: {type: Number, required: true, min: 0}, nextAttemptAt: {type: String, default: null},
    leaseToken: {type: String, default: null}, leaseExpiresAt: {type: String, default: null},
    deliveredAt: {type: String, default: null}, failureCode: {type: String, default: null}
  }, {_id: false}), required: true}
}, {versionKey: false});
schema.index({recipientId: 1, messageId: 1}, {unique: true});
schema.index({recipientId: 1, projectId: 1, createdAt: -1, _id: -1});
schema.index({recipientId: 1, readAt: 1, projectId: 1});
schema.index({"email.status": 1, "email.nextAttemptAt": 1, "email.leaseExpiresAt": 1});
export const ChatNotificationModel = models.ChatNotification ?? model("ChatNotification", schema);
