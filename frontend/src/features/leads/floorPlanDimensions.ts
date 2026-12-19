import type { FurnitureCount } from "./planFurniture";

/** The text geometry is in page coordinates, with the origin at the top left. */
export interface PlanText { text: string; x: number; y: number; width: number; height: number }
export interface PlanDimension { label: string; length: number; width: number; source: string; page: number; furniture?: FurnitureCount[] }

const magnitude = String.raw`\d{1,5}(?:\.\d{1,6})?`;
const feet = String.raw`(?:'|ft\.?|feet|foot)`;
const inches = String.raw`(?:"|inches|inch|in\.?)`;
const metric = String.raw`(?:millimet(?:re|er)s?|centimet(?:re|er)s?|met(?:re|er)s?|mm|cm|m)`;
const unit = "(?:" + feet + "|" + inches + "|" + metric + ")";
const inchAmount = String.raw`(?:(?:\d{1,2} )?\d{1,2}\/\d{1,2}|${magnitude})`;
const side = "(" + magnitude + ")(?: ?(" + unit + ")(?: ?-? ?(" + inchAmount + ") ?" + inches + ")?)?";
const pair = new RegExp("(?<![\\d.])" + side + " ?(?:x|×|by) ?" + side, "i");
const unitNote = new RegExp(String.raw`\b(?:dimensions?|measurements?|units?|sizes?) (?:are |is )?(?:given |shown |marked )?(?:in )?` + "(" + feet + "|" + metric + "|inches|inch)(?![a-z])", "i");

function factor(unit: string) {
  if (/^(?:mm|milli)/i.test(unit)) return 1 / 304.8;
  if (/^(?:cm|centi)/i.test(unit)) return 1 / 30.48;
  if (/^m/i.test(unit)) return 1 / 0.3048;
  if (/^(?:in|")/i.test(unit)) return 1 / 12;
  return 1;
}

function inFeet(amount: string, explicit: string | undefined, extra: string | undefined, common: number) {
  const scale = explicit ? factor(explicit) : common;
  let additional = Number(extra ?? 0);
  if (extra?.includes("/")) {
    const [denominator, numerator, whole = 0] = extra.split(/[ /]/).reverse().map(Number);
    if (!numerator || numerator >= denominator || ![2, 4, 8, 16, 32, 64].includes(denominator)) return null;
    additional = whole + numerator / denominator;
  }
  if (extra && (scale !== 1 || amount.includes(".") || additional >= 12)) return null;
  const result = Math.round((Number(amount) * scale + additional / 12) * 1e6) / 1e6;
  return result > 0 ? result : null;
}

// Keep the printed name for the reviewer. A dimension beside a door, furniture or a title block
// is not a room measurement, even if it is formatted exactly like one.
const names = [
  /^(?:(?:m|master|guest|kids?|childrens?|parents?|main|primary) )?(?:bed ?room|bed|br)(?: ?\d{1,2})?(?: (?:bath(?:room)?|toilet|balcony))?$/,
  /^(?:living(?: (?:and )?(?:dining|sleeping))?|dining|lounge|drawing|family|tv|store|study|utility|pooja|puja|prayer|guest|wash|dressing|custom)(?: (?:room|hall|area|unit))?$/,
  /^(?:(?:attached|common|master|guest|kids?|powder) )?(?:bath ?room|bath|toilet|wc|wash ?room|balcony|powder room)(?: ?\d{1,2})?$/,
  /^(?:kitchen|kitchenette|open kitchen|kitchen utility|hall|home office(?: study)?|study room|office|foyer(?: entrance)?|entrance|balcony utility|utility balcony|terrace|sit out|passage|corridor|verandah?|pantry|studio|room)(?: ?\d{1,2})?$/
];

function roomLabel(raw: string) {
  const label = raw.replace(/[ :,(]+$/, "").trim();
  const key = label.toLowerCase().replace(/^m\./, "m ").replace(/[.']/g, "").replace(/&/g, " and ").replace(/[ /#-]+/g, " ");
  return names.some(pattern => pattern.test(key)) ? label : null;
}

const midY = (block: PlanText) => block.y + block.height / 2;
const midX = (block: PlanText) => block.x + block.width / 2;

// PDF text runs and OCR words may arrive out of order. Join only neighbouring text, not a whole
// horizontal band of the drawing, as that would combine rooms from separate columns.
function phrases(blocks: readonly PlanText[]) {
  const words = blocks.slice(0, 6000).filter(b => b.text.length <= 256 && b.width > 0 && b.height > 0 &&
    [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.text.trim())
    .map(b => ({ ...b, text: b.text.replace(/[‘’′]/g, "'").replace(/[“”″]/g, '"')
      // NFKC alone collapses 8½ to 81⁄2. Separate mixed inches before normalizing.
      .replace(/[¼½¾⅛⅜⅝⅞]/g, " $&").normalize("NFKC").replace(/⁄/g, "/").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim() }))
    .sort((a, b) => midY(a) - midY(b));
  const lines: PlanText[][] = [];
  for (const word of words) {
    const row = lines.at(-1);
    if (row && midY(word) - midY(row[0]) < 0.42 * Math.max(word.height, row[0].height)) row.push(word);
    else lines.push([word]);
  }
  const result: PlanText[] = [];
  for (const row of lines) {
    let previous: PlanText | undefined;
    for (const word of row.sort((a, b) => a.x - b.x)) {
      const gap = previous ? word.x - previous.x - previous.width : Infinity;
      const newRoom = previous && pair.test(previous.text) && (roomLabel(word.text) || pair.test(word.text));
      if (previous && !newRoom && gap <= 1.8 * Math.max(previous.height, word.height) &&
          previous.text.length + word.text.length < 256) {
        previous.width = Math.max(previous.width, word.x + word.width - previous.x);
        previous.text += " " + word.text;
      } else {
        previous = { ...word };
        result.push(previous);
      }
    }
  }
  return result;
}

function distance(a: PlanText, b: PlanText) {
  const scale = Math.max(a.height, b.height);
  const dy = Math.abs(midY(a) - midY(b)) / scale;
  const dx = Math.min(Math.abs(midX(a) - midX(b)), Math.abs(a.x - b.x)) / scale;
  if (dy < 0.5 || dy > 2.8 || dx > 1.8) return Infinity;
  return Math.hypot(dx, dy);
}

// A size must have one clear nearest label, and also be that label's unique nearest size.
function nearest<T extends PlanText>(point: PlanText, candidates: T[]) {
  let best: T | undefined;
  let first = Infinity, second = Infinity;
  for (const candidate of candidates) {
    const score = distance(point, candidate);
    if (score < first) {
      second = first;
      first = score;
      best = candidate;
    } else second = Math.min(second, score);
  }
  return second - first > 0.4 ? best : undefined;
}

export function parsePlanLayout(blocks: readonly PlanText[], page: number) {
  const lines = phrases(blocks);
  const notes = new Map<number, string>();
  for (const line of lines) {
    const match = unitNote.exec(line.text.replace(/ *[:=-] */g, " "));
    if (match) notes.set(factor(match[1]), match[1]);
  }
  const sheet = notes.size === 1 ? [...notes.values()][0] : undefined;
  const labels: PlanText[] = [];
  const sizes: Array<PlanText & { value: Omit<PlanDimension, "label"> }> = [];
  const found = new Map<PlanText, PlanDimension>();
  for (const line of lines) {
    const match = pair.exec(line.text);
    if (!match) {
      const name = roomLabel(line.text);
      if (name) {
        line.text = name;
        labels.push(line);
      }
      continue;
    }
    const [printed, first, firstUnit, firstInches, second, secondUnit, secondInches] = match;
    const commonUnit = firstUnit || secondUnit || sheet;
    if (!commonUnit) continue;
    const source = firstUnit || secondUnit ? printed : printed + " " + commonUnit;
    const common = factor(commonUnit);
    const length = inFeet(first, firstUnit, firstInches, common);
    const width = inFeet(second, secondUnit, secondInches, common);
    if (!length || !width) continue;
    const before = line.text.slice(0, match.index).replace(/ - $/, "").trim();
    const after = line.text.slice(match.index + printed.length).trim();
    const value = { source, length, width, page };
    if ((!before && !after) || (before === "(" && after === ")")) sizes.push({ ...line, value });
    else {
      const label = roomLabel(before);
      if (label && (!after || (before.endsWith("(") && after === ")"))) found.set(line, { label, ...value });
    }
  }
  if (labels.length <= 300 && sizes.length <= 300) {
    for (const label of labels) {
      const size = nearest(label, sizes);
      if (size && nearest(size, labels) === label) found.set(label, { label: label.text, ...size.value });
    }
  }
  const rooms = lines.flatMap(anchor => {
    const dimension = found.get(anchor);
    return dimension ? [{ dimension, anchor }] : [];
  });
  return { rooms, notes: lines.filter(line => !found.has(line)) };
}

export function parsePlanDimensions(blocks: readonly PlanText[], page: number): PlanDimension[] {
  return parsePlanLayout(blocks, page).rooms.map(room => room.dimension);
}
