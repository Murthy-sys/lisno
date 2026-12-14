import { normalizeUserKnownLanguages, normalizeUserPreferredLanguage, userKnownLanguagesSchema, userPreferredLanguageSchema } from "../domain/user-languages.js";
import { normalizeUserLocation, userLocationSchema } from "../domain/user-location.js";
import { model, models, Schema } from "./mongoose.js";
import { ROLE_CODES } from "../domain/roles.js";
import { ACCOUNT_KINDS } from "../domain/demo-identities.js";
import { VENDOR_ID_PATTERN } from "../domain/user-invitations.js";

const profilePhotoSchema = new Schema(
  {
    storageKey: { type: String, required: true },
    version: { type: Number, required: true, min: 1 },
    updatedAt: { type: Date, required: true }
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    emailNormalized: { type: String, required: true, trim: true, lowercase: true },
    archivedEmail: { type: String, default: undefined },
    archivedEmailNormalized: { type: String, default: undefined },
    emailReleasedAt: { type: Date, default: undefined },
    emailReleasedForInvitationId: { type: String, default: undefined },
    mobile: { type: String, default: null },
    languagesKnown: {
      type: [String], default: [], set: normalizeUserKnownLanguages,
      validate: { validator: (value: unknown) => userKnownLanguagesSchema.safeParse(value).success, message: "Known languages are invalid." }
    },
    preferredLanguage: {
      type: String, default: null, set: normalizeUserPreferredLanguage,
      validate: { validator: (value: unknown) => userPreferredLanguageSchema.safeParse(value).success, message: "Preferred language is invalid." }
    },
    location: {
      type: String,
      default: null,
      set: normalizeUserLocation,
      validate: { validator: (value: unknown) => userLocationSchema.safeParse(value).success, message: "Location is invalid." }
    },
    address: { type: String, default: null },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ROLE_CODES,
      required: true
    },
    vendorId: { type: String, ref: "AiEstimatorKnowledgeVendor", default: null, immutable: true, match: VENDOR_ID_PATTERN },
    superAdminSeat: {
      type: Number, enum: [1, 2, 3],
      required: function(this: { role?: string; active?: boolean }) { return this.role === "super_admin" && this.active === true; },
      default: function(this: { role?: string; active?: boolean }) { return this.role === "super_admin" && this.active !== false ? 1 : undefined; }
    },
    active: { type: Boolean, required: true, default: true },
    deletedAt: { type: Date, default: null },
    deletedById: { type: String, ref: "User", default: null },
    accountKind: {
      type: String,
      enum: ACCOUNT_KINDS,
      required: true,
      default: "standard"
    },
    version: { type: Number, required: true, default: 1, min: 1 },
    profileVersionOffset: { type: Number, default: 0, min: 0, max: Number.MAX_SAFE_INTEGER, validate: Number.isSafeInteger },
    sessionVersion: { type: Number, required: true, default: 1, min: 1 },
    managerId: { type: String, ref: "User", default: null },
    authorizedClientIds: [{ type: String, ref: "User" }],
    avatar: { type: String },
    title: { type: String },
    profilePhoto: { type: profilePhotoSchema, default: undefined },
    profilePhotoRevision: { type: Number, min: 0 }
  },
  { timestamps: true, versionKey: false }
);

userSchema.index({ emailNormalized: 1 }, { unique: true });
userSchema.index(
  { superAdminSeat: 1 },
  {
    unique: true,
    partialFilterExpression: { role: "super_admin", active: true, superAdminSeat: { $type: "number" } },
    name: "active_super_admin_seat"
  }
);
userSchema.index({ role: 1, active: 1 });
userSchema.index({ vendorId: 1, active: 1 }, { partialFilterExpression: { vendorId: { $type: "string" } } });
userSchema.index({ managerId: 1, role: 1 });

userSchema.pre("validate", function validateVendorMembership() {
  const vendorId = this.get("vendorId");
  if (this.get("role") === "vendor" ? typeof vendorId !== "string" || vendorId.length === 0 : vendorId != null) {
    this.invalidate("vendorId", "Vendor membership is required only for Vendor users.");
  }
});

export const UserModel = models.User ?? model("User", userSchema);
