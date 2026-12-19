import type { ClaudeDraftOutput, ClaudeDraftSelection, ClaudeDraftSuggestion } from "../contracts/estimate-claude.js";
import type { EstimateDraftEligibility } from "../contracts/estimate-draft-eligibility.js";
import { parseScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { automaticQuantity, linkedItemDimensions, roomGeometry } from "../domain/room-measurements.js";
import { ApiError } from "../middleware/errors.js";

type Row = Record<string, any>;
const key = (roomId: string, mainLineId: string) => JSON.stringify([roomId, mainLineId]);
function invalid(message: string): never {
  throw new ApiError(422, "CLAUDE_SELECTION_INVALID", message);
}

function positiveQuantity(quantity: number, decimalScale: number) {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isInteger(decimalScale) || decimalScale < 0 || decimalScale > 3) return false;
  try {
    return parseScaledDecimal(String(quantity), decimalScale) <= BigInt(Number.MAX_SAFE_INTEGER);
  } catch {
    return false;
  }
}

/** Only selected values are editable. Item identity and UOM come from the reviewed job and current eligibility. */
export function validateClaudeSelections(estimate: Row, eligibility: EstimateDraftEligibility, output: ClaudeDraftOutput,
  selections: ClaudeDraftSelection[]): Array<ClaudeDraftSelection & ClaudeDraftSuggestion> {
  if (!selections.length) invalid("Select at least one suggestion to apply.");
  const items = new Map(eligibility.candidates.map(item => [item.mainLineId, item]));
  const rooms = new Map<string, Row>();
  for (const room of estimate.rooms ?? []) {
    if (!room.id || rooms.has(room.id)) invalid("Save a unique reference for every room before applying suggestions.");
    rooms.set(room.id, room);
  }
  const saved = new Set<string>((estimate.lineItems ?? []).map((line: Row) => key(line.roomId, line.mainLineId ?? line.catalogueId)));
  const selected = new Set<string>();
  return selections.map(({ index, quantity, basis, modeTier, pricingMode }) => {
    const suggestion = Number.isSafeInteger(index) ? output.suggestions[index] : undefined;
    if (!suggestion) invalid("Select an item from the current draft.");
    const { roomId, mainLineId, unit, rationale } = suggestion;
    const identity = key(roomId, mainLineId);
    const room = rooms.get(roomId), item = items.get(mainLineId);
    if (!room || !item || !item.roomIds.includes(roomId) || item.unit !== unit || !unit.trim()) {
      invalid("This room, item or unit has changed. Refresh the draft before applying it.");
    }
    const label = `${item.name} in ${room.label ?? room.name ?? "the selected room"}`;
    if (saved.has(identity)) invalid(`${label} is already saved. Review it in the estimate builder.`);
    if (selected.has(identity)) invalid(`Select ${label} only once.`);
    selected.add(identity);
    if (!item.choices.some(choice => choice.modeTier === modeTier && choice.pricingMode === pricingMode)) {
      invalid(`Choose an available tier and pricing mode for ${label}.`);
    }
    if (!positiveQuantity(quantity, item.decimalScale)) {
      invalid(`Enter a positive quantity for ${label} with no more than ${item.decimalScale} decimal places.`);
    }
    if (basis === "manual") {
      // Provider count suggestions have null quantities. Only a deliberate positive Sales entry is accepted.
      if (item.dimensionsMandatory) invalid(`Enter the required dimensions for ${label} in the estimate builder.`);
    } else {
      if (!["floor", "ceiling", "walls", "perimeter"].includes(basis) || roomGeometry(room).error ||
          automaticQuantity(room, basis, unit, item.decimalScale) !== quantity ||
          item.dimensionsMandatory && !linkedItemDimensions(basis, room)) {
        invalid(`Review the measurement basis and saved dimensions for ${label}.`);
      }
    }
    return { index, roomId, mainLineId, unit, rationale, quantity, basis, modeTier, pricingMode };
  });
}
