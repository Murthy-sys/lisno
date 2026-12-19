import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { SalesQuotationPdfAction } from "./SalesQuotationPdfAction";
import type { EstimateDraft } from "./leadsApi";

const { getDocument, worker } = vi.hoisted(() => ({
  getDocument: vi.fn(),
  worker: { workerSrc: "" }
}));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ getDocument, GlobalWorkerOptions: worker }));

const estimate: EstimateDraft = {
  id: "draft", status: "draft", version: 6, propertyType: "1BHK", rooms: [], scopes: [],
  lineItems: [], approvalRequired: false, subtotal: 100, gst: 18, total: 118
};
const cancel = vi.fn();
const destroy = vi.fn();
const getPage = vi.fn(async (number: number) => ({
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
  render: () => ({ promise: Promise.resolve(), cancel }),
  getTextContent: async () => ({ items: [{ str: number === 1 ? "Kitchen" : "Total payable" }] })
}));
const openDraft = async () => {
  const user = userEvent.setup();
  const blob = new Blob(["%PDF-test"], { type: "application/pdf" });
  const data = new ArrayBuffer(32);
  Object.defineProperty(blob, "arrayBuffer", { value: () => Promise.resolve(data) });
  const load = vi.spyOn(apiClient, "getBlob").mockResolvedValue({ blob, filename: "draft.pdf" });
  const view = render(<SalesQuotationPdfAction estimate={estimate} draftEditable unsaved />);
  await user.click(screen.getByRole("button", { name: "View quotation PDF" }));
  return { user, data, load, view };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:draft"; }
    static revokeObjectURL() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  getDocument.mockImplementation(() => ({ promise: Promise.resolve({ numPages: 2, getPage }), destroy }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("renders a saved Sales draft inline, pages and zooms without downloading the quotation again", async () => {
  const { user, data, load, view } = await openDraft();
  expect(await screen.findByText("Kitchen")).toBeInTheDocument();
  expect(screen.getByText(/saved version 6.*unsaved/)).toBeVisible();
  expect(load).toHaveBeenCalledWith("/estimates/draft/pdf?audience=client&expectedVersion=6", expect.anything());
  expect(getDocument).toHaveBeenCalledWith({ data, isEvalSupported: false });
  expect(worker.workerSrc).toContain("pdf.worker.min.mjs");
  expect(document.querySelector("iframe")).toBeNull();
  expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "blob:draft");
  const first = screen.getByRole("region", { name: "Quotation page 1" });
  expect(first.querySelector("canvas")).toBeVisible();
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  await user.selectOptions(screen.getByRole("combobox", { name: "Page zoom" }), "200");
  expect(first.querySelector("canvas")).toHaveStyle({ width: "200%" });
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByText("Total payable")).toBeInTheDocument();
  expect(screen.getByText("Page 2 of 2")).toBeVisible();
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  expect(first).not.toBeInTheDocument();
  expect(getPage.mock.calls).toEqual([[1], [2]]);
  expect(load).toHaveBeenCalledTimes(1);
  view.rerender(<SalesQuotationPdfAction estimate={{ ...estimate, version: 7 }} draftEditable unsaved={false} />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(destroy).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalled();
});

it("keeps the original PDF available when rendering fails and retries locally", async () => {
  getDocument.mockImplementationOnce(() => ({ promise: Promise.reject(new Error("invalid file")), destroy }));
  const { user, load } = await openDraft();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not display the quotation");
  expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute("download", "draft.pdf");
  await user.click(screen.getByRole("button", { name: "Retry preview" }));
  await waitFor(() => expect(screen.getByText("Page 1 of 2")).toBeVisible());
  expect(await screen.findByText("Kitchen")).toBeInTheDocument();
  expect(load).toHaveBeenCalledOnce();
  expect(destroy).toHaveBeenCalledOnce();
});
