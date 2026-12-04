import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { ClientDesignSignoffModel } from "../src/models/ClientDesignSignoff.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { ProjectModel } from "../src/models/Project.js";
import { SignoffAgreementAcceptanceModel, SignoffAgreementDocumentModel } from "../src/models/SignoffAgreement.js";
import { UserModel } from "../src/models/User.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { readDesignSignoff } from "../src/services/design-signoff.service.js";
import { createSignoffAgreementService, requireCurrentSignoffAgreementAcceptance } from "../src/services/signoff-agreement.service.js";
import type { EstimateClientReviewStorage } from "../src/services/estimate-client-review-storage.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const client = { id: "client", role: "client" } as const satisfies Pick<PublicUser, "id" | "role">;
const designer = { id: "designer", role: "designer" } as const satisfies Pick<PublicUser, "id" | "role">;
const admin = { id: "admin", role: "super_admin" } as const satisfies Pick<PublicUser, "id" | "role">;
const foreign = { id: "foreign", role: "client" } as const satisfies Pick<PublicUser, "id" | "role">;
const foreignDesigner = { id: "foreign-designer", role: "designer" } as const satisfies Pick<PublicUser, "id" | "role">;

function testFile(name: string, text: string) {
  // Bytes are passed to the service as already validated. The route uses the common PDF validator.
  const data = Buffer.from(text);
  return { data, originalFilename: name, sizeBytes: data.byteLength, extension: ".pdf", mimeType: "application/pdf" } as const;
}

describe("project signoff agreement", () => {
  let database: Awaited<ReturnType<typeof startMongoReplicaSet>>;
  const files = new Map<string, Buffer>();
  let nextStorageId = 0;
  const storage: EstimateClientReviewStorage = {
    async savePdfSnapshot({ bytes, filename }) {
      const storageReference = `ref-${++nextStorageId}`;
      files.set(storageReference, bytes);
      return { storageReference, filename, mimeType: "application/pdf", byteSize: bytes.byteLength, sha256: sha256Hex(bytes) };
    },
    async saveProof() { throw new Error("Unexpected proof upload."); },
    async read(reference) {
      const data = files.get(reference);
      if (!data) throw new Error("Missing stored file.");
      return data;
    },
    async deleteQuietly(reference) { files.delete(reference); }
  };
  const audit = createAuditService(createMongoRepository());
  const service = createSignoffAgreementService(storage, audit);
  const automatic = createSignoffAgreementService(storage, audit, async () => ({
    version: "synthetic-1", title: "Synthetic agreement", paragraphs: ["Synthetic wording for verification only. ₹10"]
  }));

  async function pdfText(bytes: Buffer) {
    const pdf = await getDocument({ data: new Uint8Array(bytes),
      standardFontDataUrl: fileURLToPath(new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url))
    }).promise;
    try {
      const page = await pdf.getPage(1);
      return (await page.getTextContent()).items.flatMap(item => "str" in item ? [item.str] : []).join(" ");
    } finally { await pdf.destroy(); }
  }

  beforeAll(async () => {
    database = await startMongoReplicaSet("signoff_agreement");
    await SignoffAgreementAcceptanceModel.createIndexes();
  }, 120_000);
  afterAll(async () => { await database?.stop(); });
  beforeEach(async () => {
    await database.clear();
    files.clear();
    nextStorageId = 0;
    for (const actor of [client, designer, admin, foreign, foreignDesigner]) {
      await UserModel.collection.insertOne({ _id: actor.id, name: actor.id, role: actor.role, active: true, deletedAt: null });
    }
    for (const [projectId, owner, assignedDesigner] of [["project-a", client, designer], ["project-b", foreign, foreignDesigner]] as const) {
      await ProjectModel.collection.insertOne({ _id: projectId, status: "active", clientId: owner.id, primaryDesignerId: assignedDesigner.id, name: `Name ${projectId}`, clientName: `Client ${projectId}`, location: `Site ${projectId}` });
      await EstimateModel.collection.insertOne({ _id: `estimate-${projectId}`, projectId, status: "client_approved", designPlanStatus: "approved",
        designPlanVersion: 1, designLifecycleVersion: 0, designPlanDesignerId: assignedDesigner.id });
      await DesignPlanReviewRoundModel.collection.insertOne({ _id: `round-${projectId}`, projectId, estimateId: `estimate-${projectId}`,
        designPlanVersion: 1, status: "approved", decision: "approve", decidedAt: new Date(), decidedById: owner.id,
        decisionSource: "client_portal", submittedRevisionIds: [`revision-${projectId}`], attachments: [{ uploadId: `upload-${projectId}`, sha256: "a".repeat(64) }] });
    }
  });

  it("accepts exactly the current document once and keeps accepted versions available by role", async () => {
    const projectId = "project-a";
    const file = testFile("Terms 1.pdf", "Approved terms version 1");
    const published = await service.publish(admin, projectId, file);
    const documentId = published.current!.id;
    const sourceDigest = (await readDesignSignoff(projectId)).source!.sourceDigest;

    await expect(service.publish(designer, projectId, file)).rejects.toMatchObject({ status: 404 });
    await expect(service.read(foreign, projectId)).rejects.toMatchObject({ status: 404 });
    await expect(service.readPdf(foreign, "project-b", documentId)).rejects.toMatchObject({ status: 404 });
    await expect(service.readPdf(foreignDesigner, projectId, documentId)).rejects.toMatchObject({ status: 404 });
    await expect(service.readPdf(designer, projectId, documentId)).rejects.toMatchObject({ status: 404 });
    await expect(service.readPdf(client, projectId, documentId)).resolves.toMatchObject({ bytes: file.data });
    await expect(service.accept(client, projectId, { documentId, sourceDigest: "b".repeat(64) })).rejects.toMatchObject({ status: 409 });

    const [accepted, retry] = await Promise.all([
      service.accept(client, projectId, { documentId, sourceDigest }),
      service.accept(client, projectId, { documentId, sourceDigest })
    ]);
    expect(accepted).toEqual(retry);
    expect(accepted).toMatchObject({ currentAccepted: true, accepted: [{ documentId, fileName: file.originalFilename }] });
    expect(await AuditEventModel.countDocuments({ action: "signoff_agreement_accepted" })).toBe(1);
    await expect(mongoose.connection.transaction(session =>
      requireCurrentSignoffAgreementAcceptance(projectId, client.id, sourceDigest, session))).resolves.toBe(accepted.accepted[0]!.id);

    const revised = await service.publish(admin, projectId, testFile("Terms 2.pdf", "Approved terms version 2"));
    expect(revised.current?.id).not.toBe(documentId);
    expect(await SignoffAgreementDocumentModel.countDocuments({ projectId })).toBe(2);
    expect(await service.read(client, projectId)).toMatchObject({ currentAccepted: false, accepted: [{ documentId }] });
    await expect(mongoose.connection.transaction(session =>
      requireCurrentSignoffAgreementAcceptance(projectId, client.id, sourceDigest, session))).rejects.toMatchObject({ code: "SIGNOFF_AGREEMENT_REQUIRED" });
    for (const actor of [client, designer, admin]) {
      await expect(service.readPdf(actor, projectId, documentId)).resolves.toMatchObject({ bytes: file.data });
    }
    await expect(service.readPdf(designer, projectId, revised.current!.id)).rejects.toMatchObject({ status: 404 });
  });

  it("generates isolated project PDFs once per source and links the exact accepted document to signoff", async () => {
    const projectId = "project-a";
    await ProjectModel.collection.updateOne({ _id: projectId }, { $set: { clientAddress: "दिल्ली Site" } });
    const sourceDigest = (await readDesignSignoff(projectId)).source!.sourceDigest;
    const foreignDigest = (await readDesignSignoff("project-b")).source!.sourceDigest;
    await expect(service.read(client, projectId)).resolves.toMatchObject({ current: null, canGenerate: false });
    await expect(service.generate(client, projectId, sourceDigest)).rejects.toMatchObject({ code: "SIGNOFF_AGREEMENT_TEMPLATE_UNAVAILABLE" });
    await expect(automatic.read(client, projectId)).resolves.toMatchObject({ current: null, canGenerate: true });
    await expect(automatic.generate(foreign, projectId, sourceDigest)).rejects.toMatchObject({ status: 404 });
    await expect(automatic.generate(admin, projectId, sourceDigest)).rejects.toMatchObject({ status: 404 });
    await expect(automatic.generate(client, projectId, foreignDigest)).rejects.toMatchObject({ status: 409 });

    const [first, retry] = await Promise.all([
      automatic.generate(client, projectId, sourceDigest), automatic.generate(client, projectId, sourceDigest)
    ]);
    const documentId = first.current!.id;
    expect(retry.current?.id).toBe(documentId);
    expect(first.canGenerate).toBe(false);
    expect(files.size).toBe(1);

    const second = await automatic.generate(foreign, "project-b", foreignDigest);
    const firstPdf = await automatic.readPdf(client, projectId, documentId);
    const secondPdf = await automatic.readPdf(foreign, "project-b", second.current!.id);
    expect(await pdfText(firstPdf.bytes)).toContain("Name project-a");
    expect(await pdfText(firstPdf.bytes)).toContain("Client project-a");
    expect(await pdfText(firstPdf.bytes)).toContain("Site project-a");
    const firstText = (await pdfText(firstPdf.bytes)).replace(/\s+/gu, " ");
    expect(firstText).toContain("Synthetic wording for verification only. ₹10");
    // PDF.js emits the left-positioned vowel in glyph order after shaping.
    expect(firstText).toMatch(/Site address: (?:दिल्ली|िदल्ली) Site/u);
    expect(await pdfText(secondPdf.bytes)).toContain("Name project-b");
    expect(await pdfText(secondPdf.bytes)).not.toContain("project-a");
    expect(await AuditEventModel.countDocuments({ action: "signoff_agreement_generated" })).toBe(2);

    const accepted = (await automatic.accept(client, projectId, { documentId, sourceDigest })).accepted[0]!;
    expect((await automatic.read(admin, projectId)).accepted[0]).not.toHaveProperty("signedOffAt");
    const signedAt = new Date("2026-12-04T12:00:00.000Z");
    await ClientDesignSignoffModel.collection.insertOne({ _id: "signed-a", projectId, agreementAcceptanceId: accepted.id, signedAt });
    expect((await automatic.read(admin, projectId)).accepted[0]).toMatchObject({ documentId, acceptedAt: accepted.acceptedAt, signedOffAt: signedAt.toISOString() });
    expect(await automatic.readPdf(admin, projectId, documentId)).toMatchObject({ bytes: firstPdf.bytes });
  });

  it("rejects unsupported characters before publishing agreement bytes", async () => {
    const projectId = "project-a";
    const source = (await readDesignSignoff(projectId)).source!;
    const unsupported = createSignoffAgreementService(storage, audit, async () => ({
      version: "synthetic-1", title: "Synthetic agreement", paragraphs: ["Synthetic unsupported character 🧪"]
    }));
    await expect(unsupported.generate(client, projectId, source.sourceDigest)).rejects.toMatchObject({
      code: "SIGNOFF_AGREEMENT_FONT_UNAVAILABLE"
    });
    expect(files.size).toBe(0);
    expect(await SignoffAgreementDocumentModel.countDocuments({ projectId })).toBe(0);
  });

  it("requires a fresh generated PDF when the signoff source changes and leaves manual agreements authoritative", async () => {
    const projectId = "project-a";
    const sourceDigest = (await readDesignSignoff(projectId)).source!.sourceDigest;
    const first = await automatic.generate(client, projectId, sourceDigest);
    await ProjectModel.collection.updateOne({ _id: projectId }, { $set: { estimateRequirementsVersion: 2 } });
    const nextDigest = (await readDesignSignoff(projectId)).source!.sourceDigest;
    expect(nextDigest).not.toBe(sourceDigest);
    const stale = await automatic.read(client, projectId);
    expect(stale).toMatchObject({ current: null, canGenerate: true });
    await expect(automatic.readPdf(client, projectId, first.current!.id)).rejects.toMatchObject({ status: 404 });
    await expect(automatic.accept(client, projectId, { documentId: first.current!.id, sourceDigest: nextDigest })).rejects.toMatchObject({ status: 409 });

    const second = await automatic.generate(client, projectId, nextDigest);
    expect(second.current?.id).not.toBe(first.current?.id);
    const published = await automatic.publish(admin, projectId, testFile("Manual.pdf", "Synthetic manual terms"));
    expect((await automatic.generate(client, projectId, nextDigest)).current?.id).toBe(published.current?.id);
    expect(await SignoffAgreementDocumentModel.countDocuments({ projectId })).toBe(3);
  });

  it("hides unaccepted documents before design approval and retains one version on identical retries", async () => {
    const projectId = "project-a";
    const file = testFile("Terms.pdf", "Approved terms");
    await EstimateModel.collection.updateOne({ _id: `estimate-${projectId}` }, { $set: { designPlanStatus: "ready_for_client" } });
    const first = await service.publish(admin, projectId, file);
    const second = await service.publish(admin, projectId, file);
    expect(first).toEqual(second);
    expect(files.size).toBe(1);
    await expect(service.read(client, projectId)).resolves.toEqual({ current: null, accepted: [], currentAccepted: false, canGenerate: false });
    await expect(service.readPdf(client, projectId, first.current!.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.accept(client, projectId, { documentId: first.current!.id, sourceDigest: "b".repeat(64) })).rejects.toMatchObject({ status: 409 });
    expect(await AuditEventModel.countDocuments({ action: "signoff_agreement_published" })).toBe(1);
  });
});
