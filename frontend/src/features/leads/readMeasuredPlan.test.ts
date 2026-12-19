import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readMeasuredPlan } from "./readMeasuredPlan";

const { getDocument, createWorker } = vi.hoisted(() => ({ getDocument: vi.fn(), createWorker: vi.fn() }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" }, getDocument,
  OPS: { paintImageXObject: 85, paintInlineImageXObject: 86 },
  Util: { transform: (_viewport: number[], matrix: number[]) => matrix }
}));
vi.mock("tesseract.js", () => ({ createWorker, PSM: { SPARSE_TEXT: "11" }, OEM: { LSTM_ONLY: 1 } }));

function fixture(name: string) {
  const file = new File(["fixture"], name);
  Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(10) });
  return file;
}

const terminate = vi.fn();
const setParameters = vi.fn();
const drawImage = vi.fn();
const closeBitmap = vi.fn();
const destroy = vi.fn(async () => {});
const createBitmap = vi.fn(async () => ({ width: 3600, height: 2900, close: closeBitmap }));
const recognize = vi.fn(async () => {
  const words = ["Kitchen", "10", "x", "8ft"].map((text, i) =>
    ({ text, bbox: { x0: 55 * i, x1: 55 * i + 46, y0: 130, y1: 144 } }));
  return { data: { blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } };
});
const render = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));

function pdf(pages: string[][], hybrid = false) {
  const getPage = vi.fn(async (index: number) => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 660 * scale, height: 880 * scale, userUnit: 1 }),
    getOperatorList: async () => hybrid ? { fnArray: [85], argsArray: [["plan", 1000, 720]] } : { fnArray: [], argsArray: [] },
    getTextContent: async () => ({
      items: pages[index - 1].map((str, i) => ({ str, transform: [14, 0, 0, -14, 20, 60 * i], width: 190 }))
    }),
    render,
    cleanup: vi.fn()
  }));
  getDocument.mockReturnValue({ promise: Promise.resolve({ getPage, numPages: pages.length }), destroy });
  return getPage;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("createImageBitmap", createBitmap);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2]))));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(), drawImage
  } as unknown as CanvasRenderingContext2D);
  createWorker.mockResolvedValue({ setParameters, recognize, terminate });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("measured plan reader", () => {
  it("reads spatial PDF text across pages and skips recognition when text suffices", async () => {
    pdf([["Bedroom 1   12 x 9 ft"], ["Dimensions in feet", "Kitchen 10 x 8"]]);
    const { dimensions, warning } = await readMeasuredPlan(fixture("Plan.PDF"), new AbortController().signal, vi.fn());
    expect(dimensions).toMatchObject([
      { page: 1, label: "Bedroom 1", length: 12, width: 9 },
      { page: 2, label: "Kitchen", length: 10, width: 8 }
    ]);
    expect(warning).toBeUndefined();
    expect(getDocument).toHaveBeenCalledWith(expect.objectContaining({ isEvalSupported: false }));
    expect(createWorker).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("carries labelled furniture counts with each measured PDF room", async () => {
    pdf([["Dining 11 x 12 ft", "4 x Chairs"], ["Living 12 x 10 ft", "Sofa"]]);
    const { dimensions } = await readMeasuredPlan(fixture("rooms.pdf"), new AbortController().signal, vi.fn());
    expect(dimensions).toMatchObject([
      { label: "Dining", furniture: [{ kind: "chair", quantity: 4 }] },
      { label: "Living", furniture: [{ kind: "sofa", quantity: 1 }] }
    ]);
    expect(createWorker).not.toHaveBeenCalled();
  });

  it("reads mixed pages without replacing an embedded dimension with the OCR copy", async () => {
    pdf([["Bedroom 1 12 x 9 ft"], ["Kitchen 11 x 8 ft"]], true);
    const { dimensions } = await readMeasuredPlan(fixture("hybrid.pdf"), new AbortController().signal, vi.fn());
    expect(dimensions).toMatchObject([
      { page: 1, label: "Bedroom 1" }, { page: 1, label: "Kitchen", length: 10 },
      { page: 2, label: "Kitchen", length: 11 }
    ]);
  });

  it("uses the local OCR engine on scanned pages and leaves readable pages intact", async () => {
    pdf([["Bedroom 1 12 x 9 ft"], [], ["Architect's drawing"]]);
    const { dimensions } = await readMeasuredPlan(fixture("scanned.pdf"), new AbortController().signal, vi.fn());
    expect(dimensions).toMatchObject([{ label: "Bedroom 1" }, { page: 2, label: "Kitchen" }, { page: 3, label: "Kitchen" }]);
    expect(render).toHaveBeenCalledTimes(2);
    expect(createWorker).toHaveBeenCalledOnce();
    expect(terminate).toHaveBeenCalledOnce();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it.each(["plan.jpg", "plan.PNG"])("loads only local assets for %s and disposes image resources", async name => {
    const { dimensions } = await readMeasuredPlan(fixture(name), new AbortController().signal, vi.fn());
    expect(dimensions).toMatchObject([{ page: 1, label: "Kitchen", length: 10, width: 8 }]);
    const [languages, , options] = createWorker.mock.calls[0];
    expect(languages).toBe("eng");
    expect(fetch).not.toHaveBeenCalled();
    for (const url of [options.corePath, options.workerPath, options.langPath]) {
      expect(new URL(url, location.href).origin).toBe(location.origin);
    }
    expect(options.corePath).toMatch(/\.js$/);
    expect(closeBitmap).toHaveBeenCalledOnce();
    expect(terminate).toHaveBeenCalledOnce();
  });

  it("keeps an already legible plan at native size so large room labels survive OCR", async () => {
    createBitmap.mockResolvedValueOnce({ width: 1360, height: 1156, close: closeBitmap });
    await readMeasuredPlan(fixture("measured.png"), new AbortController().signal, vi.fn());
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1360, 1156);
    expect(setParameters).toHaveBeenCalledWith(expect.objectContaining({ user_defined_dpi: "300" }));
  });

  it("isolates dark CAD lettering and restores a visible foot mark and half inch beside a coloured line", async () => {
    const width = 180, height = 64;
    createBitmap.mockResolvedValueOnce({ width, height, close: closeBitmap });
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const stroke = (x: number, y: number, w: number, h: number, colour = [0, 0, 0, 255]) => {
      for (let row = y; row < y + h; row++) {
        for (let col = x; col < x + w; col++) data.set(colour, (row * width + col) * 4);
      }
    };
    stroke(0, 1, width, 1); // wall
    stroke(22, 0, 6, height, [70, 183, 221, 255]);
    stroke(23, 30, 2, 5); // prime and dash
    stroke(27, 39, 6, 2);
    stroke(50, 30, 2, 9); // raised one
    stroke(48, 31, 3, 2);
    for (let i = 0; i < 16; i++) stroke(61 - Math.round(i * 9 / 15), 30 + i, 1, 1);
    stroke(61, 37, 7, 1); // lowered two
    for (let i = 0; i < 7; i++) stroke(67 - i, 38 + i, 1, 1);
    stroke(61, 44, 7, 2);
    stroke(70, 30, 2, 5); // double prime
    stroke(74, 30, 2, 5);
    const putImageData = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(), drawImage, getImageData: () => ({ data, width, height }), putImageData
    } as unknown as CanvasRenderingContext2D);
    const words = [
      { text: "Study", bbox: { x0: 12, y0: 6, x1: 65, y1: 22 } },
      { text: "7-5", bbox: { x0: 8, y0: 30, x1: 46, y1: 46 } },
      { text: "X", bbox: { x0: 84, y0: 30, x1: 100, y1: 46 } },
      { text: "8'-0\"", bbox: { x0: 106, y0: 30, x1: 155, y1: 46 } }
    ];
    recognize.mockResolvedValueOnce({ data: { blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } });
    const { dimensions } = await readMeasuredPlan(fixture("drawing.png"), new AbortController().signal, vi.fn());
    expect(dimensions).toMatchObject([{ label: "Study", length: 7.458333, width: 8 }]);
    expect(putImageData).toHaveBeenCalledOnce();
    expect(data[(width * 12 + 24) * 4]).toBe(255);
    expect(recognize).toHaveBeenCalledOnce();
  });

  it("retries the original image when filtering obscures the lettering", async () => {
    const data = new Uint8ClampedArray(64 * 64 * 4).fill(255);
    for (let i = 0; i < 12; i++) data.fill(0, i * 64 * 4, (i * 64 + 12) * 4);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(), drawImage, getImageData: () => ({ width: 64, height: 64, data }), putImageData: vi.fn()
    } as unknown as CanvasRenderingContext2D);
    recognize.mockResolvedValueOnce({ data: { blocks: [] } });
    const { dimensions } = await readMeasuredPlan(fixture("blueprint.png"), new AbortController().signal, vi.fn());
    expect(recognize).toHaveBeenCalledTimes(2);
    expect(dimensions).toMatchObject([{ label: "Kitchen", length: 10, width: 8 }]);
  });

  it("returns a partial read with explicit page warnings", async () => {
    const getPage = pdf(Array.from({ length: 7 }, () => ["Bedroom 1   12 x 9 ft"]));
    getPage.mockRejectedValueOnce(new Error("unavailable"));
    const result = await readMeasuredPlan(fixture("many.pdf"), new AbortController().signal, vi.fn());
    expect(result.dimensions).toHaveLength(5);
    expect(result.warning).toMatch(/first 6 pages.*Page 1 could not be read/);
  });

  it("limits the review to 150 rows across the whole document", async () => {
    const getPage = pdf(Array.from({ length: 3 }, () => Array.from({ length: 95 }, () => "Kitchen 11 x 9 ft")));
    const result = await readMeasuredPlan(fixture("dense.pdf"), new AbortController().signal, vi.fn());
    expect(result.dimensions).toHaveLength(150);
    expect(result.dimensions.at(-1)?.page).toBe(2);
    expect(result.warning).toContain("first 150 measurements");
    expect(getPage).toHaveBeenCalledTimes(2);
  });

  it("cancels a stalled recognition on file change without publishing late results", async () => {
    const controller = new AbortController();
    recognize.mockImplementationOnce(() => new Promise(() => {}));
    const pending = readMeasuredPlan(fixture("replace.png"), controller.signal, vi.fn());
    await vi.waitFor(() => expect(recognize).toHaveBeenCalledOnce());
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(terminate).toHaveBeenCalled();
  });

  it("keeps manual entry available after decoder failures and timeouts", async () => {
    createBitmap.mockRejectedValueOnce(new Error("decoder error"));
    const controller = new AbortController();
    const result = await readMeasuredPlan(fixture("corrupt.png"), controller.signal, vi.fn());
    expect(result.warning).toContain("manually");
    expect(result.dimensions).toEqual([]);
    vi.useFakeTimers();
    getDocument.mockReturnValue({ promise: new Promise(() => {}), destroy });
    const pending = readMeasuredPlan(fixture("stalled.pdf"), controller.signal, vi.fn());
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(pending).resolves.toMatchObject({ warning: expect.stringContaining("timed out") });
    expect(destroy).toHaveBeenCalledOnce();
  });
});
