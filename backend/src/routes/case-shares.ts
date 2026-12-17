import { createHmac, timingSafeEqual, createHash, randomBytes, randomUUID } from "node:crypto";
import { Router, type Request, type RequestHandler } from "express";
import type { ClientSession } from "mongoose";
import { z } from "zod";
import sharp from "sharp";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { createAuthRateLimit } from "../middleware/auth-rate-limit.js";
import { ApiError } from "../middleware/errors.js";
import { CaseShare, CaseShareOpen } from "../models/CaseShare.js";
import { CaseStudy } from "../models/CaseStudy.js";
import { LeadModel } from "../models/Lead.js";
import { UserModel } from "../models/User.js";
import { pmTransaction } from "../services/project-manager/common.js";
import type { AuthService, PublicUser } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import type { FileStorage } from "../storage/storage.js";
import { indiaLocalDate } from "../domain/chat-hours.js";
import { studyReadiness } from "../domain/case-studies.js";
import { matches } from "./case-studies.js";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const unavailable = (): never => {
  throw new ApiError(404, "NOT_FOUND", "This presentation is unavailable or has expired.");
};
const id = z.string().min(1).max(160);
const preview = z.object({ ids: z.array(id).min(1).max(3) }).strict();
const issue = z
  .object({
    studies: z
      .array(z.object({ id, version: z.number().int().positive() }).strict())
      .min(1)
      .max(3),
    previewedAt: z.number().int().nonnegative(),
    proof: z.string().regex(/^[0-9a-f]{64}$/),
    reviewed: z.literal(true),
  })
  .strict();
const open = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), requestId: z.string().uuid() }).strict();
function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const input = schema.safeParse(value);
  if (!input.success) throw new ApiError(400, "VALIDATION_ERROR", "Check the presentation request.");
  return input.data;
}
function band(paise: number) {
  const lakh = paise / 10_000_000;
  return lakh < 10
    ? "Under ₹10 lakh"
    : lakh < 15
      ? "₹10–15 lakh"
      : lakh < 20
        ? "₹15–20 lakh"
        : lakh < 30
          ? "₹20–30 lakh"
          : lakh < 50
            ? "₹30–50 lakh"
            : lakh < 100
              ? "₹50 lakh–1 crore"
              : "₹1 crore or more";
}
// Only controlled scope terms can leave the workspace. Never publish PM-authored text verbatim.
const terms = [
  "Kitchen",
  "Living room",
  "Dining room",
  "Bedroom",
  "Bathroom",
  "Wardrobe",
  "Ceiling",
  "Lighting",
  "Flooring",
  "Painting",
  "Furniture",
  "Storage",
  "Balcony",
  "Study",
  "Pooja room",
];
function scope(text: string) {
  return terms.filter((term) => new RegExp("\\b" + term + "s?\\b", "i").test(text)).join(", ") || "Interior work";
}
type Dependencies = {
  authService: AuthService;
  audit: Pick<AuditService, "appendInMongoTransaction">;
  storage: Pick<FileStorage, "read">;
  signingKey: string;
  clock: () => Date;
};
export function createCaseSharesRouter({ authService, audit, storage, clock, signingKey }: Dependencies) {
  function previewProof(actorId: string, leadId: string, studies: { id: string; version: number }[], at: number) {
    const message = JSON.stringify([
      "case-preview-v1",
      actorId,
      leadId,
      studies.map((s) => [s.id, s.version]),
      at,
    ]);
    return createHmac("sha256", signingKey).update(message).digest("hex");
  }
  const router = Router(),
    auth = authenticate(authService);
  const path = "/leads/:leadId/case-shares";
  const limit = createAuthRateLimit({ windowMs: 60_000, maxAttempts: 30, clock: () => clock().getTime() });
  const noStore: RequestHandler = (_req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    });
    next();
  };
  const handle =
    (fn: (r: Request) => Promise<unknown>): RequestHandler =>
    async (r, res, next) => {
      try {
        res.json({ data: await fn(r) });
      } catch (error) {
        next(error);
      }
    };
  async function owned(r: Request) {
    const actor = r.authenticatedUser!,
      leadId = String(r.params.leadId);
    if (actor.role !== "estimator_sales" || !(await LeadModel.exists({ _id: leadId, ownerId: actor.id })))
      unavailable();
    return { actor, leadId };
  }
  async function eligible(
    actor: PublicUser,
    leadId: string,
    selected: { id: string; version?: number }[],
    session?: ClientSession,
  ) {
    const ids = selected.map((x) => x.id);
    if (new Set(ids).size !== ids.length || !ids.length || ids.length > 3) unavailable();
    const allowed = await matches(actor, leadId, session);
    const rows = await CaseStudy.find({ _id: { $in: ids } })
      .session(session ?? null)
      .lean();
    return selected.map((item) => {
      const row = rows.find((x) => x._id === item.id) ?? unavailable();
      if (
        !allowed.items.some((x) => x.id === row._id) ||
        (item.version !== undefined && row.version !== item.version) ||
        row.details.consent !== "yes" ||
        !studyReadiness(row, indiaLocalDate(clock())).ready
      )
        unavailable();
      return row;
    });
  }
  async function photo(ref: string) {
    const bytes = await storage.read(ref);
    const image = await sharp(bytes, { limitInputPixels: 32000000 })
      .rotate()
      .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return "data:image/jpeg;base64," + image.toString("base64");
  }
  async function render(rows: Awaited<ReturnType<typeof eligible>>) {
    const items = [];
    for (const row of rows) {
      const d = row.details;
      items.push({
        scope: scope(d.scope),
        band: band(d.valuePaise!),
        plannedStart: d.plannedStart,
        plannedEnd: d.plannedEnd,
        actualStart: d.actualStart,
        actualEnd: d.actualEnd,
        before: await photo(row.before!),
        after: await photo(row.after!),
      });
    }
    return items;
  }
  router.get(
    path,
    auth,
    requireOperation("GET /leads/:leadId/case-shares"),
    noStore,
    handle(async (r) => {
      const { actor, leadId } = await owned(r);
      const links = await CaseShare.find({
        leadId,
        ownerId: actor.id,
        revokedAt: null,
        expiresAt: { $gt: clock() },
      })
        .sort({ issuedAt: -1 })
        .lean();
      const events = await CaseShareOpen.find({ leadId }).sort({ openedAt: -1 }).limit(50).lean();
      return {
        links: links.map((x) => ({
          id: x._id,
          issuedAt: x.issuedAt,
          expiresAt: x.expiresAt,
          count: x.studies.length,
        })),
        opens: events.map((x) => ({ id: x._id, openedAt: x.openedAt })),
      };
    }),
  );
  router.post(
    path + "/preview",
    auth,
    requireOperation("POST /leads/:leadId/case-shares/preview"),
    noStore,
    handle(async (r) => {
      const { actor, leadId } = await owned(r);
      const rows = await eligible(
        actor,
        leadId,
        parse(preview, r.body).ids.map((id) => ({ id })),
      );
      const studies = rows.map((row) => ({ id: row._id, version: row.version }));
      const previewedAt = +clock();
      return {
        items: await render(rows),
        studies,
        previewedAt,
        proof: previewProof(actor.id, leadId, studies, previewedAt),
      };
    }),
  );
  router.post(
    path,
    auth,
    requireOperation("POST /leads/:leadId/case-shares"),
    noStore,
    handle(async (r) => {
      const { actor, leadId } = await owned(r);
      const { studies, proof, previewedAt } = parse(issue, r.body);
      const age = +clock() - previewedAt;
      if (
        age < 0 ||
        age > 15 * 60_000 ||
        !timingSafeEqual(Buffer.from(proof), Buffer.from(previewProof(actor.id, leadId, studies, previewedAt)))
      )
        unavailable();
      const token = randomBytes(32).toString("base64url"),
        key = randomUUID(),
        issuedAt = clock();
      const expiresAt = new Date(+issuedAt + 7 * 86400000);
      await pmTransaction(async (session) => {
        await eligible(actor, leadId, studies, session);
        await CaseShare.create(
          [{ _id: key, digest: digest(token), leadId, ownerId: actor.id, studies, issuedAt, expiresAt }],
          { session },
        );
        await audit.appendInMongoTransaction(
          {
            actorId: actor.id,
            entityType: "case_share",
            entityId: key,
            action: "case_share_created",
            occurredAt: issuedAt.toISOString(),
            newValues: { leadId, count: studies.length },
          },
          session,
        );
      });
      return { id: key, token, expiresAt };
    }),
  );
  router.post(
    path + "/:shareId/revoke",
    auth,
    requireOperation("POST /leads/:leadId/case-shares/:shareId/revoke"),
    noStore,
    handle(async (r) => {
      const { actor, leadId } = await owned(r);
      const key = String(r.params.shareId),
        at = clock();
      await pmTransaction(async (session) => {
        const row = await CaseShare.findOne({ _id: key, leadId, ownerId: actor.id }).session(session);
        if (!row) return unavailable();
        if (row.revokedAt) return;
        row.revokedAt = at;
        await row.save({ session });
        await audit.appendInMongoTransaction(
          {
            actorId: actor.id,
            entityType: "case_share",
            entityId: key,
            action: "case_share_revoked",
            occurredAt: at.toISOString(),
            newValues: { leadId },
          },
          session,
        );
      });
      return { revoked: true };
    }),
  );
  // Serve the complete presentation in one gated response. There are no reusable public image URLs.
  router.post(
    "/shared-studies/open",
    noStore,
    limit,
    handle(async (r) => {
      const { token, requestId } = parse(open, r.body);
      const filter = { digest: digest(token), revokedAt: null, expiresAt: { $gt: clock() } };
      const share = (await CaseShare.findOne(filter).lean()) ?? unavailable();
      const owner =
        (await UserModel.findOne({
          _id: share.ownerId,
          active: true,
          deletedAt: null,
          role: "estimator_sales",
        }).lean()) ?? unavailable();
      const actor: PublicUser = { id: owner._id, name: owner.name, email: owner.email, role: "estimator_sales" };
      const rows = await eligible(actor, share.leadId, share.studies);
      const items = await render(rows);
      const eventId = digest(share._id + ":" + requestId);
      await pmTransaction(async (session) => {
        const active = await CaseShare.findOneAndUpdate(
          { ...filter, expiresAt: { $gt: clock() } },
          { $inc: { openRevision: 1 } },
          { session },
        );
        if (!active) unavailable();
        await eligible(actor, share.leadId, share.studies, session);
        await CaseShareOpen.updateOne(
          { _id: eventId },
          { $setOnInsert: { shareId: share._id, leadId: share.leadId, openedAt: clock() } },
          { session, upsert: true },
        );
      });
      return { items };
    }),
  );
  return router;
}
