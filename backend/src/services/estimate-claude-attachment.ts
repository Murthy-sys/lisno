import sharp from "sharp";
import type { LeadFloorPlanSummary } from "../contracts/project-initiation.js";
import { ApiError } from "../middleware/errors.js";
import type { PublicUser } from "./auth.service.js";
import type { LeadFloorPlanService } from "./lead-floor-plan.service.js";

const maxBytes = 10 * 1024 * 1024;
const side = 512;
const grid = 64;
const unsafe = "A safe wall outline could not be isolated. Continue with the text brief only.";
const images = new WeakMap<ClaudePlanAttachment, string>();
export interface ClaudePlanAttachment { readonly kind: "wall-outline" }
export function claudeAttachmentData(handle: ClaudePlanAttachment) {
  const data = images.get(handle);
  if (!data) throw new ApiError(409, "DRAFT_PLAN_CHANGED", "Review the current floor plan before continuing.");
  return data;
}

type Segment = { axis: number; start: number; end: number };
// Retain only long horizontal and vertical runs, quantized to a coarse grid. No source
// image, embedded text, filename, EXIF data or copied raster pixels leave this process.
function segments(gray: Buffer, vertical: boolean) {
  const lines: Segment[] = [];
  const coarse = (value: number) => Math.min(grid - 1, Math.round(value * grid / side));
  for (let y = 0; y < side; y++) {
    let start = 0;
    for (let x = 0; x <= side; x++) {
      if (x !== side && gray[vertical ? x * side + y : y * side + x] < 160) continue;
      if (x - start >= side / 6) {
        const line = { axis: coarse(y), start: coarse(start), end: coarse(x) };
        if (!lines.some(prev => Math.abs(prev.axis - line.axis) <= 1 && Math.abs(prev.start - line.start) <= 1 &&
          Math.abs(prev.end - line.end) <= 1)) lines.push(line);
        if (lines.length > 32) return [];
      }
      start = x + 1;
    }
  }
  return lines;
}

async function outline(bytes: Buffer, mime: string) {
  const source = sharp(bytes, { limitInputPixels: 24_000_000, failOn: "error", pages: 1 });
  const metadata = await source.metadata();
  if (mime !== "image/" + metadata.format || !metadata.width || !metadata.height || (metadata.pages ?? 1) !== 1) return;
  const pixels = await source.autoOrient().flatten({ background: "#ffffff" })
    .resize(side, side, { fit: "contain", background: "#ffffff" }).greyscale().raw().toBuffer();
  const horizontal = segments(pixels, false), vertical = segments(pixels, true);
  const touches = (a: Segment, b: Segment) => a.axis >= b.start - 1 && a.axis <= b.end + 1 && b.axis >= a.start - 1 && b.axis <= a.end + 1;
  const connected = (a: Segment[], b: Segment[]) => a.filter(line => b.filter(other => touches(line, other)).length >= 2);
  const rows = connected(horizontal, vertical), columns = connected(vertical, horizontal);
  if (rows.length < 2 || columns.length < 2) return;
  const data = Buffer.alloc(grid * grid, 255);
  for (const line of rows) for (let x = line.start; x <= line.end; x++) data[line.axis * grid + x] = 0;
  for (const line of columns) for (let y = line.start; y <= line.end; y++) data[y * grid + line.axis] = 0;
  const ink = data.filter(value => !value).length;
  if (ink < 48 || ink > grid * grid / 5) return;
  return sharp(data, { raw: { width: grid, height: grid, channels: 1 } }).resize(384, 384, { kernel: "nearest" }).png().toBuffer();
}

/** Called only after explicit floor-plan opt-in and a current generation fingerprint check. */
export async function prepareClaudeAttachment(actor: PublicUser, leadId: string, plan: LeadFloorPlanSummary,
  service: Pick<LeadFloorPlanService, "open">): Promise<{ attachment?: ClaudePlanAttachment; reason?: string }> {
  if (actor.role !== "estimator_sales") throw new ApiError(403, "FORBIDDEN", "Only Sales can include the floor plan.");
  const current = await service.open(actor, leadId);
  try {
    if (current.uploadedAt !== plan.uploadedAt || current.sizeBytes !== plan.sizeBytes ||
        current.mimeType !== plan.mimeType || current.fileName !== plan.fileName)
      throw new ApiError(409, "DRAFT_PLAN_CHANGED", "The floor plan changed. Review the new file first.");
    if (current.mimeType === "application/pdf")
      return { reason: "PDF labels cannot be safely removed here. Continue with the text brief only." };
    if (!["image/jpeg", "image/png"].includes(current.mimeType) || !Number.isSafeInteger(current.sizeBytes) ||
        current.sizeBytes < 1 || current.sizeBytes > maxBytes) return { reason: unsafe };
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of current.stream) {
      length += chunk.length;
      if (length > current.sizeBytes) return { reason: unsafe };
      chunks.push(Buffer.from(chunk));
    }
    if (length !== current.sizeBytes) return { reason: unsafe };
    const png = await outline(Buffer.concat(chunks), current.mimeType);
    if (!png) return { reason: unsafe };
    const attachment = { kind: "wall-outline" } as const;
    images.set(attachment, png.toString("base64"));
    return { attachment };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return { reason: unsafe };
  } finally { current.stream.destroy(); }
}
