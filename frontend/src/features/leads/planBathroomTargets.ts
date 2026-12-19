import { roomCategoryForType, type EstimateRoomDefinition } from "../../../../shared/estimation/estimateRoomOptions";

type TargetResult = { definitions: EstimateRoomDefinition[]; matches: Map<number, string> };

export function planBathroomDefinition(typeId: string): EstimateRoomDefinition | undefined {
  if (!typeId?.startsWith("plan_bath_") || roomCategoryForType(typeId) !== "bathroom") return;
  return { typeId, label: "Toilet " + typeId.slice("plan_bath_".length), group: "Bathrooms", sqft: 0 };
}

const normalized = (label: string) => label.toLowerCase().replace(/[\s.]+/g, "");

export function isGenericPlanBathroom(label: string): boolean {
  return /^(toilet|bathroom)$/.test(normalized(label));
}

const bathroomLabel = (label: string) => /toilet|bath|washroom|powderroom/.test(normalized(label)) ||
  /(?:^|[^a-z])w[.\s]*c(?:[^a-z]|$)/i.test(label);

// A repeated generic label identifies a place in drawing order, not its
// relationship to a bedroom. Never reconcile a partial set by position.
export function planBathroomTargets(
  dimensions: readonly { label: string; page: number }[],
  rooms: readonly { id: string; typeId: string; label: string }[]
): TargetResult {
  const none: TargetResult = { definitions: [], matches: new Map() };
  const measured = dimensions.flatMap(({ label, page }, index) => bathroomLabel(label) ? [{ index, label, page }] : []);
  const first = measured[0];
  if (!first || !isGenericPlanBathroom(first.label) ||
      measured.some(item => item.page !== first.page || normalized(item.label) !== normalized(first.label))) return none;

  const existing = rooms.filter(room => roomCategoryForType(room.typeId) === "bathroom" ||
    room.typeId?.startsWith("plan_bath_") || bathroomLabel(room.label));
  if (existing.length && existing.length !== measured.length) return none;

  const definitions: EstimateRoomDefinition[] = [];
  const matches = new Map<number, string>();
  for (const [offset, item] of measured.entries()) {
    const target = planBathroomDefinition("plan_bath_" + (offset + 1));
    if (!target) return none;
    if (existing.length) {
      const room = existing.find(room => room.typeId === target.typeId);
      if (!room?.id || room.label !== target.label || rooms.some(other => other !== room && other.id === room.id)) return none;
      matches.set(item.index, "room-" + room.id);
    } else {
      definitions.push(target);
      matches.set(item.index, "add-" + target.typeId);
    }
  }
  return { definitions, matches };
}
