import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { KnowledgeTechnicalSpecifications } from "./KnowledgeTechnicalSpecifications";
import { validateTechnicalDetails, type KnowledgeTechnicalDetails } from "../../../../shared/knowledge/knowledgeTechnicalSpecifications";
import type { KnowledgeSpecificationDatasheets } from "./KnowledgeTechnicalSpecifications";
import { parseKnowledgeSpecifications, serializeKnowledgeSpecifications } from "./knowledgeSpecificationConfiguration";
import type { KnowledgeJsonValue } from "./knowledgeTypes";

function Harness({ initial, source, readOnly = false, onBusy = vi.fn() }: { initial?: KnowledgeTechnicalDetails; source?: KnowledgeSpecificationDatasheets; readOnly?: boolean; onBusy?: (busy: boolean) => void }) {
  const [value, setValue] = useState(initial);
  return <main><KnowledgeTechnicalSpecifications value={value} onChange={setValue} onBusy={onBusy} readOnly={readOnly} mainLineId="line-a" datasheets={source}
    path="technicalDetails" issues={validateTechnicalDetails(value, "technicalDetails")} /><output data-testid="value">{JSON.stringify(value)}</output></main>;
}

describe("Material technical specifications", () => {
  it("renders all PDF fields, keeps examples empty, accepts pairs and flags incomplete values", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    for (const name of ["Length", "Width", "Height", "Thickness", "Diameter", "Weight", "Technical Rating", "Warranty Period"]) {
      expect(screen.getByRole("spinbutton", { name })).toHaveValue(null);
      expect(screen.getByRole("textbox", { name: `${name} unit` })).toHaveValue("");
    }
    for (const name of ["Colour", "Finish", "Material Grade", "Material Composition", "Product Model", "Product Code"]) expect(screen.getByLabelText(name)).toHaveValue("");
    expect(screen.getByLabelText("Technical Datasheet")).toHaveAttribute("type", "file");
    await user.type(screen.getByLabelText("Length unit"), "mm");
    expect(screen.getByText("Enter a finite number of zero or greater.")).toBeVisible();
    await user.type(screen.getByLabelText("Length", { exact: true }), "1200");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Material Composition"), "Hard wood");
    await user.tab();
    expect(JSON.parse(screen.getByTestId("value").textContent!)).toEqual({ length: { value: 1200, unit: "mm" }, materialComposition: "Hard wood" });
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("uploads to the current Main Line, protects busy interaction and downloads the saved PDF", async () => {
    let resolve!: (value: { id: string; filename: string }) => void;
    const source = { upload: vi.fn(() => new Promise<{ id: string; filename: string }>(done => { resolve = done; })), download: vi.fn(async () => ({ blob: new Blob(["pdf"]), filename: "saved.pdf" })) };
    const busy = vi.fn();
    render(<Harness source={source} onBusy={busy} />);
    const file = new File(["%PDF-1.4"], "saved.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Technical Datasheet"), { target: { files: [file] } });
    expect(source.upload).toHaveBeenCalledWith("line-a", file);
    expect(screen.getByText("Processing datasheet…")).toHaveTextContent("Processing datasheet");
    expect(screen.getByLabelText("Length", { exact: true })).toBeDisabled();
    resolve({ id: "file-a", filename: "saved.pdf" });
    await screen.findByText("saved.pdf");
    expect(busy.mock.calls).toEqual([[true], [false]]);
    const create = vi.fn(() => "blob:test");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Download datasheet" }));
    await waitFor(() => expect(source.download).toHaveBeenCalledWith("line-a", "file-a"));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });

  it("does not apply a late upload after the specification editor unmounts", async () => {
    let resolve!: (value: { id: string; filename: string }) => void;
    const source = { upload: vi.fn(() => new Promise<{ id: string; filename: string }>(done => { resolve = done; })), download: vi.fn() };
    const change = vi.fn(); const busy = vi.fn();
    const view = render(<KnowledgeTechnicalSpecifications mainLineId="line-a" datasheets={source} readOnly={false} path="technicalDetails" issues={[]} onChange={change} onBusy={busy} />);
    fireEvent.change(screen.getByLabelText("Technical Datasheet"), { target: { files: [new File(["%PDF-1.4"], "saved.pdf", { type: "application/pdf" })] } });
    view.unmount();
    resolve({ id: "file-a", filename: "saved.pdf" });
    await Promise.resolve();
    expect(change).not.toHaveBeenCalled();
    expect(busy).toHaveBeenLastCalledWith(false);
  });

  it("rejects non-PDF files and preserves read-only details", async () => {
    const source = { upload: vi.fn(), download: vi.fn() };
    const { rerender } = render(<Harness source={source} initial={{ colour: "Grey" }} />);
    fireEvent.change(screen.getByLabelText("Technical Datasheet"), { target: { files: [new File(["x"], "test.png", { type: "image/png" })] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a PDF");
    expect(source.upload).not.toHaveBeenCalled();
    rerender(<Harness source={source} initial={{ colour: "Grey" }} readOnly />);
    expect(screen.getByLabelText("Colour")).toBeDisabled();
    expect(screen.getByLabelText("Colour")).toHaveValue("Grey");
    expect(screen.getByLabelText("Technical Datasheet")).toBeDisabled();
  });

  it("roundtrips all technical fields, leaves legacy rows unchanged and preserves opaque legacy pairs", () => {
    const details: KnowledgeTechnicalDetails = { length: { value: 1200, unit: "mm" }, width: { value: 600, unit: "mm" }, height: { value: 750, unit: "mm" }, thickness: { value: 18, unit: "mm" }, diameter: { value: 20, unit: "mm" }, weight: { value: 25, unit: "kg" }, technicalRating: { value: 230, unit: "V" }, warrantyPeriod: { value: 5, unit: "Years" }, colour: "Grey", finish: "Matte", materialGrade: "Grade A", materialComposition: "Hardwood", productModel: "XYZ", productCode: "ABC-001", datasheet: { id: "file-a", filename: "test.pdf" } };
    const source = [{ id: "a", name: "First", technicalDetails: details }, { id: "b", name: "Second" }] as unknown as KnowledgeJsonValue;
    const parsed = parseKnowledgeSpecifications(source);
    expect(parsed.issues).toEqual([]);
    expect(serializeKnowledgeSpecifications(parsed.specifications)).toEqual(source);
    expect(parsed.specifications[1]?.technicalDetails).toBeUndefined();
    const invalid = parseKnowledgeSpecifications([{ id: "a", name: "First", technicalDetails: { length: { value: null, unit: "mm" } } }]);
    expect(invalid.issues).toEqual([]);
    expect(serializeKnowledgeSpecifications(invalid.specifications)[0]).toMatchObject({ technicalDetails: { length: { value: null, unit: "mm" } } });
  });
});
