import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { Router, type Request, type RequestHandler } from "express";
import type { ClientSession } from "mongoose";
import sharp from "sharp";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { ApiError } from "../middleware/errors.js";
import { uploadSingleFile } from "../middleware/upload.js";
import type { AuthService, PublicUser } from "../services/auth.service.js";
import { pmTransaction, requirePMProject } from "../services/project-manager/common.js";
import type { FileStorage } from "../storage/storage.js";
import { CaseStudy, CasePreference } from "../models/CaseStudy.js";
import { ProjectModel } from "../models/Project.js";
import { LeadModel } from "../models/Lead.js";
import type { AuditService, AuditWrite } from "../services/audit.service.js";
import { indiaLocalDate } from "../domain/chat-hours.js";
import {
  budgetBounds,
  emptyStudy,
  normalize,
  studyInput,
  tier,
  validationIssue,
  studyReadiness,
  type StudyFields,
} from "../domain/case-studies.js";
function missing(): never {
  throw new ApiError(404, "NOT_FOUND", "Case study unavailable.");
}
function invalid(message = "Check the case study fields."): never {
  throw new ApiError(400, "VALIDATION_ERROR", message);
}
function stale(): never {
  throw new ApiError(409, "CASE_STUDY_CONFLICT", "This record changed. Reload before saving.");
}
function parse<T extends z.ZodTypeAny>(schema: T, v: unknown): z.output<T> {
  const r = schema.safeParse(v);
  return r.success ? r.data : invalid();
}
const sideOf = (r: Request) => parse(z.enum(["before", "after"]), r.params.side);
const handle =
  (fn: (req: Request, actor: PublicUser) => Promise<unknown>): RequestHandler =>
  async (req, res, next) => {
    try {
      res.set("Cache-Control", "private, no-store");
      const data = await fn(req, req.authenticatedUser!);
      if (Buffer.isBuffer(data)) res.set("X-Content-Type-Options", "nosniff").type("image/jpeg").send(data);
      else res.json({ data });
    } catch (e) {
      if (e instanceof Error && "code" in e && e.code === 11000)
        next(new ApiError(409, "CASE_STUDY_CONFLICT", "Reload before saving."));
      else next(e);
    }
  };
interface Row {
  _id: string;
  details: StudyFields;
  version: number;
  before?: string;
  after?: string;
}
function locked(): never {
  throw new ApiError(
    409,
    "CASE_STUDY_LOCKED",
    "The accepted case study is locked. Only withdrawal of sharing consent is allowed.",
  );
}
const view = (s: Row | null) => ({
  id: s?._id ?? "",
  missing: studyReadiness(s, indiaLocalDate(new Date())).missing,
  version: s?.version ?? 0,
  before: !!s?.before,
  after: !!s?.after,
  ...(s?.details ?? emptyStudy),
});
async function owned(actor: PublicUser, id: string, session?: ClientSession) {
  if (actor.role !== "estimator_sales") missing();
  const lead = await LeadModel.findOne({ _id: id, ownerId: actor.id })
    .session(session ?? null)
    .lean();
  if (!lead) missing();
  return lead;
}
interface Candidate {
  _id: string;
  area: number;
  tier: string;
  actualStart: string;
  actualEnd: string;
  rank: number;
}
interface Preference {
  tier?: string | null;
  city?: string | null;
  locality?: string | null;
  nearby?: string[];
}
type OwnedLead = Awaited<ReturnType<typeof owned>>;
function matchInputs(lead: OwnedLead, preference?: Preference | null) {
  const builder = normalize(lead.builder);
  const city = normalize(lead.cityName || preference?.city);
  const conflict = !!(lead.cityName && preference?.city && city !== normalize(preference.city));
  const locality = normalize(preference?.locality || lead.location);
  const { min, max } = budgetBounds(lead);
  const locationKnown = !conflict && !!(builder || (locality && city));
  const budgetKnown = min >= 0 && max > 0 && min <= max && (min > 0 || Number.isFinite(max));
  return { builder, city, locality, min, max, locationKnown, budgetKnown };
}
function criteria(lead: OwnedLead, preference?: Preference | null) {
  const { builder, city, locality, min, max, locationKnown, budgetKnown } = matchInputs(lead, preference);
  if (!locationKnown || !budgetKnown || !preference?.tier || !normalize(lead.propertyType))
    return [{ $match: { _id: { $exists: false } } }];
  const nearby = (preference.nearby ?? []).map(normalize).filter(Boolean);
  const sameCity = city ? { $eq: ["$cityKey", { $literal: city }] } : false;
  const exact = {
    $or: [
      builder ? { $and: [
        { $eq: ["$builderKey", { $literal: builder }] },
        { $or: [!city, { $eq: [{ $ifNull: ["$cityKey", ""] }, ""] }, sameCity] },
      ] } : false,
      locality ? { $and: [sameCity, { $eq: ["$localityKey", { $literal: locality }] }] } : false,
    ],
  };
  return [
    {
      $match: {
        propertyKey: normalize(lead.propertyType),
        "details.valuePaise": { $gte: min, ...(Number.isFinite(max) ? { $lte: max } : {}) },
        "details.tier": preference.tier,
        projectId: { $ne: lead.projectId ?? "" },
      },
    },
    {
      $project: {
        area: "$details.area",
        tier: "$details.tier",
        actualStart: "$details.actualStart",
        actualEnd: "$details.actualEnd",
        rank: {
          $cond: [
            exact,
            2,
            { $cond: [{ $and: [!!locality, sameCity, { $in: ["$localityKey", { $literal: nearby }] }] }, 1, 0] },
          ],
        },
      },
    },
    { $match: { rank: { $gt: 0 } } },
    { $sort: { rank: -1 as const, actualEnd: -1 as const, _id: 1 as const } },
    { $limit: 3 },
  ];
}
async function candidates(leads: OwnedLead[], prefs: Map<string, Preference>, session?: ClientSession) {
  const facets = Object.fromEntries(
    leads.map((lead, i) => ["r" + i, criteria(lead, prefs.get(String(lead._id)))]),
  );
  const today = indiaLocalDate(new Date());
  const pipeline = CaseStudy.aggregate<Record<string, Candidate[]>>([
    {
      $match: {
        propertyKey: { $in: leads.map((l) => normalize(l.propertyType)) },
        "details.ready": true,
        "details.consent": "yes",
        version: { $gte: 1 },
        "details.area": { $gt: 0, $lte: 50000 },
        "details.scope": { $regex: /\S/ },
        "details.quote": { $regex: /\S/ },
        "details.plannedStart": { $type: "string", $ne: "" },
        "details.actualStart": { $type: "string", $ne: "" },
        "details.actualEnd": { $lte: today },
        $expr: { $and: [
          { $lte: ["$details.actualStart", "$details.actualEnd"] },
          { $lte: ["$details.plannedStart", "$details.plannedEnd"] },
        ] },
        before: { $type: "string", $regex: /\S/ },
        after: { $type: "string", $regex: /\S/ },
      },
    },
    {
      $lookup: { from: ProjectModel.collection.name, localField: "projectId", foreignField: "_id", as: "project" },
    },
    { $match: { "project.status": "completed" } },
    { $facet: facets },
  ]);
  if (session) pipeline.session(session);
  const [result] = await pipeline;
  return leads.map((_, i) => result?.["r" + i] ?? []);
}
export async function caseSuggestions(actor: PublicUser, leadIds: string[]) {
  const result = new Map<string, string[]>();
  if (actor.role !== "estimator_sales" || !leadIds.length || CaseStudy.db.readyState !== 1) return result;
  const leads = await LeadModel.find({ _id: { $in: leadIds }, ownerId: actor.id }).lean();
  if (!leads.length) return result;
  const prefs = await CasePreference.find({ _id: { $in: leads.map((l) => l._id) } }).lean();
  const groups = await candidates(leads, new Map(prefs.map((p) => [String(p._id), p])));
  leads.forEach((lead, i) =>
    result.set(
      String(lead._id),
      groups[i]!.slice(0, 2).map((item) => [lead.propertyType, item.tier, item.area + " sq ft"].join(" · ")),
    ),
  );
  return result;
}
export async function matches(actor: PublicUser, id: string, session?: ClientSession) {
  const lead = await owned(actor, id, session);
  const preference = await CasePreference.findById(id)
    .session(session ?? null)
    .lean();
  const { locationKnown, budgetKnown } = matchInputs(lead, preference);
  const [items] = await candidates([lead], new Map(preference ? [[id, preference]] : []), session);
  return {
    tier: preference?.tier ?? "",
    city: lead.cityName || preference?.city || "",
    locality: preference?.locality ?? lead.location ?? "",
    nearby: preference?.nearby ?? [],
    version: preference?.version ?? 0,
    locationKnown,
    budgetKnown,
    items: (items ?? []).map(({ _id, rank, ...m }) => ({
      ...m,
      id: _id,
      propertyType: String(lead.propertyType),
      similar: rank === 2,
      proximity: rank === 2 ? "exact" : "nearby",
    })),
  };
}
const filter = z
  .object({
    q: z.string().trim().max(100).optional(),
    propertyType: z.string().trim().max(50).optional(),
    location: z.string().trim().max(120).optional(),
    tier: tier.optional(),
    state: z.enum(["ready", "draft"]).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  })
  .strict();
const contains = (v: string) => new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
export function createCaseStudiesRouter({
  authService,
  audit: events,
  storage,
  maxUploadBytes,
}: {
  authService: AuthService;
  audit: Pick<AuditService, "appendInMongoTransaction">;
  storage: Pick<FileStorage, "save" | "delete" | "read">;
  maxUploadBytes: number;
}) {
  const audit = (
    session: ClientSession,
    actor: PublicUser,
    id: string,
    version: number,
    action: AuditWrite["action"],
  ) =>
    events.appendInMongoTransaction(
      {
        actorId: actor.id,
        occurredAt: new Date().toISOString(),
        entityType: action === "case_study_preference" ? "lead" : "sales_case_study",
        entityId: id,
        action,
        oldValues: { version },
        newValues: { version: version + 1 },
      },
      session,
    );
  const router = Router(),
    auth = authenticate(authService);
  const path = "/projects/:projectId/case-study";
  router.get(
    path,
    auth,
    requireOperation("GET /projects/:projectId/case-study"),
    handle(async (r, a) => {
      const projectId = String(r.params.projectId);
      const project = await requirePMProject(a, projectId);
      return { ...view(await CaseStudy.findOne({ projectId }).lean()), locked: project.caseStudyVersion != null };
    }),
  );
  router.put(
    path,
    auth,
    requireOperation("PUT /projects/:projectId/case-study"),
    handle(async (r, a) =>
      pmTransaction(async (session) => {
        const projectId = String(r.params.projectId);
        const project = await requirePMProject(a, projectId, session, true);
        const { version, ...details } = parse(studyInput, r.body);
        const old = await CaseStudy.findOne({ projectId }).session(session).lean();
        if ((old?.version ?? 0) !== version) stale();
        if (project.caseStudyVersion != null) {
          if (
            !old ||
            old.version !== project.caseStudyVersion ||
            old.details.consent !== "yes" ||
            !isDeepStrictEqual(details, { ...old.details, consent: "no" })
          )
            locked();
          const row = await CaseStudy.findOneAndUpdate(
            { projectId, version, "details.consent": "yes" },
            {
              $set: {
                acceptedSnapshot: { version, details: old.details, before: old.before, after: old.after },
                "details.consent": "no",
              },
              $inc: { version: 1 },
            },
            { session, returnDocument: "after" },
          ).lean();
          if (!row) stale();
          await audit(session, a, projectId, version, "case_study_saved");
          return { ...view(row), locked: true };
        }
        const issue = validationIssue(details, !!(old?.before && old.after), indiaLocalDate(new Date()));
        if (issue) invalid(issue);
        const row = await CaseStudy.findOneAndUpdate(
          { projectId, version },
          {
            $set: {
              details,
              propertyKey: normalize(details.propertyType),
              builderKey: normalize(details.builder),
              cityKey: normalize(details.city),
              localityKey: normalize(details.locality),
            },
            $inc: { version: 1 },
            $setOnInsert: { _id: randomUUID(), projectId },
          },
          { session, upsert: !old, returnDocument: "after" },
        ).lean();
        if (!row) stale();
        await audit(session, a, projectId, version, "case_study_saved");
        return view(row);
      }),
    ),
  );
  const canUpload: RequestHandler = async (req, _res, next) => {
    try {
      const project = await requirePMProject(req.authenticatedUser!, String(req.params.projectId));
      if (project.caseStudyVersion != null) locked();
      next();
    } catch (e) {
      next(e);
    }
  };
  const cleanup = async (ref: string) => {
    try {
      await storage.delete(ref);
    } catch {
      console.warn("case_study_photo_cleanup_failed");
    }
  };
  router.put(
    path + "/:side",
    auth,
    requireOperation("PUT /projects/:projectId/case-study/:side"),
    canUpload,
    uploadSingleFile(Math.min(maxUploadBytes, 8 * 1024 * 1024), {
      fieldName: "file",
      maxFields: 0,
      allowedDetectedMimeTypes: new Set(["image/jpeg", "image/png"]),
      allowedTypeMessage: "Choose a JPEG or PNG image.",
    }),
    handle(async (r, a) => {
      const projectId = String(r.params.projectId),
        side = sideOf(r),
        version = parse(z.coerce.number().int().positive(), r.query.version);
      const image = r.validatedUpload ?? invalid("Select an image.");
      const data = await sharp(image.data, { limitInputPixels: 32000000, failOn: "warning" })
        .rotate()
        .resize(1800, 1800, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer()
        .catch(() => invalid("Choose a valid JPEG or PNG up to 32 megapixels."));
      const stored = await storage.save({ data, extension: ".jpg" });
      let result;
      try {
        result = await pmTransaction(async (session) => {
          const project = await requirePMProject(a, projectId, session, true);
          if (project.caseStudyVersion != null) locked();
          const old = await CaseStudy.findOneAndUpdate(
            { projectId, version },
            { $set: { [side]: stored.reference, "details.ready": false }, $inc: { version: 1 } },
            { session, returnDocument: "before" },
          ).lean();
          if (!old) stale();
          await audit(
            session,
            a,
            projectId,
            version,
            side === "before" ? "case_study_photo_before" : "case_study_photo_after",
          );
          return {
            prior: old[side],
            row: view({
              ...old,
              [side]: stored.reference,
              version: version + 1,
              details: { ...old.details, ready: false },
            }),
          };
        });
      } catch (e) {
        if (!(await CaseStudy.exists({ projectId, [side]: stored.reference }))) await cleanup(stored.reference);
        throw e;
      }
      if (result.prior && result.prior !== stored.reference) await cleanup(result.prior);
      return result.row;
    }),
  );
  router.get(
    "/case-studies",
    auth,
    requireOperation("GET /case-studies"),
    handle(async (r, a) => {
      if (a.role !== "super_admin") missing();
      const f = parse(filter, r.query);
      const rows = await CaseStudy.aggregate<Row & { name: string }>([
        {
          $match: {
            ...(f.state ? { "details.ready": f.state === "ready" } : {}),
            ...(f.tier ? { "details.tier": f.tier } : {}),
            ...(f.propertyType ? { propertyKey: normalize(f.propertyType) } : {}),
            ...(f.location ? { "details.locality": contains(f.location) } : {}),
          },
        },
        {
          $lookup: {
            from: ProjectModel.collection.name,
            localField: "projectId",
            foreignField: "_id",
            as: "project",
          },
        },
        { $unwind: "$project" },
        ...(f.q ? [{ $match: { "project.name": contains(f.q) } }] : []),
        { $sort: { updatedAt: -1, _id: 1 } },
        { $skip: (f.page - 1) * 12 },
        { $limit: 13 },
        { $project: { name: "$project.name", details: 1, version: 1, before: 1, after: 1 } },
      ]);
      return { more: rows.length > 12, items: rows.slice(0, 12).map((row) => ({ ...view(row), name: row.name })) };
    }),
  );
  router.get(
    "/leads/:leadId/case-studies",
    auth,
    requireOperation("GET /leads/:leadId/case-studies"),
    handle((r, a) => matches(a, String(r.params.leadId))),
  );
  router.put(
    "/leads/:leadId/case-studies",
    auth,
    requireOperation("PUT /leads/:leadId/case-studies"),
    handle(async (r, a) => {
      const id = String(r.params.leadId),
        body = parse(
          z
            .object({
              tier,
              city: z.string().trim().max(120).optional(),
              locality: z.string().trim().max(120).optional(),
              nearby: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
              version: z.number().int().nonnegative(),
            })
            .strict(),
          r.body,
        );
      await pmTransaction(async (session) => {
        const current = await owned(a, id, session);
        if (body.city && current.cityName && normalize(current.cityName) !== normalize(body.city))
          invalid("Use the city recorded on the lead.");
        if (body.nearby?.length && (!body.city || !body.locality))
          invalid("Enter the city and lead locality to verify nearby localities.");
        const changed = await CasePreference.updateOne(
          { _id: id, version: body.version },
          {
            $set: {
              tier: body.tier,
              ...(body.city !== undefined
                ? { city: body.city, locality: body.locality ?? "", nearby: body.nearby ?? [] }
                : {}),
            },
            $inc: { version: 1 },
          },
          { upsert: body.version === 0, session },
        );
        if (!changed.modifiedCount && !changed.upsertedCount) stale();
        await audit(session, a, id, body.version, "case_study_preference");
      });
      return matches(a, id);
    }),
  );
  router.get(
    "/case-studies/:id/photos/:side",
    auth,
    requireOperation("GET /case-studies/:id/photos/:side"),
    handle(async (r, a) => {
      const row = await CaseStudy.findById(String(r.params.id)).lean();
      if (!row) missing();
      if (a.role === "site_manager") await requirePMProject(a, row.projectId);
      else if (a.role === "estimator_sales") {
        if (!(await matches(a, String(r.query.leadId))).items.some((x) => x.id === row._id)) missing();
      } else if (a.role !== "super_admin") missing();
      const ref = row[sideOf(r)];
      if (!ref) missing();
      return storage.read(ref);
    }),
  );
  return router;
}
