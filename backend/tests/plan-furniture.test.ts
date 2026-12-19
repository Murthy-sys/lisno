import express from "express";
import mongoose from "mongoose";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { LeadModel } from "../src/models/Lead.js";
import { UserModel } from "../src/models/User.js";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEstimatesRouter } from "../src/routes/estimates.js";
import { errorHandler } from "../src/middleware/errors.js";
import { PLAN_FURNITURE_KINDS, type PlanFurniture } from "../src/contracts/plan-furniture.js";
import { mergeMeasuredRooms } from "../src/domain/estimate-quantities.js";
import { draftRoomsSchema, restorePlanFurniture, splitPlanFurniture } from "../src/domain/plan-furniture.js";
import { EstimateModel } from "../src/models/Estimate.js";

const uploadedAt = "2026-07-12T10:20:30.000Z";
const otherUpload = "2026-07-12T12:00:00.000Z";
const bed = { kind: "bed", detected: 1, quantity: 1 } as const;
const bedroom = { id: "bedroom", label: "Bedroom", length: 12, width: 10, sqft: 120 };
const dining = { id: "dining", label: "Dining" };
const beds: PlanFurniture = { uploadedAt, items: [bed, { kind: "sideTable", detected: 2, quantity: 0 }] };
const diningSet: PlanFurniture = { uploadedAt, items: [
  { kind: "diningTable", detected: 1, quantity: 1 }, { kind: "chair", detected: 4, quantity: 6 }
] };
const draft = [{ ...bedroom, planFurniture: beds }, { ...dining, planFurniture: diningSet }];

describe("Sales floor plan furniture", () => {
  it("round trips edited quantities and removals by room ID without adding quotation lines", async () => {
    const { rooms, salesPlanFurniture } = splitPlanFurniture(draftRoomsSchema.parse(draft), uploadedAt);
    const estimate = new EstimateModel({ _id: "estimate", leadId: "lead", ownerId: "sales", propertyType: "1BHK",
      rooms: mergeMeasuredRooms(rooms, []), salesPlanFurniture, lineItems: [] });
    await estimate.validate();
    expect(EstimateModel.schema.path("salesPlanFurniture").options.select).toBe(false);
    const saved = estimate.toObject();
    expect(saved).toMatchObject({ rooms: [bedroom, dining], lineItems: [], total: 0 });
    expect(saved.rooms).toEqual([bedroom, dining]);
    expect(restorePlanFurniture(saved.rooms, saved.salesPlanFurniture, uploadedAt)).toEqual(draft);
    expect(restorePlanFurniture([dining, bedroom], saved.salesPlanFurniture, uploadedAt)).toEqual([...draft].reverse());
    expect(restorePlanFurniture([bedroom], saved.salesPlanFurniture, uploadedAt)).toEqual([draft[0]]);
  });

  it("updates a previously unselected private field without changing commercial rooms", () => {
    const estimate = EstimateModel.hydrate({ _id: "estimate", rooms: [bedroom], version: 4 }, { salesPlanFurniture: 0 });
    const { salesPlanFurniture } = splitPlanFurniture(draftRoomsSchema.parse([draft[0]]), uploadedAt);
    const defaults = estimate.$getChanges().$set;
    estimate.salesPlanFurniture = salesPlanFurniture;
    expect(estimate.$getChanges().$set).toEqual({ ...defaults, salesPlanFurniture });
    expect(estimate.toObject().rooms).toEqual([bedroom]);
  });

  it("accepts each supported symbol at the allowed count bounds", () => {
    const planFurniture = { uploadedAt, items: PLAN_FURNITURE_KINDS.map(kind => ({ kind, detected: 99, quantity: 99 })) };
    expect(draftRoomsSchema.parse([{ ...bedroom, planFurniture }])[0].planFurniture).toEqual(planFurniture);
  });

  it("keeps legacy drafts intact and ignores removed or replaced plan data", () => {
    const legacy = [{ label: "Legacy" }];
    expect(splitPlanFurniture(draftRoomsSchema.parse(legacy))).toEqual({ rooms: legacy, salesPlanFurniture: [] });
    const { rooms, salesPlanFurniture } = splitPlanFurniture(draftRoomsSchema.parse(draft), uploadedAt);
    for (const current of [otherUpload, undefined]) {
      expect(splitPlanFurniture(draftRoomsSchema.parse(draft), current)).toEqual({ rooms, salesPlanFurniture: [] });
      expect(restorePlanFurniture(rooms, salesPlanFurniture, current)).toEqual(rooms);
    }
  });

  it("rejects missing or ambiguous room IDs even on an unpriced draft", () => {
    expect(draftRoomsSchema.safeParse([{ planFurniture: beds }]).success).toBe(false);
    expect(draftRoomsSchema.safeParse([bedroom, draft[0]]).success).toBe(false);
  });

  it.each([
    { ...beds, uploadedAt: "today" }, { ...beds, file: "private" }, { ...beds, items: [bed, bed] },
    ...[{ kind: "light" }, { detected: 0 }, { detected: 1.5 }, { detected: 100 }, { quantity: -1 },
      { quantity: 100 }, { quantity: 0.25 }, { quantity: "2" }, { rate: 500 }]
      .map(fields => ({ uploadedAt, items: [{ ...bed, ...fields }] }))
  ])("rejects invalid metadata %# at the draft boundary and on projection", planFurniture => {
    expect(draftRoomsSchema.safeParse([{ ...bedroom, planFurniture }]).success).toBe(false);
    expect(restorePlanFurniture([bedroom], [{ roomId: bedroom.id, planFurniture }], uploadedAt)).toEqual([bedroom]);
  });
});

describe("Sales estimate draft route", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  function harness() {
    const app = express();
    const lead = { id: "lead", ownerId: "sales", floorPlan: { uploadedAt } };
    const get = vi.fn(async () => lead);
    const auth = { authenticate: async (id: string) => ({ id, role: "estimator_sales" }) };
    const reviews = { currentSummaryForEstimate: async () => null, currentClientFeedbackForEstimate: async () => null };
    const unused = {} as never;
    app.use(express.json(), createEstimatesRouter(auth as never, { get } as never, unused, unused, unused, unused, unused,
      reviews as never, unused), errorHandler);
    return { app, get, lead };
  }

  function writableDraft(storedUpload: string | null = uploadedAt) {
    const { app, lead } = harness();
    vi.spyOn(mongoose, "startSession").mockResolvedValue({
      withTransaction: async (run: () => Promise<void>) => run(), endSession: async () => undefined
    } as never);
    vi.spyOn(AuthorizationCoordinationModel, "updateOne").mockReturnValue({
      session: vi.fn(), exec: async () => undefined
    } as never);
    const query = (value: unknown) => ({ session() { return this; }, lean: async () => value }) as never;
    vi.spyOn(LeadModel, "findById").mockReturnValue(query({ _id: lead.id, ownerId: lead.ownerId,
      floorPlan: storedUpload ? { uploadedAt: new Date(storedUpload) } : null }));
    vi.spyOn(UserModel, "findOne").mockReturnValue(query({ role: "estimator_sales" }));
    const estimate = EstimateModel.hydrate({ _id: "estimate", leadId: lead.id, ownerId: lead.ownerId,
      version: 3, propertyType: "1BHK", status: "draft", rooms: [], lineItems: [] }, { salesPlanFurniture: 0 });
    const save = vi.spyOn(estimate, "save").mockResolvedValue(estimate);
    vi.spyOn(EstimateModel, "findOne").mockReturnValue({ select: () => ({
      session: async () => estimate, lean: async () => estimate.toObject()
    }) } as never);
    const put = (rooms: Record<string, unknown>[]) => request(app).put("/leads/lead/estimate")
      .set("Authorization", "Bearer sales").send({ propertyType: "1BHK", scopes: [], lineItems: [], rooms, expectedVersion: 3 });
    return { app, estimate, save, put };
  }

  it.each([otherUpload, null])("rejects a replaced or removed plan at save time (%s)", async current => {
    const { put, save, estimate } = writableDraft(current);
    const response = await put(draft).expect(409);
    expect(response.body.error).toMatchObject({ code: "STALE_FLOOR_PLAN", message: expect.stringContaining("replaced or removed") });
    expect(save).not.toHaveBeenCalled();
    expect(estimate.version).toBe(3);
  });

  it("rejects the entire draft when even one room refers to another attachment", async () => {
    const { put, save } = writableDraft();
    const response = await put([draft[0], { ...dining, planFurniture: { ...diningSet, uploadedAt: otherUpload } }]).expect(409);
    expect(response.body.error.code).toBe("STALE_FLOOR_PLAN");
    expect(save).not.toHaveBeenCalled();
  });

  it("allows ordinary room edits after plan removal when no furniture metadata is submitted", async () => {
    const { put, save } = writableDraft(null);
    const response = await put([bedroom]).expect(200);
    expect(save).toHaveBeenCalledOnce();
    expect(response.body.data.rooms).toEqual([bedroom]);
  });

  it("saves a furniture-only draft and reloads edited counts with no unpriced quotation lines", async () => {
    const { app, estimate, save, put } = writableDraft();
    const result = await put(draft).expect(200);
    expect(save).toHaveBeenCalledOnce();
    expect(estimate.toObject().rooms).toEqual([bedroom, dining]);
    expect(result.body.data).toMatchObject({ version: 4, rooms: draft, lineItems: [], total: 0 });
    expect(result.body.data.salesPlanFurniture).toBeUndefined();
    const reopened = await request(app).get("/leads/lead/estimate").set("Authorization", "Bearer sales").expect(200);
    expect(reopened.body.data.rooms).toEqual(draft);
  });

  it("returns suggestions only on the owner's current editable draft, never as a top-level field", async () => {
    const { app, lead } = harness();
    const saved = { _id: "estimate", leadId: lead.id, ownerId: lead.ownerId, status: "draft", propertyType: "1BHK", lineItems: [],
      ...splitPlanFurniture(draftRoomsSchema.parse(draft), uploadedAt) };
    const select = vi.fn(() => ({ lean: async () => saved }));
    vi.spyOn(EstimateModel, "findOne").mockReturnValue({ select } as never);
    const read = async (id = "sales") =>
      (await request(app).get("/leads/lead/estimate").set("Authorization", "Bearer " + id).expect(200)).body.data;
    const response = await read();
    expect(select).toHaveBeenCalledWith(expect.stringContaining("+salesPlanFurniture"));
    expect(response.rooms).toEqual(draft);
    expect(response.salesPlanFurniture).toBeUndefined();
    expect((await read("another")).rooms).toEqual(saved.rooms);
    lead.floorPlan.uploadedAt = otherUpload;
    expect((await read()).rooms).toEqual(saved.rooms);
    lead.floorPlan.uploadedAt = uploadedAt;
    saved.status = "ready_for_client";
    expect((await read()).rooms).toEqual(saved.rooms);
  });

  it("rejects unrecognized furniture fields before accessing the lead", async () => {
    const { app, get } = harness();
    await request(app).put("/leads/lead/estimate").set("Authorization", "Bearer sales")
      .send({ propertyType: "1BHK", scopes: [], lineItems: [], rooms: [{ ...bedroom, planFurniture: { ...beds, price: 1 } }] })
      .expect(400);
    expect(get).not.toHaveBeenCalled();
  });
});
