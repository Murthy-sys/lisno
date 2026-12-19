import { z } from "zod";
import { PLAN_FURNITURE_KINDS, type PlanFurniture } from "../contracts/plan-furniture.js";

const furnitureSchema: z.ZodType<PlanFurniture> = z.object({
  uploadedAt: z.string().datetime(),
  items: z.array(z.object({
    kind: z.enum(PLAN_FURNITURE_KINDS),
    detected: z.number().int().min(1).max(99),
    quantity: z.number().int().min(0).max(99)
  }).strict()).max(PLAN_FURNITURE_KINDS.length).refine(
    items => new Set(items.map(item => item.kind)).size === items.length,
    "Each furniture kind can appear only once per room."
  )
}).strict();

export const draftRoomsSchema = z.array(z.object({
  planFurniture: furnitureSchema.optional()
}).passthrough()).superRefine((rooms, context) => {
  if (!rooms.some(room => room.planFurniture)) return;
  const ids = new Set<unknown>();
  const repeated = new Set<unknown>();
  for (const { id } of rooms) {
    if (ids.has(id)) repeated.add(id);
    ids.add(id);
  }
  rooms.forEach(({ id, planFurniture }, index) => {
    if (planFurniture && (typeof id !== "string" || !id.trim() || repeated.has(id))) context.addIssue({
      code: z.ZodIssueCode.custom, path: [index, "id"], message: "Floor plan items require a unique room ID."
    });
  });
});

const savedRoomSchema = z.object({ roomId: z.string(), planFurniture: furnitureSchema }).strict();

// Commercial room snapshots are compared verbatim for approval. Keep review counts separate.
export function splitPlanFurniture(input: z.infer<typeof draftRoomsSchema>, uploadedAt?: string) {
  const salesPlanFurniture: z.infer<typeof savedRoomSchema>[] = [];
  const rooms = input.map(({ planFurniture, ...room }) => {
    if (planFurniture && planFurniture.uploadedAt === uploadedAt && typeof room.id === "string")
      salesPlanFurniture.push({ roomId: room.id, planFurniture });
    return room;
  });
  return { rooms, salesPlanFurniture };
}

export function restorePlanFurniture(rooms: Record<string, unknown>[], stored: unknown, uploadedAt?: string) {
  if (!uploadedAt || !Array.isArray(stored)) return rooms;
  const byId = new Map<string, PlanFurniture>();
  for (const row of stored) {
    const parsed = savedRoomSchema.safeParse(row);
    if (parsed.success && parsed.data.planFurniture.uploadedAt === uploadedAt)
      byId.set(parsed.data.roomId, parsed.data.planFurniture);
  }
  return rooms.map(room => {
    const planFurniture = typeof room.id === "string" && byId.get(room.id);
    return planFurniture ? { ...room, planFurniture } : room;
  });
}
