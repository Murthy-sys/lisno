import jwt from "jsonwebtoken";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import request from "supertest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import { hasPermission } from "../src/domain/authorization.js";
import { ROLE_CODES, type Role } from "../src/domain/roles.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import type { AppRepository } from "../src/repositories/types.js";
import { leadFloorPlanContentDisposition } from "../src/routes/lead-floor-plan.js";
import { demoSeedData } from "../src/seed/data.js";
import { sanitizeLeadFloorPlanFileName } from "../src/services/lead-floor-plan.service.js";
import { createLocalStorage } from "../src/storage/local-storage.js";
import type { FileStorage } from "../src/storage/storage.js";

const JWT_SECRET = "lead-floor-plan-test-secret-with-enough-entropy";
const MAX_UPLOAD_BYTES = 256 * 1024;
const USERS = {
  salesA: { id: "plan-sales-a", role: "estimator_sales" },
  salesB: { id: "plan-sales-b", role: "estimator_sales" },
  admin: { id: "plan-admin", role: "admin" },
  superAdmin: { id: "plan-super-admin", role: "super_admin" },
  designer: { id: "plan-designer", role: "designer" },
  client: { id: "plan-client", role: "client" }
} as const satisfies Record<string, { id: string; role: Role }>;
type UserKey = keyof typeof USERS;
const LEAD_A = "lead-plan-a";
const LEAD_B = "lead-plan-b";
const NOW = "2026-12-16T06:30:00.000Z";

let PDF: Buffer;
let JPEG: Buffer;
let PNG: Buffer;
let OTHER_PNG: Buffer;
let WEBP: Buffer;

beforeAll(async () => {
  const document = await PDFDocument.create();
  document.addPage([612, 792]);
  PDF = Buffer.from(await document.save({ useObjectStreams: false }));
  const image = (r: number) => sharp({ create: { width: 48, height: 32, channels: 3, background: { r, g: 120, b: 40 } } });
  JPEG = await image(200).jpeg().toBuffer();
  PNG = await image(10).png().toBuffer();
  OTHER_PNG = await image(90).png().toBuffer();
  WEBP = await image(30).webp().toBuffer();
});

const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

function lead(id: string, ownerId: string, projectName: string) {
  return {
    id, ownerId, projectId: null, clientName: `${projectName} client`, clientEmail: `${id}@plan.lisno.example`,
    clientMobile: "+91 90000 00000", projectName, location: "Bengaluru", propertyType: "3BHK", budgetMin: null, budgetMax: null,
    source: "referral", stage: "new_lead", nextAction: "Call", nextActionAt: "2026-12-18T04:30:00.000Z", builder: null,
    areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null, nativePlace: null, tentativeBudget: null,
    closureTentativeDate: null, category: null, languagesKnown: [], preferredLanguage: null,
    createdAt: "2026-12-01T06:30:00.000Z", updatedAt: "2026-12-01T06:30:00.000Z"
  } as unknown as Parameters<AppRepository["createLead"]>[0];
}

async function setup(options: {
  storage?: (base: FileStorage) => FileStorage;
  repository?: (base: AppRepository) => AppRepository;
} = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "lisno-lead-floor-plan-"));
  directories.push(root);
  const seed = structuredClone(demoSeedData);
  const template = seed.users[0]!;
  seed.users = Object.values(USERS).map(({ id, role }) => ({
    ...template, id, name: `${id} user`, email: `${id}@plan.lisno.example`, emailNormalized: `${id}@plan.lisno.example`,
    role, active: true, accountKind: "standard" as const
  }));
  const base = createMemoryRepository(seed);
  await base.createLead(lead(LEAD_A, USERS.salesA.id, "Aster Heights"));
  await base.createLead(lead(LEAD_B, USERS.salesB.id, "Birch Court"));
  const repository = options.repository ? options.repository(base) : base;
  const baseStorage = createLocalStorage(root);
  const storage = options.storage ? options.storage(baseStorage) : baseStorage;
  const app = createApp({
    repository, storage, maxUploadBytes: MAX_UPLOAD_BYTES, clock: () => new Date(NOW),
    auth: { jwtSecret: JWT_SECRET, jwtExpiresInSeconds: 900 }
  });
  const token = (user: UserKey) =>
    `Bearer ${jwt.sign({ id: USERS[user].id, role: USERS[user].role }, JWT_SECRET, { expiresIn: 900 })}`;
  const storedFiles = async () => (await readdir(root)).filter((name) => !name.startsWith(".")).sort();
  const url = (leadId: string) => `/api/v1/leads/${leadId}/floor-plan`;
  const upload = (user: UserKey, leadId: string, data: Buffer, filename: string, contentType: string) =>
    request(app).put(url(leadId)).set("Authorization", token(user)).attach("file", data, { filename, contentType });
  const download = (user: UserKey, leadId: string) => binary(request(app).get(url(leadId)).set("Authorization", token(user)));
  const remove = (user: UserKey, leadId: string) => request(app).delete(url(leadId)).set("Authorization", token(user));
  const savedLead = async (leadId: string) => (await base.findLeadById(leadId))!;
  const audit = async (leadId: string) => (await base.listAuditEvents({ entityId: leadId })).filter((event) => event.entityType === "lead");
  return { app, base, token, storedFiles, url, upload, download, remove, savedLead, audit };
}
type Fixture = Awaited<ReturnType<typeof setup>>;

function binary(response: request.Test) {
  return response.buffer(true).parse((res, callback) => {
    const chunks: Buffer[] = [];
    res.on("data", (chunk: Buffer) => chunks.push(chunk));
    res.on("end", () => callback(null, Buffer.concat(chunks)));
  });
}

/** Nothing was stored and the lead (including updatedAt) is exactly as it was. */
async function expectUntouched(f: Fixture, before: Awaited<ReturnType<Fixture["savedLead"]>>, leadId = LEAD_A, files: string[] = []) {
  expect(await f.storedFiles()).toEqual(files);
  expect(await f.savedLead(leadId)).toEqual(before);
}

function transport(response: request.Response): string {
  const body = Buffer.isBuffer(response.body) ? "" : JSON.stringify(response.body ?? {});
  return `${JSON.stringify(response.headers)}\n${response.text ?? ""}\n${body}`;
}

describe("lead floor plan helpers", () => {
  it("keeps only a clean base name of at most 255 characters", () => {
    expect(sanitizeLeadFloorPlanFileName("..\\..\\secret/plans/ground floor.pdf")).toBe("ground floor.pdf");
    expect(sanitizeLeadFloorPlanFileName("/etc/passwd/../plan\u0000\r\n‮.png")).toBe("plan.png");
    expect(sanitizeLeadFloorPlanFileName(`${"a".repeat(400)}.pdf`)).toHaveLength(255);
    expect(sanitizeLeadFloorPlanFileName(" \u0007 ")).toBe("");
  });

  it("encodes the download name so it cannot break out of the header", () => {
    const header = leadFloorPlanContentDisposition("plan \"final\"; x=1\\ नक्शा.pdf");
    expect(header.startsWith("inline; filename=\"")).toBe(true);
    expect(header).not.toMatch(/[\r\n]/u);
    expect(header.match(/"/gu)).toHaveLength(2);
    expect(header).toContain("filename*=UTF-8''plan%20%22final%22%3B%20x%3D1%5C%20%E0%A4%A8");
    expect(leadFloorPlanContentDisposition("नक्शा")).toContain("filename=\"_____\"");
  });

  it("grants read to Sales, Admin and Super Admin and manage to Sales by role", () => {
    for (const role of ROLE_CODES) {
      expect(hasPermission(role, "estimation.lead_floor_plan.read"), role).toBe(["estimator_sales", "admin", "super_admin"].includes(role));
      // Super Admin holds every code; the two manage operations deny it as personal operations.
      expect(hasPermission(role, "estimation.lead_floor_plan.manage"), role).toBe(["estimator_sales", "super_admin"].includes(role));
    }
  });
});

describe("lead floor plan API", () => {
  it.each([
    ["PDF", () => PDF, "ground-floor.pdf", "application/pdf", "application/pdf", ".pdf"],
    ["JPG", () => JPEG, "ground-floor.jpg", "image/jpeg", "image/jpeg", ".jpg"],
    ["JPEG extension", () => JPEG, "Ground Floor.JPEG", "image/jpeg", "image/jpeg", ".jpg"],
    ["PNG", () => PNG, "ground-floor.png", "image/png", "image/png", ".png"],
    ["PNG with a generic declared type", () => PNG, "ground-floor.png", "application/octet-stream", "image/png", ".png"]
  ] as const)("stores a %s and returns it to the owner byte for byte", async (_label, data, filename, claimed, mimeType, storedExtension) => {
    const f = await setup();
    const response = await f.upload("salesA", LEAD_A, data(), filename, claimed).expect(200);
    expect(response.body).toEqual({ data: { floorPlan: { fileName: filename, mimeType, sizeBytes: data().length, uploadedAt: NOW } } });

    const files = await f.storedFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(new RegExp(`^[0-9a-f-]{36}\\${storedExtension}$`, "u"));
    const saved = await f.savedLead(LEAD_A);
    expect(saved.floorPlan).toEqual({ storageKey: files[0], fileName: filename, mimeType, sizeBytes: data().length, uploadedById: USERS.salesA.id, uploadedAt: NOW });
    expect(saved.updatedAt).toBe(NOW);
    expect(transport(response)).not.toContain(files[0]!);

    const read = await f.download("salesA", LEAD_A).expect(200);
    expect(Buffer.compare(read.body as Buffer, data())).toBe(0);
    expect(read.headers["content-type"]).toBe(mimeType);
    expect(read.headers["content-length"]).toBe(String(data().length));
    expect(read.headers["content-disposition"]).toBe(`inline; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    expect(read.headers["x-content-type-options"]).toBe("nosniff");
    expect(read.headers["cache-control"]).toBe("private, no-store");
    expect(JSON.stringify(read.headers)).not.toContain(files[0]!);
    expect(JSON.stringify(read.headers)).not.toContain(files[0]!.slice(0, 36));
  });

  it("keeps a non-ASCII file name and serves it encoded", async () => {
    const f = await setup();
    const filename = "नक्शा plan.pdf";
    const response = await f.upload("salesA", LEAD_A, PDF, filename, "application/pdf").expect(200);
    expect(response.body.data.floorPlan.fileName).toBe(filename);
    const read = await f.download("salesA", LEAD_A).expect(200);
    expect(read.headers["content-disposition"]).toBe(`inline; filename="_____ plan.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  });

  it.each([
    ["PNG bytes sent as a PDF", () => PNG, "plan.pdf", "application/pdf", 415, "UNSUPPORTED_FILE_TYPE"],
    ["PNG bytes with a .pdf name and an honest type", () => PNG, "plan.pdf", "image/png", 415, "UNSUPPORTED_FILE_TYPE"],
    ["PDF bytes named .png with a generic type", () => PDF, "plan.png", "application/octet-stream", 415, "UNSUPPORTED_FILE_TYPE"],
    ["JPEG bytes declared as PNG", () => JPEG, "plan.jpg", "image/png", 415, "UNSUPPORTED_FILE_TYPE"],
    ["text pretending to be a PDF", () => Buffer.from("not really a pdf"), "plan.pdf", "application/pdf", 415, "UNSUPPORTED_FILE_TYPE"],
    ["a truncated PDF with a valid signature", () => Buffer.from("%PDF-1.7\nnot a document"), "plan.pdf", "application/pdf", 415, "UNSUPPORTED_FILE_TYPE"],
    ["a file without an extension", () => PDF, "plan", "application/pdf", 415, "UNSUPPORTED_FILE_TYPE"],
    ["a double extension ending in an unsupported one", () => PDF, "plan.pdf.exe", "application/pdf", 415, "UNSUPPORTED_FILE_TYPE"],
    ["a WebP image", () => WEBP, "plan.webp", "image/webp", 415, "UNSUPPORTED_FILE_TYPE"],
    ["a Word document", () => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64)]), "plan.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 415, "UNSUPPORTED_FILE_TYPE"],
    ["an oversize file", () => Buffer.concat([PNG, Buffer.alloc(MAX_UPLOAD_BYTES)]), "plan.png", "image/png", 413, "FILE_TOO_LARGE"]
  ] as const)("rejects %s and stores nothing", async (_label, data, filename, claimed, status, code) => {
    const f = await setup();
    const before = await f.savedLead(LEAD_A);
    const response = await f.upload("salesA", LEAD_A, data(), filename, claimed).expect(status);
    expect(response.body.error.code).toBe(code);
    expect(response.body.error.fields).toHaveProperty("file");
    await expectUntouched(f, before);
    expect(await f.audit(LEAD_A)).toEqual([]);
    await f.download("salesA", LEAD_A).expect(404);
  });

  it("rejects a missing file, two files, a wrong field name and extra form fields", async () => {
    const f = await setup();
    const before = await f.savedLead(LEAD_A);
    const put = () => request(f.app).put(f.url(LEAD_A)).set("Authorization", f.token("salesA"));
    const pdf = { filename: "plan.pdf", contentType: "application/pdf" };

    const missing = await put().expect(400);
    expect(missing.body.error).toMatchObject({ code: "VALIDATION_ERROR", fields: { file: expect.any(String) } });
    const empty = await put().field("note", "no file here").expect(400);
    expect(empty.body.error).toMatchObject({ code: "VALIDATION_ERROR", fields: { file: expect.any(String) } });
    const two = await put().attach("file", PDF, pdf).attach("file", PNG, { filename: "plan.png", contentType: "image/png" }).expect(400);
    expect(two.body.error).toMatchObject({ code: "VALIDATION_ERROR", fields: { file: expect.any(String) } });
    await put().attach("floorPlan", PDF, pdf).expect(400);
    await put().attach("file", PDF, pdf).field("leadId", LEAD_B).expect(400);
    await put().set("Content-Type", "application/json").send({ file: "plan.pdf" }).expect(400);

    await expectUntouched(f, before);
    expect(await f.audit(LEAD_A)).toEqual([]);
  });

  it("keeps an existing floor plan when a replacement is rejected", async () => {
    const f = await setup();
    await f.upload("salesA", LEAD_A, PDF, "plan.pdf", "application/pdf").expect(200);
    const before = await f.savedLead(LEAD_A);
    const files = await f.storedFiles();
    await f.upload("salesA", LEAD_A, WEBP, "plan.webp", "image/webp").expect(415);
    await f.upload("salesA", LEAD_A, PNG, "plan.pdf", "application/pdf").expect(415);
    await expectUntouched(f, before, LEAD_A, files);
    expect(Buffer.compare((await f.download("salesA", LEAD_A).expect(200)).body as Buffer, PDF)).toBe(0);
  });

  it("replaces the file, removes the old object and keeps the new one", async () => {
    const f = await setup();
    await f.upload("salesA", LEAD_A, PDF, "first.pdf", "application/pdf").expect(200);
    const [first] = await f.storedFiles();
    const replaced = await f.upload("salesA", LEAD_A, PNG, "second.png", "image/png").expect(200);
    expect(replaced.body.data.floorPlan).toEqual({ fileName: "second.png", mimeType: "image/png", sizeBytes: PNG.length, uploadedAt: NOW });

    const files = await f.storedFiles();
    expect(files).toHaveLength(1);
    expect(files[0]).not.toBe(first);
    expect((await f.savedLead(LEAD_A)).floorPlan?.storageKey).toBe(files[0]);
    const read = await f.download("salesA", LEAD_A).expect(200);
    expect(read.headers["content-type"]).toBe("image/png");
    expect(Buffer.compare(read.body as Buffer, PNG)).toBe(0);
    expect((await f.audit(LEAD_A)).map((event) => event.newValues)).toEqual([
      { floorPlan: "uploaded", mimeType: "application/pdf", sizeBytes: PDF.length },
      { floorPlan: "replaced", mimeType: "image/png", sizeBytes: PNG.length }
    ]);
  });

  it("still replaces when the previous object cannot be deleted, without logging its key", async () => {
    let failDelete = false;
    const f = await setup({ storage: (base) => ({ ...base, async delete(reference) {
      if (failDelete) throw new Error(`cannot delete ${reference}`);
      return base.delete(reference);
    } }) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await f.upload("salesA", LEAD_A, PDF, "first.pdf", "application/pdf").expect(200);
    const [first] = await f.storedFiles();
    failDelete = true;
    await f.upload("salesA", LEAD_A, PNG, "second.png", "image/png").expect(200);
    const saved = await f.savedLead(LEAD_A);
    expect(saved.floorPlan?.fileName).toBe("second.png");
    expect(saved.floorPlan?.storageKey).not.toBe(first);
    expect(warn).toHaveBeenCalledWith("[lead-floor-plan] orphan-cleanup-failed previous_object");
    expect(JSON.stringify(warn.mock.calls)).not.toContain(first!);
    expect(Buffer.compare((await f.download("salesA", LEAD_A).expect(200)).body as Buffer, PNG)).toBe(0);
  });

  it("removes the reference and the object, and reports a second removal as not found", async () => {
    const f = await setup();
    await f.remove("salesA", LEAD_A).expect(404);
    expect(await f.audit(LEAD_A)).toEqual([]);
    await f.upload("salesA", LEAD_A, JPEG, "plan.jpg", "image/jpeg").expect(200);
    const [stored] = await f.storedFiles();

    const removed = await f.remove("salesA", LEAD_A).expect(200);
    expect(removed.body).toEqual({ data: { floorPlan: null } });
    expect(transport(removed)).not.toContain(stored!);
    expect(await f.storedFiles()).toEqual([]);
    expect((await f.savedLead(LEAD_A)).floorPlan).toBeNull();
    await f.download("salesA", LEAD_A).expect(404);
    await f.download("admin", LEAD_A).expect(404);
    await f.remove("salesA", LEAD_A).expect(404);
    expect((await f.audit(LEAD_A)).map((event) => event.newValues)).toEqual([
      { floorPlan: "uploaded", mimeType: "image/jpeg", sizeBytes: JPEG.length },
      { floorPlan: "removed", mimeType: "image/jpeg", sizeBytes: JPEG.length }
    ]);
  });

  it.each([
    ["a first upload", false],
    ["a replacement", true]
  ] as const)("leaves no stored object when saving the reference fails on %s", async (_label, withExisting) => {
    let failReference = false;
    const f = await setup({ repository: (base) => new Proxy(base, { get(target, property, receiver) {
      if (property !== "runInTransaction") return Reflect.get(target, property, receiver);
      return (operation: (transaction: AppRepository) => Promise<unknown>) => target.runInTransaction((transaction) =>
        operation(new Proxy(transaction, { get(inner, key, innerReceiver) {
          if (key === "updateLead" && failReference) return async () => { throw new Error("forced reference save failure"); };
          return Reflect.get(inner, key, innerReceiver);
        } })));
    } }) });
    vi.spyOn(console, "error").mockImplementation(() => {});
    if (withExisting) await f.upload("salesA", LEAD_A, PDF, "kept.pdf", "application/pdf").expect(200);
    const before = await f.savedLead(LEAD_A);
    const files = await f.storedFiles();
    const auditBefore = await f.audit(LEAD_A);

    failReference = true;
    const failed = await f.upload("salesA", LEAD_A, PNG, "new.png", "image/png").expect(500);
    expect(transport(failed)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:pdf|png|jpg)/u);
    await expectUntouched(f, before, LEAD_A, files);
    expect(await f.audit(LEAD_A)).toEqual(auditBefore);
    if (withExisting) expect(Buffer.compare((await f.download("salesA", LEAD_A).expect(200)).body as Buffer, PDF)).toBe(0);
    else await f.download("salesA", LEAD_A).expect(404);

    // Removal that cannot clear the reference keeps both the reference and the object.
    if (withExisting) {
      await f.remove("salesA", LEAD_A).expect(500);
      await expectUntouched(f, before, LEAD_A, files);
    }
  });

  it("returns 404 without disclosure when the stored object is missing", async () => {
    const f = await setup({ storage: (base) => ({ ...base, async open(reference) { throw new Error(`missing ${reference}`); } }) });
    await f.upload("salesA", LEAD_A, PDF, "plan.pdf", "application/pdf").expect(200);
    const [stored] = await f.storedFiles();
    const response = await request(f.app).get(f.url(LEAD_A)).set("Authorization", f.token("salesA")).expect(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.headers["content-disposition"]).toBeUndefined();
    expect(transport(response)).not.toContain(stored!);
  });

  describe("permission matrix with two Sales owners", () => {
    async function seeded() {
      const f = await setup();
      await f.upload("salesA", LEAD_A, PDF, "aster.pdf", "application/pdf").expect(200);
      await f.upload("salesB", LEAD_B, PNG, "birch.png", "image/png").expect(200);
      return f;
    }

    it("lets each owner, Admin and Super Admin view; hides the other owner's lead; denies Designer and Client", async () => {
      const f = await seeded();
      const expectations: Array<[UserKey, string, number]> = [
        ["salesA", LEAD_A, 200], ["salesA", LEAD_B, 404],
        ["salesB", LEAD_B, 200], ["salesB", LEAD_A, 404],
        ["admin", LEAD_A, 200], ["admin", LEAD_B, 200],
        ["superAdmin", LEAD_A, 200], ["superAdmin", LEAD_B, 200],
        ["designer", LEAD_A, 403], ["designer", LEAD_B, 403],
        ["client", LEAD_A, 403], ["client", LEAD_B, 403]
      ];
      const files = await f.storedFiles();
      for (const [user, leadId, status] of expectations) {
        const response = await f.download(user, leadId).expect(status);
        if (status === 200) {
          expect(Buffer.compare(response.body as Buffer, leadId === LEAD_A ? PDF : PNG), `${user} ${leadId}`).toBe(0);
        } else {
          const text = (response.body as Buffer).toString("utf8");
          expect(JSON.parse(text).error.code, `${user} ${leadId}`).toBe(status === 404 ? "NOT_FOUND" : "FORBIDDEN");
          expect(text).not.toMatch(/aster|birch/u);
          expect(response.headers["content-disposition"]).toBeUndefined();
        }
        for (const file of files) expect(JSON.stringify(response.headers)).not.toContain(file);
      }
    });

    it("gives a non-owner the same 404 as an unknown lead", async () => {
      const f = await seeded();
      const foreign = await request(f.app).get(f.url(LEAD_A)).set("Authorization", f.token("salesB")).expect(404);
      const unknown = await request(f.app).get(f.url("lead-does-not-exist")).set("Authorization", f.token("salesB")).expect(404);
      expect(foreign.body).toEqual(unknown.body);
      await request(f.app).get(f.url("lead-does-not-exist")).set("Authorization", f.token("admin")).expect(404);
      await request(f.app).get(f.url("lead-does-not-exist")).set("Authorization", f.token("superAdmin")).expect(404);
    });

    it("lets only the owner upload, replace or remove", async () => {
      const f = await seeded();
      const beforeA = await f.savedLead(LEAD_A);
      const beforeB = await f.savedLead(LEAD_B);
      const files = await f.storedFiles();
      const auditA = await f.audit(LEAD_A);
      const denied: Array<[UserKey, string, number]> = [
        ["salesB", LEAD_A, 404], ["salesA", LEAD_B, 404],
        ["admin", LEAD_A, 403], ["superAdmin", LEAD_A, 403], ["designer", LEAD_A, 403], ["client", LEAD_A, 403],
        ["salesA", "lead-does-not-exist", 404]
      ];
      for (const [user, leadId, status] of denied) {
        const put = await f.upload(user, leadId, OTHER_PNG, "intruder.png", "image/png").expect(status);
        expect(put.body.error.code, `${user} PUT ${leadId}`).toBe(status === 404 ? "NOT_FOUND" : "FORBIDDEN");
        const del = await f.remove(user, leadId).expect(status);
        expect(del.body.error.code, `${user} DELETE ${leadId}`).toBe(status === 404 ? "NOT_FOUND" : "FORBIDDEN");
      }
      expect(await f.storedFiles()).toEqual(files);
      expect(await f.savedLead(LEAD_A)).toEqual(beforeA);
      expect(await f.savedLead(LEAD_B)).toEqual(beforeB);
      expect(await f.audit(LEAD_A)).toEqual(auditA);

      await f.upload("salesB", LEAD_B, OTHER_PNG, "birch-2.png", "image/png").expect(200);
      await f.remove("salesA", LEAD_A).expect(200);
      expect((await f.savedLead(LEAD_A)).floorPlan).toBeNull();
      expect((await f.savedLead(LEAD_B)).floorPlan?.fileName).toBe("birch-2.png");
      expect(Buffer.compare((await f.download("salesB", LEAD_B).expect(200)).body as Buffer, OTHER_PNG)).toBe(0);
    });

    it("requires authentication on all three routes", async () => {
      const f = await seeded();
      await request(f.app).get(f.url(LEAD_A)).expect(401);
      await request(f.app).put(f.url(LEAD_A)).attach("file", PDF, { filename: "plan.pdf", contentType: "application/pdf" }).expect(401);
      await request(f.app).delete(f.url(LEAD_A)).expect(401);
    });

    it("never returns the storage key and never audits the file name or key", async () => {
      const f = await setup();
      const responses: request.Response[] = [];
      responses.push(await f.upload("salesA", LEAD_A, PDF, "confidential-aster-plan.pdf", "application/pdf").expect(200));
      const [first] = await f.storedFiles();
      responses.push(await f.download("salesA", LEAD_A).expect(200));
      responses.push(await f.download("admin", LEAD_A).expect(200));
      responses.push(await f.download("superAdmin", LEAD_A).expect(200));
      responses.push(await f.upload("salesA", LEAD_A, PNG, "confidential-aster-plan-2.png", "image/png").expect(200));
      const [second] = await f.storedFiles();
      responses.push(await f.remove("salesA", LEAD_A).expect(200));
      expect(first).toBeTruthy();
      expect(second).toBeTruthy();

      for (const response of responses) {
        for (const key of [first!, second!, first!.slice(0, 36), second!.slice(0, 36), "storageKey", "uploadedById"]) {
          expect(transport(response)).not.toContain(key);
        }
      }
      const events = await f.audit(LEAD_A);
      expect(events.map((event) => [event.action, event.actorId, event.newValues])).toEqual([
        ["lead_updated", USERS.salesA.id, { floorPlan: "uploaded", mimeType: "application/pdf", sizeBytes: PDF.length }],
        ["lead_updated", USERS.salesA.id, { floorPlan: "replaced", mimeType: "image/png", sizeBytes: PNG.length }],
        ["lead_updated", USERS.salesA.id, { floorPlan: "removed", mimeType: "image/png", sizeBytes: PNG.length }]
      ]);
      const serialized = JSON.stringify(events);
      for (const secret of ["confidential", "aster-plan", first!, second!, first!.slice(0, 36), second!.slice(0, 36), "storageKey", "fileName"]) {
        expect(serialized).not.toContain(secret);
      }
    });
  });
});
