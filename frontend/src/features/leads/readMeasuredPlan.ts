import type { PDFDocumentLoadingTask, PDFPageProxy, RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { parsePlanLayout, type PlanDimension, type PlanText } from "./floorPlanDimensions";
import { detectPlanFurniture } from "./planFurnitureDetection";
import { floorPlanFileError } from "./leadSiteScopePresentation";
import type { createPlanOcr } from "./planOcr";

const MAX_PAGES = 6;
const MAX_ROWS = 150;
const MAX_PIXELS = 5_000_000;
const MAX_EDGE = 3200;
const MAX_SOURCE_PIXELS = 32_000_000;
const MAX_DURATION_MS = 60_000;
type Result = { dimensions: PlanDimension[]; warning?: string };

function renderScale(width: number, height: number) {
  if (!(width > 0 && height > 0 && Number.isFinite(width * height))) throw new Error("Invalid page size");
  return Math.min(3, MAX_EDGE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
}

async function drawImage(file: File, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const image = await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    if (image.width * image.height > MAX_SOURCE_PIXELS) throw new Error("Image too large");
    // Upscaling an already readable scan can make OCR discard large room labels.
    const scale = Math.min(renderScale(image.width, image.height), Math.max(1, 1200 / Math.max(image.width, image.height)));
    canvas.width = Math.ceil(image.width * scale);
    canvas.height = Math.ceil(image.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot read the image");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    image.close();
  }
}

async function drawPage(page: PDFPageProxy, canvas: HTMLCanvasElement, signal: AbortSignal) {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: renderScale(width, height) });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const canvasContext = canvas.getContext("2d");
  if (!canvasContext) throw new Error("Cannot read this page");
  const task: RenderTask = page.render({ canvasContext, viewport });
  const cancel = () => task.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try { await task.promise; } finally { signal.removeEventListener("abort", cancel); }
}

export async function readMeasuredPlan(file: File, signal: AbortSignal, progress: (message: string) => void): Promise<Result> {
  signal.throwIfAborted();
  const fileError = floorPlanFileError(file);
  if (fileError) return { dimensions: [], warning: fileError };
  const dimensions: PlanDimension[] = [];
  const warnings: string[] = [];
  const timer = new AbortController();
  const reading = AbortSignal.any([signal, timer.signal]);
  const timeout = setTimeout(() => timer.abort(), MAX_DURATION_MS);
  let loading: PDFDocumentLoadingTask | undefined;
  let ocr: Awaited<ReturnType<typeof createPlanOcr>> | undefined;

  async function scan(number: number, page?: PDFPageProxy, embedded?: ReturnType<typeof parsePlanLayout>, needsOcr = true) {
    reading.throwIfAborted();
    progress(page ? `Reading the drawing on page ${number}…` : "Reading measurements from the image…");
    const canvas = document.createElement("canvas");
    try {
      if (page) await drawPage(page, canvas, reading);
      else await drawImage(file, canvas, reading);
      reading.throwIfAborted();
      const scanned = needsOcr
        ? await (ocr ??= await (await import("./planOcr")).createPlanOcr(reading)).read(canvas, number)
        : { rooms: [], notes: [] };
      reading.throwIfAborted();
      // Embedded PDF text is in page coordinates. Match the original artwork
      // against one combined set of anchors in canvas coordinates.
      const viewport = page?.getViewport({ scale: 1 });
      const sx = viewport ? canvas.width / viewport.width : 1, sy = viewport ? canvas.height / viewport.height : 1;
      const scale = (word: PlanText) => ({ ...word, x: word.x * sx, y: word.y * sy, width: word.width * sx, height: word.height * sy });
      const native = (embedded?.rooms ?? []).map(room => ({ ...room, anchor: scale(room.anchor) }));
      const key = (item: PlanDimension) => item.label.toLowerCase().replace(/[^a-z0-9]/g, "");
      const known = new Set(native.map(room => key(room.dimension)));
      const extra = scanned.rooms.filter(room => !known.has(key(room.dimension)));
      dimensions.push(...extra.map(room => room.dimension));
      const rooms = [...native, ...extra];
      if (!rooms.length) return;
      progress("Looking for furniture symbols…");
      const artwork = canvas.getContext("2d")?.getImageData?.(0, 0, canvas.width, canvas.height);
      // Do not double count text printed both in an image and as embedded text.
      detectPlanFurniture(rooms, scanned.notes, artwork, embedded?.notes.map(scale));
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  async function read() {
    if (!/\.pdf$/i.test(file.name)) return scan(1);
    progress("Reading floor plan…");
    const [pdfjs, data] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), file.arrayBuffer()]);
    reading.throwIfAborted();
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    loading = pdfjs.getDocument({ data, isEvalSupported: false, maxImageSize: MAX_SOURCE_PIXELS });
    const pdf = await loading.promise;
    const count = Math.min(pdf.numPages, MAX_PAGES);
    if (pdf.numPages > count) warnings.push(`Only the first ${count} pages were checked.`);
    for (let number = 1; number <= count && dimensions.length <= MAX_ROWS; number++) {
      reading.throwIfAborted();
      progress(`Checking floor plan page ${number} of ${count}…`);
      let page: PDFPageProxy | undefined;
      try {
        page = await pdf.getPage(number);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        reading.throwIfAborted();
        const blocks: PlanText[] = [];
        for (const item of content.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          // Convert each baseline into a top-left bounding box in the rotated page's coordinates.
          const [a, b, c, d, x, y] = pdfjs.Util.transform(viewport.transform, item.transform);
          if (a <= 0 || Math.abs(b) > a * 0.15) continue;
          const height = Math.hypot(c, d);
          blocks.push({ text: item.str, x, y: y - height, width: item.width * viewport.userUnit, height });
        }
        const found = parsePlanLayout(blocks, number);
        if (!found.rooms.length) {
          await scan(number, page);
        } else {
          dimensions.push(...found.rooms.map(room => room.dimension));
          // A scanned plan may have a few room annotations added as selectable text.
          const ops = await page.getOperatorList();
          const hasDrawing = ops.fnArray.some((op, i) => {
            const args = ops.argsArray[i];
            if (op === pdfjs.OPS.paintImageXObject) return args[1] * args[2] >= 250_000;
            if (op === pdfjs.OPS.paintInlineImageXObject) return args[0].width * args[0].height >= 250_000;
            return false;
          });
          const hasVectors = ops.fnArray.includes(pdfjs.OPS.constructPath);
          if (hasDrawing || hasVectors) await scan(number, page, found, hasDrawing);
          else detectPlanFurniture(found.rooms, found.notes);
        }
      } catch {
        reading.throwIfAborted();
        warnings.push(`Page ${number} could not be read.`);
      } finally { page?.cleanup(); }
    }
  }

  // Do not let a stalled decoder or worker prevent manual entry.
  let cancel: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(reading.reason);
    reading.addEventListener("abort", cancel, { once: true });
  });
  try {
    await Promise.race([read(), interrupted]);
  } catch {
    signal.throwIfAborted();
    warnings.push(timer.signal.aborted ? "Reading timed out. Check the remaining rooms manually." :
      "The plan could not be read. Enter the room measurements manually.");
  } finally {
    clearTimeout(timeout);
    reading.removeEventListener("abort", cancel!);
    ocr?.close();
    void loading?.destroy().catch(() => {});
  }
  if (dimensions.length > MAX_ROWS) {
    dimensions.length = MAX_ROWS;
    warnings.push(`Only the first ${MAX_ROWS} measurements are shown. Check the remaining rooms manually.`);
  }
  if (!dimensions.length && !warnings.length) warnings.push("No labelled room sizes found. Enter measurements manually.");
  return { dimensions, warning: warnings.join(" ") || undefined };
}
