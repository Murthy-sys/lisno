import type { EstimateBrief, EstimateBriefFields } from "../contracts/estimate-brief.js";
import type { ClaudeDraftInputs } from "../contracts/estimate-claude.js";
import type { EstimateDraftEligibility } from "../contracts/estimate-draft-eligibility.js";
import { LEAD_BUDGET_BANDS } from "../contracts/project-initiation.js";
import { isKnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { roomCategoryForType } from "../domain/estimate-room-options.js";
import { roomGeometry } from "../domain/room-measurements.js";
import { ApiError } from "../middleware/errors.js";

type Row = Record<string, any>;
const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
export const unsafeDraftText = /[₹$@<>={}\\]|https?:|www\.|\d{4}|\d[./-]\d|\b(?:inr|rupees?|tax|gst|paise|cost|price|rate|discount|markup|margin|paid|phone|mobile|address|email|client|instruction|ignore|prompt|override|password|credentials?|token|secret|system|assistant|developer|publish|submit|approve|approved|transfer|execute|delete|tool|url|api|date|deadline|today|tomorrow|days?|weeks?|months?)\b/iu;

// Free-form prose can contain personal details and unrelated instructions. Share only
// complete, recognized design phrases, never raw notes or partially stripped negations.
const terms = new Set((`
a an the is it for with without and of at on in to by below above near around between each all any every
no none not avoid do dont exclude excluding only include including need needs want wants required requested
prefer prefers preferred use using add keep retain existing new remove replace repair provide install
simple clean modern contemporary classic traditional minimal minimalist neutral warm cool natural bright light dark
white cream blue green red black brown beige grey gray ivory oak wood wooden finish finishes matte matt glossy
paint painting texture textured wallpaper walls wall ceiling ceilings false gypsum pop cove floor flooring tiles tile
living room rooms dining bedroom master kids children study office balcony kitchen bathroom foyer utility hall
accent pendant recessed spot ambient task led strip lighting lights fan fans switch switches socket sockets
electrical wiring point points fixture fixtures plumbing civil waterproofing fixtures fitting fittings
modular cabinets cabinet shutters shutter storage shelves shelf loft wardrobe wardrobes sliding hinged doors door
window windows curtain curtains blinds panels panel tv unit units wall-mounted counter countertop sink tap
drawers drawer soft close hardware laminate laminates glass mirror marble granite stone quartz plywood metal
bed beds sofa chair chairs table desk seating furniture carpentry design space open closed small large full
high height tall low compact durable premium functional signature standard economical sustainable washable
`).trim().split(/\s+/u));
const permitted = ["requirements", "designBrief", "preferences", "inclusions", "exclusions", "constraints"] as const;
function safeBrief(fields: Partial<EstimateBriefFields> | undefined, privateWords: Set<string>) {
  const result: Partial<EstimateBriefFields> = {};
  for (const key of permitted) {
    const text = fields?.[key];
    if (typeof text !== "string" || text.length > 4000) continue;
    const safe = text.split(/[.\n;]+/u).map(value => value.trim().toLowerCase()).filter(value =>
      value && value.length <= 500 && !unsafeDraftText.test(value) &&
      value.split(/[\s,]+/u).every(word => terms.has(word) && !privateWords.has(word)));
    if (safe.length) result[key] = safe.join(". ");
  }
  return result;
}

function measured(room: Row): ClaudeDraftInputs["rooms"][number]["measurements"] {
  const empty = { length: null, width: null, height: null, openings: [] };
  if (roomGeometry(room).error) return empty;
  return { length: positive(room.length), width: positive(room.width), height: positive(room.height),
    openings: (room.openings ?? []).map(({ kind, width, height, count }: Row) => ({ kind, width, height, count })) };
}

export function prepareClaudeDraft({ estimate, lead, brief }: { estimate: Row; lead: Row; brief: EstimateBrief },
  eligibility: EstimateDraftEligibility): ClaudeDraftInputs {
  if (brief.estimateId !== (estimate._id ?? estimate.id) || brief.estimateVersion !== estimate.version ||
      estimate.leadId !== (lead._id ?? lead.id) || estimate.ownerId !== lead.ownerId)
    throw new ApiError(409, "DRAFT_INPUTS_CHANGED", "Refresh the current estimate and brief.");
  const privateWords = new Set([lead.clientName, lead.referredByName, brief.updatedBy]
    .flatMap(value => typeof value === "string" ? value.toLowerCase().split(/\s+/u) : []));
  const blocked = [lead.clientName, lead.projectName, lead.location, lead.siteAddress, lead.clientEmail,
    lead.clientMobile, lead.builder, lead.referredByName].filter(value => typeof value === "string" && value.trim().length > 2);
  const safeLabel = (value: string) => !!value.trim() && !unsafeDraftText.test(value) &&
    !blocked.some(privateValue => value.toLowerCase().includes(privateValue.toLowerCase()));
  const facts = new Map(brief.rooms.map(room => [room.roomId, room]));
  const rooms = (estimate.rooms as Row[]).map(room => ({ roomId: room.id, type: roomCategoryForType(room.typeId) ?? "custom",
    measurements: measured(room), brief: safeBrief(facts.get(room.id), privateWords) }));
  const roomIds = new Set(rooms.map(room => room.roomId));
  if (roomIds.size !== rooms.length) throw new ApiError(409, "DRAFT_ROOMS_INVALID", "Save a unique reference for each room.");
  return { rooms, brief: safeBrief(brief, privateWords),
    budgetBand: brief.budgetBand && LEAD_BUDGET_BANDS.includes(brief.budgetBand) ? brief.budgetBand : null,
    budgetMin: positive(brief.budgetMin), budgetMax: positive(brief.budgetMax), tiers: brief.tiers.filter(isKnowledgeModeTier),
    candidates: eligibility.candidates.filter(item => safeLabel(item.name) && safeLabel(item.unit) &&
      item.roomIds.some(id => roomIds.has(id))).map(item => ({
      mainLineId: item.mainLineId, name: item.name, unit: item.unit, decimalScale: item.decimalScale,
      dimensionsMandatory: item.dimensionsMandatory, roomIds: item.roomIds.filter(id => roomIds.has(id)),
      choices: item.choices.map(({ modeTier, pricingMode }) => ({ modeTier, pricingMode }))
    })) };
}
