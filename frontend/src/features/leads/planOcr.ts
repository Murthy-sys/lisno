import { createWorker, OEM, PSM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import english from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import { parsePlanLayout, type PlanText } from "./floorPlanDimensions";

type Mark = { x: number; y: number; w: number; h: number; size: number };

// Dark lettering on a CAD drawing can touch coloured furniture and doors. Isolate it and
// discard long connected strokes (walls and hatching) before looking for punctuation.
// Decline dense photos and noisy scans so they use the original image instead.
function lettering({ data, width, height }: ImageData) {
  const count = width * height;
  const ink = new Uint8Array(count);
  let dark = 0;
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    if (Math.max(data[i], data[i + 1], data[i + 2]) <= 130) {
      ink[p] = 1;
      dark++;
    } else data[i] = data[i + 1] = data[i + 2] = 255;
  }
  if (dark < 100 || dark > count / 4) return;
  const pending = new Uint32Array(dark);
  const marks: Mark[] = [];
  const maxSize = Math.max(60, Math.max(width, height) / 24);
  for (let p = 0; p < count; p++) {
    if (!ink[p]) continue;
    ink[p] = 0;
    pending[0] = p;
    let size = 1, left = width, top = height, right = 0, bottom = 0;
    for (let j = 0; j < size; j++) {
      const pixel = pending[j], x = pixel % width, y = Math.floor(pixel / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let row = pixel - width; row <= pixel + width; row += width) {
        for (let next = x ? row - 1 : row; next <= (x + 1 < width ? row + 1 : row); next++) {
          if (!ink[next]) continue;
          ink[next] = 0;
          pending[size++] = next;
        }
      }
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (w > maxSize || h > maxSize || w > 6 * h || h > 10 * w || size < 3) {
      for (let j = 0; j < size; j++) data.fill(255, pending[j] * 4, pending[j] * 4 + 3);
    } else {
      marks.push({ x: left, y: top, w, h, size });
      if (marks.length > 6000) return;
    }
  }
  return marks;
}

// OCR often merges ½ with the preceding digit. Only separate an actual raised one,
// diagonal stroke, lowered two (flat base) and double prime. Never turn OCR results
// like "42" or "%" into a guessed fraction.
function halfInches(image: ImageData, marks: Mark[]) {
  const { data, width } = image;
  const dark = (x: number, y: number) => data[(x + width * y) * 4] < 150;
  const halves: PlanText[] = [];
  for (const { x, y, w, h, size } of marks) {
    if (h < 10 || w < 0.35 * h || w > 0.95 * h || size > 0.32 * w * h) continue;
    if (!dark(x + w - 2, y + 1) || !dark(x + 1, y + h - 2)) continue;
    const one = marks.find(m => m.x <= x && m.x + m.w >= x && Math.abs(m.y - y) < 0.12 * h &&
      m.h > 0.4 * h && m.h < 0.7 * h && m.w < 0.6 * m.h);
    if (!one || !dark(one.x + one.w - 2, one.y + one.h - 2)) continue;
    const two = marks.find(m => m.x <= x + w && m.x + m.w >= x + w && m.h > 0.4 * h && m.h < 0.7 * h &&
      Math.abs(m.y + m.h - y - h) < 0.12 * h && m.w > 0.6 * m.h && m.w < m.h);
    if (!two || !dark(two.x + 1, two.y + two.h - 2) || !dark(two.x + two.w - 2, two.y + two.h - 2)) continue;
    // A two has an open lower-right side above its baseline, unlike an eight or a four.
    if (dark(two.x + two.w - 2, two.y + Math.floor(two.h * 0.72))) continue;
    const end = two.x + two.w;
    const quotes = marks.filter(m => m.x >= end && m.x < end + 0.6 * h && Math.abs(m.y - y) < 0.15 * h &&
      m.h > 0.2 * h && m.h < 0.45 * h && m.w < 0.65 * m.h);
    if (quotes.length !== 2) continue;
    const right = Math.max(...quotes.map(m => m.x + m.w));
    for (let row = y; row < y + h; row++) data.fill(255, (row * width + one.x) * 4, (row * width + right) * 4);
    halves.push({ text: '½"', x: one.x, y, width: right - one.x, height: h });
  }
  return halves;
}

// Recover a missed foot mark only when its stroke and the following dash are visible.
function restorePrime(word: PlanText, marks: Mark[]) {
  if (!/^\d{1,2}-\d{1,2}"?$/.test(word.text)) return;
  const { x, y, width, height: h } = word;
  const prime = marks.find(m => m.x > x + 0.4 * h && m.x < x + width - h && Math.abs(m.y - y) < 0.15 * h &&
    m.h > 0.2 * h && m.h < 0.45 * h && m.w < 0.65 * m.h);
  if (prime && marks.some(m => m.x >= prime.x + prime.w && m.x < prime.x + 0.45 * h &&
      m.y > y + 0.4 * h && m.y < y + 0.7 * h && m.w > 2 * m.h)) {
    word.text = word.text.replace("-", "'-");
  }
}


// Use only assets served by this app. No runtime CDN requests, image upload or persistent OCR cache.
export async function createPlanOcr(signal: AbortSignal) {
  signal.throwIfAborted();
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    langPath: english.slice(0, english.lastIndexOf("/")),
    workerPath, workerBlobURL: false, cacheMethod: "none",
    // Tesseract identifies a single bundled core by its final .js suffix.
    corePath: corePath.split("?")[0],
    errorHandler: () => { /* Failed jobs are handled by the reader. */ }
  });
  async function recognize(canvas: HTMLCanvasElement) {
    signal.throwIfAborted();
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    const words: PlanText[] = [];
    for (const block of data.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          for (const { text, bbox } of line.words) {
            words.push({ text, x: bbox.x0, y: bbox.y0, width: bbox.x1 - bbox.x0, height: bbox.y1 - bbox.y0 });
          }
        }
      }
    }
    return words;
  }
  const close = () => { void worker.terminate(); };
  try {
    signal.throwIfAborted();
    signal.addEventListener("abort", close, { once: true });
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: "300" });
    return {
      close() {
        signal.removeEventListener("abort", close);
        close();
      },
      async read(canvas: HTMLCanvasElement, page: number) {
        signal.throwIfAborted();
        const { width, height } = canvas;
        const image = canvas.getContext("2d")?.getImageData?.(0, 0, width, height);
        const marks = image && lettering(image);
        if (image && marks?.length) {
          const clean = document.createElement("canvas");
          try {
            clean.width = width;
            clean.height = height;
            const context = clean.getContext("2d");
            if (context) {
              const halves = halfInches(image, marks);
              context.putImageData(image, 0, 0);
              const words = await recognize(clean);
              for (const word of words) restorePrime(word, marks);
              const found = parsePlanLayout([...words, ...halves], page);
              if (found.rooms.length) return found;
            }
          } finally { clean.width = clean.height = 0; }
        }
        // Preserve the original recognition path for coloured or low-contrast lettering.
        return parsePlanLayout(await recognize(canvas), page);
      }
    };
  } catch (error) {
    signal.removeEventListener("abort", close);
    close();
    throw error;
  }
}
