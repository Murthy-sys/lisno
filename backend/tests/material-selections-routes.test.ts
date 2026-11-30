import { Readable } from "node:stream";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { ApiError, errorHandler } from "../src/middleware/errors.js";
import { createMaterialSelectionsRouter } from "../src/routes/material-selections.js";

const selectionUrl = "/projects/project-a/material-selections/selection-a";
const imageUrl = `${selectionUrl}/rounds/round-a/options/option-1/image`;
const command = { expectedVersion: 2, sourceToken: "a".repeat(64), idempotencyKey: "material-image-command" };
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fixture(role = "designer", limit = 1000) {
  const actor = { id: "actor-a", role, name: "Actor", email: "actor@example.test" };
  const authorizeUpload = vi.fn(async () => undefined);
  const uploadImage = vi.fn(async () => ({ id: "selection-a", version: 3 }));
  const saveDraft = vi.fn(async () => ({ id: "selection-a", version: 1 }));
  const act = vi.fn(async () => ({ id: "selection-a", status: "approved" }));
  const image = vi.fn(async () => ({ stream: Readable.from(png), mimeType: "image/png", byteSize: png.length }));
  const get = vi.fn(async () => ({ id: "selection-a" }));
  const availableMainLines = vi.fn(async () => ({ projectId: "project-a", canAdd: true, issues: [], items: [] }));
  const addMainLine = vi.fn(async () => ({ id: "selection-a", origin: "manual" }));
  const configureMaterials = vi.fn(async () => ({ id: "selection-a", version: 1 }));
  const initializeImages = vi.fn(async () => ({ id: "selection-a", version: 1 }));
  const prepareRow = vi.fn(async () => ({ id: "selection-a", materialRowsGeneration: 1 }));
  const actRow = vi.fn(async () => ({ id: "selection-a", materialRowsGeneration: 1 }));
  const authorizeRowUpload = vi.fn(async () => undefined);
  const uploadRowImage = vi.fn(async () => ({ id: "selection-a", materialRowsGeneration: 1 }));
  const removeRowImage = vi.fn(async () => ({ id: "selection-a", materialRowsGeneration: 1 }));
  const app = express(); app.use(express.json());
  app.use(createMaterialSelectionsRouter({ authenticate: vi.fn(async () => actor) } as never, { prepareRow, actRow, authorizeRowUpload, uploadRowImage, removeRowImage, authorizeUpload, uploadImage, saveDraft, act, image, get, availableMainLines, addMainLine, initializeImages, configureMaterials } as never, limit));
  app.use(errorHandler);
  const upload = () => request(app).post(imageUrl).set("Authorization", "Bearer test")
    .field("expectedVersion", command.expectedVersion).field("sourceToken", command.sourceToken).field("idempotencyKey", command.idempotencyKey);
  return { prepareRow, actRow, authorizeRowUpload, uploadRowImage, removeRowImage, app, actor, authorizeUpload, uploadImage, saveDraft, act, image, get, upload, availableMainLines, addMainLine, initializeImages, configureMaterials };
}

describe("Material selection HTTP upload and authorization contracts", () => {
  it("authenticates and checks project scope before parsing upload content", async () => {
    const f = fixture();
    expect((await request(f.app).post(imageUrl).attach("image", png, "sample.png")).status).toBe(401);
    expect(f.authorizeUpload).not.toHaveBeenCalled(); expect(f.uploadImage).not.toHaveBeenCalled();
    f.authorizeUpload.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Not found"));
    const rejected = await f.upload().attach("image", Buffer.from("bad bytes"), "sample.png");
    expect(rejected.status).toBe(404); expect(rejected.body.error.code).toBe("NOT_FOUND");
    expect(f.uploadImage).not.toHaveBeenCalled();
  });

  it("denies Super Admin personal uploads before invoking scope or upload services", async () => {
    const f = fixture("super_admin");
    expect((await f.upload().attach("image", png, "sample.png")).status).toBe(403);
    expect(f.authorizeUpload).not.toHaveBeenCalled(); expect(f.uploadImage).not.toHaveBeenCalled();
  });

  it("accepts an image field with validated content and converts the multipart version", async () => {
    const f = fixture();
    const response = await f.upload().attach("image", png, { filename: "sample.png", contentType: "image/png" });
    expect(response.status).toBe(201);
    expect(f.authorizeUpload).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "round-a", "option-1");
    expect(f.uploadImage).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "round-a", "option-1", command,
      { data: png, extension: ".png", originalFilename: "sample.png", mimeType: "image/png", sizeBytes: png.length });
  });

  it.each([
    { data: Buffer.from("not an image"), filename: "sample.png", contentType: "image/png" },
    { data: png, filename: "sample.jpg", contentType: "image/png" },
    { data: png, filename: "sample.png", contentType: "image/jpeg" },
    { data: Buffer.from([0x49, 0x49, 0x2a, 0x00]), filename: "sample.tif", contentType: "image/tiff" }
  ])("rejects mismatched or unsupported image contents %# before storage", async value => {
    const f = fixture();
    const response = await f.upload().attach("image", value.data, { filename: value.filename, contentType: value.contentType });
    expect(response.status).toBe(415); expect(response.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
    expect(f.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects wrong fields, excess files, extra commands and oversized content", async () => {
    const f = fixture();
    expect((await f.upload().attach("file", png, "sample.png")).status).toBe(400);
    expect((await f.upload().attach("image", png, "one.png").attach("image", png, "two.png")).status).toBe(400);
    expect((await f.upload().field("actorId", "spoofed-actor").attach("image", png, "sample.png")).status).toBe(400);
    expect(f.uploadImage).not.toHaveBeenCalled();
    const limited = fixture("designer", 4);
    expect((await limited.upload().attach("image", png, "sample.png")).status).toBe(413);
    expect(limited.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects extra approval choices and actor spoofing before calling the decision service", async () => {
    const f = fixture("client");
    const url = `${selectionUrl}/rounds/round-a/actions`;
    for (const body of [
      { ...command, action: "approve", optionId: ["option-1", "option-2"] },
      { ...command, action: "approve", optionId: "option-1", actorId: "another-client" },
      { ...command, action: "request_changes", note: " " }
    ]) expect((await request(f.app).post(url).set("Authorization", "Bearer test").send(body)).status).toBe(400);
    expect(f.act).not.toHaveBeenCalled();
    const approve = { ...command, action: "approve", optionId: "option-2" };
    expect((await request(f.app).post(url).set("Authorization", "Bearer test").send(approve)).status).toBe(200);
    expect(f.act).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "round-a", approve);
  });

  it("serves images through authenticated private responses and propagates inaccessible evidence", async () => {
    const f = fixture("client"); const url = `${selectionUrl}/images/image-a`;
    expect((await request(f.app).get(url)).status).toBe(401);
    expect(f.image).not.toHaveBeenCalled();
    const response = await request(f.app).get(url).set("Authorization", "Bearer test");
    expect(response.status).toBe(200); expect(response.body).toEqual(png);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-security-policy"]).toContain("sandbox");
    expect(f.image).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "image-a");
    f.image.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Not found"));
    expect((await request(f.app).get(url).set("Authorization", "Bearer test")).status).toBe(404);
  });
});


describe("Simple image selection HTTP commands", () => {
  it("routes static candidates before selection detail and validates strict manual add bodies", async () => {
    const f = fixture(); const base = "/projects/project-a/material-selections";
    const response = await request(f.app).get(`${base}/available-main-lines`).set("Authorization", "Bearer test");
    expect(response.status).toBe(200); expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(f.availableMainLines).toHaveBeenCalledWith(f.actor, "project-a"); expect(f.get).not.toHaveBeenCalled();
    const add = { ...command, selectionId: "selection-a", expectedVersion: 0 };
    for (const invalid of [{ ...add, expectedVersion: 1 }, { ...add, lineName: "Spoof" }, { ...add, selectionId: undefined }, { ...add, origin: "automatic" }]) {
      expect((await request(f.app).post(base).set("Authorization", "Bearer test").send(invalid)).status).toBe(400);
    }
    expect(f.addMainLine).not.toHaveBeenCalled();
    expect((await request(f.app).post(base).set("Authorization", "Bearer test").send(add)).status).toBe(200);
    expect(f.addMainLine).toHaveBeenCalledWith(f.actor, "project-a", add);
  });
  it("initializes image drafts using the versioned base command and denies admin mutation", async () => {
    const f = fixture(); const path = `${selectionUrl}/image-draft`;
    expect((await request(f.app).post(path).set("Authorization", "Bearer test").send({ ...command, optionMode: "catalogue" })).status).toBe(400);
    expect((await request(f.app).post(path).set("Authorization", "Bearer test").send(command)).status).toBe(200);
    expect(f.initializeImages).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", command);
    const admin = fixture("super_admin");
    expect((await request(admin.app).post(path).set("Authorization", "Bearer test").send(command)).status).toBe(403);
    expect(admin.initializeImages).not.toHaveBeenCalled();
  });
});

describe("Configured material HTTP command", () => {
  it("accepts two stable IDs and same-slot image confirmation, rejects injected snapshots and denies admin mutation", async () => {
    const f = fixture(); const path = `${selectionUrl}/configured-draft`;
    const body = { ...command, options: [{ id: "option-1", materialItemId: "material-one", retainImageId: "image-one" }, { id: "option-2", materialItemId: "material-two" }] };
    for (const invalid of [
      { ...body, actorId: "spoof" }, { ...body, options: [body.options[0]] },
      { ...body, options: [body.options[0], body.options[0]] },
      { ...body, options: [body.options[0], { ...body.options[1], materialItemId: "material-one" }] },
      { ...body, options: [{ ...body.options[0], configuredMaterial: { description: "injected" } }, body.options[1]] }
    ]) expect((await request(f.app).put(path).set("Authorization", "Bearer test").send(invalid)).status).toBe(400);
    expect(f.configureMaterials).not.toHaveBeenCalled();
    const response = await request(f.app).put(path).set("Authorization", "Bearer test").send(body);
    expect(response.status).toBe(200);
    expect(f.configureMaterials).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", body);
    for (const role of ["super_admin"]) {
      const other = fixture(role);
      expect((await request(other.app).put(path).set("Authorization", "Bearer test").send(body)).status).toBe(403);
      expect(other.configureMaterials).not.toHaveBeenCalled();
    }
  });
});


describe("Per-material pair HTTP contracts", () => {
  const rowUrl = `${selectionUrl}/material-items/material-a`, body = { ...command, generation: 1 };
  it("validates row generation, identity and strict confirmation shapes", async () => {
    const f = fixture();
    expect((await request(f.app).put(`${rowUrl}/draft`).set("Authorization", "Bearer test").send(command)).status).toBe(400);
    expect((await request(f.app).put(`${rowUrl}/draft`).set("Authorization", "Bearer test").send({ ...body, material: {} })).status).toBe(400);
    expect((await request(f.app).put(`${rowUrl}/draft`).set("Authorization", "Bearer test").send(body)).status).toBe(200);
    expect(f.prepareRow).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "material-a", body);
    const admin = fixture("super_admin");
    expect((await request(admin.app).put(`${rowUrl}/draft`).set("Authorization", "Bearer test").send(body)).status).toBe(403);
    expect(admin.prepareRow).not.toHaveBeenCalled();
  });
  it("authorizes row uploads before content parsing and accepts exactly four command fields", async () => {
    const f = fixture(), path = `${rowUrl}/rounds/round-a/options/option-2/image`;
    const send = (data: Buffer) => request(f.app).post(path).set("Authorization", "Bearer test").field("generation", 1).field("expectedVersion", 2).field("sourceToken", command.sourceToken).field("idempotencyKey", command.idempotencyKey).attach("image", data, "sample.png");
    expect((await send(png)).status).toBe(201);
    expect(f.authorizeRowUpload).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "material-a", "round-a", "option-2");
    expect(f.uploadRowImage.mock.calls[0]).toEqual([f.actor, "project-a", "selection-a", "material-a", "round-a", "option-2", body, expect.objectContaining({ data: png })]);
    expect((await send(Buffer.from("bad bytes"))).status).toBe(415);
    f.authorizeRowUpload.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Not found"));
    expect((await send(Buffer.from("bad bytes"))).status).toBe(404);
    expect((await request(f.app).delete(path).set("Authorization", "Bearer test").send(body)).status).toBe(200);
    expect(f.removeRowImage).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "material-a", "round-a", "option-2", body);
  });
  it("keeps row approvals single-choice and reasons required", async () => {
    const f = fixture("client"), path = `${rowUrl}/rounds/round-a/actions`;
    expect((await request(f.app).post(path).set("Authorization", "Bearer test").send({ ...body, action: "approve", optionId: ["option-1", "option-2"] })).status).toBe(400);
    expect((await request(f.app).post(path).set("Authorization", "Bearer test").send({ ...body, action: "request_changes" })).status).toBe(400);
    expect((await request(f.app).post(path).set("Authorization", "Bearer test").send({ ...body, action: "approve", optionId: "option-1" })).status).toBe(200);
    expect(f.actRow).toHaveBeenCalledWith(f.actor, "project-a", "selection-a", "material-a", "round-a", { ...body, action: "approve", optionId: "option-1" });
  });
});
