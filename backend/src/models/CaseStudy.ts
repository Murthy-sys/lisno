import { Schema, model } from "./mongoose.js";
import type { StudyFields } from "../domain/case-studies.js";
interface Study {
  _id: string;
  projectId: string;
  version: number;
  details: StudyFields;
  acceptedSnapshot?: { version: number; details: StudyFields; before?: string; after?: string };
  before?: string;
  after?: string;
  propertyKey: string;
  builderKey: string;
  cityKey?: string;
  localityKey: string;
}
const schema = new Schema<Study>(
  {
    _id: String,
    projectId: { type: String, unique: true, required: true },
    version: Number,
    details: Schema.Types.Mixed,
    acceptedSnapshot: Schema.Types.Mixed,
    before: String,
    after: String,
    propertyKey: String,
    builderKey: String,
    cityKey: String,
    localityKey: String,
  },
  { timestamps: true, versionKey: false },
);
schema.index({ propertyKey: 1, "details.ready": 1, "details.consent": 1, "details.valuePaise": 1 });
export const CaseStudy = model<Study>("SalesCaseStudy", schema);
export const CasePreference = model(
  "CasePreference",
  new Schema(
    { _id: String, tier: String, version: Number, city: String, locality: String, nearby: [String] },
    { timestamps: true, versionKey: false },
  ),
);
