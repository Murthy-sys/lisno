import { model, models, Schema } from "./mongoose.js";

const stateSchema = new Schema({
  _id: { type: String, required: true }, projectId: { type: String, required: true, immutable: true },
  version: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  planId: { type: String, default: null },
  checks: { type: [Schema.Types.Mixed], default: [] },
  acknowledgement: { type: Schema.Types.Mixed, default: null }, readiness: { type: Schema.Types.Mixed, default: null },
  signoff: { type: Schema.Types.Mixed, default: null },
  actualStarted: { type: Schema.Types.Mixed, default: {} },
  actualCompleted: { type: Schema.Types.Mixed, default: {} },
  actualCompletedSources: { type: Schema.Types.Mixed, default: {} },
  updatedAt: { type: String, required: true }
}, { versionKey: false, strict: "throw", minimize: false });
stateSchema.index({ projectId: 1 }, { unique: true });

const planSchema = new Schema({
  _id: { type: String, required: true, immutable: true }, projectId: { type: String, required: true, immutable: true },
  revision: { type: Number, required: true, immutable: true }, plan: { type: Schema.Types.Mixed, required: true, immutable: true }
}, { versionKey: false, strict: "throw" });
planSchema.index({ projectId: 1, revision: 1 }, { unique: true });

const querySchema = new Schema({
  _id: { type: String, required: true, immutable: true }, projectId: { type: String, required: true, immutable: true },
  version: { type: Number, required: true, min: 1 }, title: { type: String, required: true, immutable: true },
  description: { type: String, required: true, immutable: true }, category: { type: String, required: true, immutable: true },
  raisedById: { type: String, required: true, immutable: true }, assignedToId: { type: String, required: true },
  priority: { type: String, required: true, immutable: true }, mandatory: { type: Boolean, required: true, immutable: true },
  status: { type: String, required: true, enum: ["open", "in_progress", "resolved", "closed"] },
  evidenceIds: { type: [String], default: [] }, dependencyIds: { type: [String], default: [], immutable: true },
  sourceId: { type: String, default: null, immutable: true }, resolutionRemarks: { type: String, default: null },
  createdAt: { type: String, required: true, immutable: true }, resolvedAt: { type: String, default: null }
}, { versionKey: false, strict: "throw" });
querySchema.index({ projectId: 1, createdAt: 1, _id: 1 });
export const ProjectManagerWorkflowModel = models.ProjectManagerWorkflow ?? model("ProjectManagerWorkflow", stateSchema);
export const ProjectManagerWorkflowPlanModel = models.ProjectManagerWorkflowPlan ?? model("ProjectManagerWorkflowPlan", planSchema);
export const ProjectManagerWorkflowQueryModel = models.ProjectManagerWorkflowQuery ?? model("ProjectManagerWorkflowQuery", querySchema);
