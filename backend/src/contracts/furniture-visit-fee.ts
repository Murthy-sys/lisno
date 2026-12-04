export const FURNITURE_VISIT_FEE_LINE_ID = "lisno-furniture-measurement-visit";
export const FURNITURE_VISIT_FEE_PAISE = 300_000;
export const FURNITURE_VISIT_FEE_LABEL = "Lisno furniture measurement visit";

export interface ClientFurnitureVisitFee {
  feePaise: number;
  actorId: string;
  eventId: string;
  acceptedAt: string;
  sourceReviewRoundId: string;
}

export function isFurnitureVisitFeeLine(line: { id?: unknown; catalogueId?: unknown }) {
  return line.id === FURNITURE_VISIT_FEE_LINE_ID || line.catalogueId === FURNITURE_VISIT_FEE_LINE_ID;
}
