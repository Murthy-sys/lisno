import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { Workbook } from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  MATERIAL_WORKBOOK_TECHNICAL_HEADERS,
  MATERIAL_WORKBOOK_MATERIAL_SHEET, MATERIAL_WORKBOOK_MASTER_SHEET,
  MATERIAL_WORKBOOK_ROW_ID_COLUMN, MATERIAL_WORKBOOK_SPECIFICATION_SHEET
} from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { apiClient } from "../../api/client";
import { MaterialWorkbookPanel } from "./MaterialWorkbookPanel";
import { downloadMaterialCatalogue, downloadMaterialWorkbook, readMaterialCatalogue, readMaterialWorkbook } from "./materialWorkbook";

vi.mock("../../api/client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
vi.mock("./materialWorkbook", () => ({ readMaterialCatalogue: vi.fn(), readMaterialWorkbook: vi.fn(), downloadMaterialWorkbook: vi.fn(), downloadMaterialCatalogue: vi.fn() }));

const command = { revisionId: "rev-1", expectedVersion: 7, rows: [{ operation: "add" as const, row: 6, values: { description: "Marine plywood" } }] };
const props = { mainLineId: "line-1", revisionId: "rev-1", expectedVersion: 7, canImport: true, canExport: true, onApplied: vi.fn() };

function Wrapper({ overrides = {} }: { overrides?: Partial<typeof props> & { hasUnsavedChanges?: boolean } }) {
  return <MaterialWorkbookPanel {...props} {...overrides} />;
}
function setup(overrides?: React.ComponentProps<typeof Wrapper>["overrides"]) {
  const tree = (next?: typeof overrides) => <Wrapper overrides={next} />;
  const view = render(tree(overrides));
  return { user: userEvent.setup(), update: (next: typeof overrides) => view.rerender(tree(next)) };
}
async function preview(user: ReturnType<typeof userEvent.setup>) {
  const file = new File(["file"], "materials.xlsx");
  await user.upload(screen.getByLabelText("Choose material workbook"), file);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readMaterialWorkbook).mockResolvedValue({ workbook: { mainLineId: "line-1", command }, issues: [] });
});

describe("Material workbook panel", () => {
  it("renders the catalogue toolbar with accessible icon actions and a keyboard type disclosure", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ items: [], nextOffset: null });
    const user = userEvent.setup();
    const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MaterialWorkbookPanel cataloguePresentation canExport canImport onApplied={vi.fn()} />
    </QueryClientProvider>);
    const trigger = screen.getByRole("button", { name: "Filter template by type: All Types" });
    const actions = Array.from(view.container.querySelectorAll(".material-workbook > .material-workbook__actions button"));
    expect(actions.map(button => button.getAttribute("aria-label") ?? button.textContent?.replace("Working…", ""))).toEqual([
      "Download template", "Export saved items", "Upload workbook", "Workbook instructions", "Filter template by type: All Types"
    ]);
    expect(screen.getByRole("button", { name: "Upload workbook" })).toHaveClass("material-workbook__upload-button");
    expect(view.container.querySelector(".material-workbook--catalogue")).toBeInTheDocument();
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Filter material workbook template" })).toBeVisible();
    screen.getByRole("button", { name: "Done choosing types" }).focus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Filter material workbook template" })).not.toBeInTheDocument();
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } })).violations).toEqual([]);
  });

  it("retains catalogue type selection across closing, applies it to templates only and clears it", async () => {
    const category = { id: "timber", kind: "material_category", name: "Timber", active: true, displayOrder: 0, version: 1 };
    const type = { id: "plywood", kind: "material_type", name: "Plywood", categoryId: "timber", active: true, displayOrder: 0, version: 1 };
    const source = { lines: [{ mainLineId: "line-1" }], hierarchy: [] };
    vi.mocked(apiClient.get).mockImplementation(async url => {
      if (url.includes("/master-options?")) {
        const query = new URL(url, "http://lisno.test").searchParams;
        const option = query.get("kind") === "material_category" ? category : type;
        return query.has("selectedId") ? { items: [], selected: option, nextOffset: null } : { items: [option], nextOffset: null };
      }
      if (url.endsWith("/specifications")) return { items: [] };
      return source;
    });
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MaterialWorkbookPanel cataloguePresentation canExport canImport onApplied={vi.fn()} />
    </QueryClientProvider>);
    await user.click(screen.getByRole("button", { name: "Filter template by type: All Types" }));
    await user.click(screen.getByRole("combobox", { name: "Template Material Category" }));
    await user.click(await screen.findByRole("option", { name: "Timber" }));
    await user.click(screen.getByRole("combobox", { name: "Template Material Type" }));
    await user.click(await screen.findByRole("option", { name: "Plywood" }));
    await user.click(screen.getByRole("button", { name: "Add type to template" }));
    await user.click(screen.getByRole("button", { name: "Done choosing types" }));
    expect(screen.getByRole("button", { name: "Filter template by type: Plywood" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Download template" }));
    await waitFor(() => expect(downloadMaterialCatalogue).toHaveBeenCalledWith(expect.objectContaining({ lines: [], templateTypes: [expect.objectContaining({ materialTypeId: "plywood" })] }), false));
    await user.click(screen.getByRole("button", { name: "Export saved items" }));
    await waitFor(() => expect(downloadMaterialCatalogue).toHaveBeenLastCalledWith(source, true));
    await user.click(screen.getByRole("button", { name: "Filter template by type: Plywood" }));
    expect(screen.getByRole("list", { name: "Types selected for template" })).toHaveTextContent("Timber / Plywood");
    await user.click(screen.getByRole("button", { name: "Clear type filter" }));
    expect(screen.getByRole("button", { name: "Filter template by type: All Types" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Done choosing types" }));
    await user.click(screen.getByRole("button", { name: "Download template" }));
    await waitFor(() => expect(downloadMaterialCatalogue).toHaveBeenLastCalledWith({ ...source, lines: [] }, false));
  });

  it.each(["inactive category", "deleted type", "moved type"])("rejects a selected template with an %s and recovers after current data resolves", async condition => {
    const category = { id: "timber", kind: "material_category", name: "Timber", active: true, displayOrder: 0, version: 1 };
    const type = { id: "plywood", kind: "material_type", name: "Plywood", categoryId: "timber", active: true, displayOrder: 0, version: 1 };
    let changed = false;
    const catalogueRead = vi.fn();
    vi.mocked(apiClient.get).mockImplementation(async url => {
      if (url.includes("/master-options?")) {
        const query = new URL(url, "http://lisno.test").searchParams;
        const isCategory = query.get("kind") === "material_category";
        const option = isCategory ? category : type;
        if (!query.has("selectedId")) return { items: [option], nextOffset: null };
        const selected = !changed ? option : isCategory
          ? { ...category, active: condition !== "inactive category" }
          : condition === "deleted type" ? null : { ...type, categoryId: condition === "moved type" ? "other-category" : type.categoryId };
        return { items: [], selected, nextOffset: null };
      }
      if (url.endsWith("/specifications")) return { items: [] };
      catalogueRead();
      return { lines: [], hierarchy: [] };
    });
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MaterialWorkbookPanel cataloguePresentation canExport canImport onApplied={vi.fn()} />
    </QueryClientProvider>);
    await user.click(screen.getByRole("button", { name: "Filter template by type: All Types" }));
    await user.click(screen.getByRole("combobox", { name: "Template Material Category" }));
    await user.click(await screen.findByRole("option", { name: "Timber" }));
    await user.click(screen.getByRole("combobox", { name: "Template Material Type" }));
    await user.click(await screen.findByRole("option", { name: "Plywood" }));
    await user.click(screen.getByRole("button", { name: "Add type to template" }));
    await user.click(screen.getByRole("button", { name: "Done choosing types" }));
    changed = true;
    await user.click(screen.getByRole("button", { name: "Download template" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The category or type for Plywood changed. Remove it and select the current type.");
    expect(catalogueRead).not.toHaveBeenCalled();
    expect(downloadMaterialCatalogue).not.toHaveBeenCalled();
    expect(downloadMaterialWorkbook).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Download template" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Export saved items" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Filter template by type: Plywood" })).toBeEnabled();
    changed = false;
    await user.click(screen.getByRole("button", { name: "Download template" }));
    await waitFor(() => expect(downloadMaterialCatalogue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      templateTypes: [expect.objectContaining({ materialCategoryId: "timber", materialTypeId: "plywood" })]
    }), false));
    expect(catalogueRead).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download template" })).toBeEnabled();
  });

  it("keeps catalogue controls permission scoped and compact editor presentation unchanged", () => {
    const view = render(<MaterialWorkbookPanel cataloguePresentation canExport={false} canImport onApplied={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Download template" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Filter template by type/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload workbook" })).toBeVisible();
    view.rerender(<MaterialWorkbookPanel {...props} compactPresentation cataloguePresentation />);
    expect(view.container.querySelector(".material-workbook--catalogue")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filter template by type" })).toBeVisible();
  });

  it("opens the Excel file picker with the upload button by click or keyboard", async () => {
    const { user } = setup();
    const picker = screen.getByLabelText("Choose material workbook");
    const openPicker = vi.spyOn(picker, "click");
    const upload = screen.getByRole("button", { name: "Upload workbook" });

    expect(picker).not.toBeVisible();
    expect(picker).toHaveAttribute("accept", ".xlsx");
    await user.click(upload);
    expect(openPicker).toHaveBeenCalledTimes(1);

    screen.getByRole("button", { name: "Export saved items" }).focus();
    await user.tab();
    expect(upload).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(openPicker).toHaveBeenCalledTimes(2);
  });

  it("shows the actions immediately and toggles instructions with the keyboard beside Upload workbook", async () => {
    const { user } = setup();
    const upload = screen.getByRole("button", { name: "Upload workbook" });
    const instructions = screen.getByRole("button", { name: "Workbook instructions" });
    const openPicker = vi.spyOn(screen.getByLabelText("Choose material workbook"), "click");
    expect(screen.getByRole("button", { name: "Download template" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Export saved items" })).toBeVisible();
    expect(upload).toBeVisible();
    expect(screen.queryByText("Excel workbook")).not.toBeInTheDocument();
    expect(screen.queryByText("Workbook import history")).not.toBeInTheDocument();
    expect(instructions).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/Fill in a blank row/)).not.toBeVisible();
    expect(upload).toHaveAccessibleDescription(expect.stringContaining("Unchanged rows are skipped"));

    upload.focus();
    await user.tab();
    expect(instructions).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(instructions).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Workbook instructions" })).toBeVisible();
    expect(screen.getByText(/Fill in a blank row/)).toBeVisible();
    expect(screen.getByText(/edit the original row/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Download printable guide" })).toBeVisible();
    expect(openPicker).not.toHaveBeenCalled();
    expect(apiClient.get).not.toHaveBeenCalled();

    await user.keyboard(" ");
    expect(instructions).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/Fill in a blank row/)).not.toBeVisible();
  });

  it("keeps mixed rows validated without displaying review details", async () => {
    const mixedCommand = {
      ...command,
      rows: [
        ...command.rows,
        { row: 7, operation: "update" as const, id: "saved-1", values: { description: "Exterior paint" } },
        { row: 8, operation: "update" as const, id: "saved-2", values: { description: "Cement" } }
      ]
    };
    vi.mocked(readMaterialWorkbook).mockResolvedValueOnce({ workbook: { mainLineId: "line-1", command: mixedCommand }, issues: [] });
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      rows: [
        { row: 6, operation: "add", description: "Marine plywood" },
        { row: 7, operation: "update", description: "Exterior paint" },
        { row: 8, operation: "ignore", description: "Cement" }
      ],
      issues: [], previewToken: "reviewed-token"
    });
    const { user } = setup();
    await preview(user);
    expect(screen.getByText("materials.xlsx", { exact: true })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Apply" })).toBeEnabled();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/ready to review/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Review \d/)).not.toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledTimes(1);
  });

  it("previews through the server and applies only after explicit confirmation", async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      rows: [{ row: 6, operation: "add", description: "Marine plywood" }], issues: [], previewToken: "reviewed-token"
    }).mockResolvedValueOnce({ appliedCount: 1 });
    const { user, update } = setup({ hasUnsavedChanges: true });
    await preview(user);
    await screen.findByRole("button", { name: "Apply" });
    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/line-1\/workbook\/preview$/u), command, expect.anything());
    const apply = screen.getByRole("button", { name: "Apply" });
    expect(apply).toBeDisabled();
    update({ hasUnsavedChanges: false });
    await user.click(apply);
    await waitFor(() => expect(props.onApplied).toHaveBeenCalledOnce());
    expect(apiClient.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/line-1\/workbook\/apply$/u),
      { ...command, previewToken: "reviewed-token", idempotencyKey: expect.any(String) }, expect.anything());
    expect(screen.getByRole("status")).toHaveTextContent("1 material row applied.");
  });

  it("keeps row and column issues and provides no apply action when validation fails", async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      issues: [{ row: 6, column: "brandId", message: "Choose an existing brand." }], previewToken: null
    });
    const { user } = setup();
    await preview(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("Row 6 (brandId). Choose an existing brand.");
    expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
  });

  it("downloads a template using the published definitions of the selected category and type", async () => {
    const category = { id: "timber", kind: "material_category", name: "Timber", active: true, displayOrder: 0, version: 1 };
    const type = { id: "plywood", kind: "material_type", name: "Plywood", categoryId: "timber", active: true, displayOrder: 0, version: 1 };
    vi.mocked(apiClient.get).mockImplementation(async url => {
      if (url.includes("/master-options?")) {
        const query = new URL(url, "http://lisno.test").searchParams;
        const option = query.get("kind") === "material_category" ? category : type;
        return query.has("selectedId") ? { items: [], selected: option, nextOffset: null } : { items: [option], nextOffset: null };
      }
      if (url.endsWith("/plywood/specifications")) {
        return { items: [
          { status: "active", revisionNumber: 2, categoryId: "timber",
            fields: [{ id: "thickness", label: "Thickness", kind: "measurement", unit: "mm", required: true }] },
          { status: "draft", revisionNumber: 3, categoryId: "timber",
            fields: [{ id: "future", label: "Unpublished", kind: "text" }] }
        ] };
      }
      return { revisionId: "rev-1", expectedVersion: 7, items: [] };
    });
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Wrapper /></QueryClientProvider>);
    await user.click(screen.getByRole("button", { name: "Filter template by type" }));
    const select = screen.getByRole("combobox", { name: "Template Material Category" });
    expect(screen.getByRole("combobox", { name: "Template Material Type" })).toBeDisabled();
    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "Timber" }));
    await user.click(screen.getByRole("combobox", { name: "Template Material Type" }));
    await user.click(await screen.findByRole("option", { name: "Plywood" }));
    await user.click(screen.getByRole("button", { name: "Add type to template" }));
    await user.click(screen.getByRole("button", { name: "Download selected-types template" }));
    await waitFor(() => expect(downloadMaterialWorkbook).toHaveBeenCalledWith("line-1", expect.objectContaining({
      templateTypes: [{ materialCategoryId: "timber", materialCategory: "Timber", materialTypeId: "plywood", materialType: "Plywood",
        specificationReferences: [expect.objectContaining({ materialCategory: "Timber", materialType: "Plywood", version: 2,
          key: "thickness", label: "Thickness" })] }]
    }), false));
  });

  it("downloads real XLSX bytes with a separate prepared block for every configured type", async () => {
    const real = await vi.importActual<typeof import("./materialWorkbook")>("./materialWorkbook");
    vi.mocked(downloadMaterialWorkbook).mockImplementationOnce(real.downloadMaterialWorkbook);
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      revisionId: "rev-1", expectedVersion: 7,
      items: [{ id: "wood-1", description: "Saved description", materialTypeName: "Plywood" }],
      specificationReferences: [{ key: "retired", label: "Retired field" }],
      templateTypes: [{
        materialTypeId: "plywood", materialType: "Plywood", materialCategoryId: "timber", materialCategory: "Timber",
        specificationReferences: [{ materialCategory: "Timber", materialType: "Plywood", key: "bond", label: "Bond class",
          scope: "material", format: "choice", allowedValues: ["Exterior", "Interior"], required: true }]
      }, {
        materialTypeId: "steel", materialType: "Steel", materialCategoryId: "metal", materialCategory: "Metal",
        specificationReferences: [{ materialCategory: "Metal", materialType: "Steel", key: "coating", label: "Coating depth",
          scope: "material", format: "measurement", unit: "μm", required: false }]
      }]
    });
    const createObjectURL = vi.fn((_blob: Blob) => "blob:material-template");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function(this: HTMLAnchorElement) {
      expect(this.download).toBe("Lisno-material-configuration-template.xlsx");
    });
    try {
      const { user } = setup();
      await user.click(screen.getByRole("button", { name: "Download template" }));
      expect(await screen.findByText("Material template downloaded.")).toBeVisible();
      expect(anchor).toHaveBeenCalledOnce();
      expect(apiClient.get).toHaveBeenCalledOnce();
      expect(apiClient.get).toHaveBeenCalledWith("/procurement/material-configuration/main-lines/line-1/workbook", expect.anything());
      const blob = createObjectURL.mock.calls[0]![0];
      const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(blob);
      });
      const book = new Workbook();
      await book.xlsx.load(bytes);
      const material = book.getWorksheet(MATERIAL_WORKBOOK_MATERIAL_SHEET)!;
      const column = (name: string) => {
        let found = 0;
        material.getRow(5).eachCell((cell, col) => { if (cell.value === name) found = col; });
        return found;
      };
      expect([6, 7].map(row => ["Material Category", "Material Type", MATERIAL_WORKBOOK_ROW_ID_COLUMN]
        .map(label => material.getRow(row).getCell(column(label)).value)))
        .toEqual([["Timber", "Plywood", "M-001"], ["Metal", "Steel", "M-002"]]);
      expect([6, 7].map(row => ["operation", "id", "description"].map(label => material.getRow(row).getCell(column(label)).value)))
        .toEqual([[null, null, null], [null, null, null]]);
      const specification = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
      const headers = material.getRow(5).values as unknown[];
      expect(headers.slice(headers.indexOf("Length"), headers.indexOf("Length") + 20)).toEqual(MATERIAL_WORKBOOK_TECHNICAL_HEADERS);
    for (const header of ["leadTime", "Specification", "clearFields", "Brand Products", "packQuantity"]) expect(headers).not.toContain(header);
    for (const header of ["Lead Time Days", "Pack Unit", "Pack Quantity"]) expect(headers.filter(value => value === header)).toHaveLength(1);
      const keysFor = (rowId: string) => {
        const keys: unknown[] = [];
        specification.eachRow(row => { if (row.getCell(1).value === rowId) keys.push(row.getCell(2).value); });
        return keys;
      };
      expect(keysFor("M-001")).toEqual(["bond"]);
      expect(keysFor("M-002")).toEqual(["coating"]);
      expect(specification.getCell("D2").value).toBeNull();
      expect(JSON.stringify(specification.getCell("B2").note)).toContain("Exterior, Interior");
      expect(specification.getCell("D3").value).toBe("μm");
      const master = book.getWorksheet(MATERIAL_WORKBOOK_MASTER_SHEET)!;
      expect(master.actualRowCount).toBe(15);
      expect(await real.parseMaterialWorkbookBuffer(bytes)).toMatchObject({
        workbook: null, issues: [expect.objectContaining({ message: "Add at least one material row before previewing." })]
      });
    } finally {
      anchor.mockRestore();
    }
  });

  it("retains parsed technical values when applying without field review", async () => {
    const real = await vi.importActual<typeof import("./materialWorkbook")>("./materialWorkbook");
    const buffer = await real.createMaterialWorkbookBuffer("line-1", {
      revisionId: "rev-1", expectedVersion: 7,
      items: [
        { id: "wood-1", description: "Plywood", brandName: "Acme", materialTypeName: "Wood", specifications: [
          { specification: "Thickness", value: "18", unit: "mm" },
          { specification: "Product Code", value: "WOOD-NEW", brand: "Acme", productCode: "WOOD-OLD" },
          { specification: "Technical Datasheet", value: "file-wood", attachmentFilename: "wood.pdf" }
        ] },
        { id: "steel-2", description: "Steel", brandName: "Other", materialTypeName: "Metal", specifications: [
          { specification: "Thickness", value: "2", unit: "mm" },
          { specification: "Product Code", value: "STEEL-NEW", brand: "Other", productCode: "STEEL-OLD" },
          { specification: "Warranty Period", value: "", unit: "months" }
        ] }
      ]
    }, true);
    const parsed = await real.parseMaterialWorkbookBuffer(buffer);
    expect(parsed.issues).toEqual([]);
    vi.mocked(readMaterialWorkbook).mockResolvedValueOnce(parsed);
    vi.mocked(apiClient.post).mockResolvedValueOnce({ rows: [
      { row: 6, id: "wood-1", operation: "update", description: "Plywood", brandName: "Acme" },
      { row: 7, id: "steel-2", operation: "update", description: "Steel", brandName: "Other" }
    ], issues: [], previewToken: "technical-token" }).mockResolvedValueOnce({ appliedCount: 2 });
    const { user } = setup();
    await preview(user);
    expect(await screen.findByRole("button", { name: "Apply" })).toBeEnabled();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(props.onApplied).toHaveBeenCalledOnce());
    expect(apiClient.post).toHaveBeenLastCalledWith(expect.stringMatching(/line-1\/workbook\/apply$/u), {
      ...parsed.workbook!.command, previewToken: "technical-token", idempotencyKey: expect.any(String)
    }, expect.anything());
    expect(JSON.stringify(vi.mocked(apiClient.post).mock.calls)).not.toMatch(/wood.pdf|attachmentFilename/);
  });

  it("blocks a foreign workbook before sending rows to the server", async () => {
    vi.mocked(readMaterialWorkbook).mockResolvedValueOnce({ workbook: { mainLineId: "another-line", command }, issues: [] });
    const { user } = setup();
    await preview(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("This workbook is for another Main Line or an older revision.");
    expect(apiClient.post).not.toHaveBeenCalled();
  });
});

it("keeps proposed masters out of the compact upload display", async () => {
  vi.mocked(apiClient.post).mockResolvedValueOnce({ issues: [], previewToken: "new-masters", rows: [], newMasters: [
    { kind: "material_type", name: "New coating", categoryName: "Coatings" },
    { kind: "material_name", name: "Primer", categoryName: "Coatings", materialTypeName: "New coating" },
    { kind: "unit", name: "Tin", purposes: ["pack"] }
  ] });
  const { user } = setup();
  await preview(user);
  expect(await screen.findByRole("button", { name: "Apply" })).toBeEnabled();
  expect(screen.queryByRole("region", { name: "New material masters" })).not.toBeInTheDocument();
  expect(screen.queryByText("New coating")).not.toBeInTheDocument();
  expect(apiClient.post).toHaveBeenCalledOnce();
});

it("downloads a real catalogue template with hierarchy fetched even without saved items", async () => {
  const actual = await vi.importActual<typeof import("./materialWorkbook")>("./materialWorkbook");
  const mocked = await import("./materialWorkbook");
  vi.mocked(mocked.downloadMaterialCatalogue).mockImplementation(actual.downloadMaterialCatalogue);
  vi.mocked(apiClient.get).mockResolvedValue({ lines: [], hierarchy: [
    { mainBasket: "Interior", mainBasketId: "b1", subBasket: "Finishes", subBasketId: "s1", mainLine: "Paint", mainLineId: "l1", revisionId: "r1", expectedVersion: 1 }
  ] });
  const blobs: Blob[] = [];
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: (blob: Blob) => { blobs.push(blob); return "blob:test"; } });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    render(<MaterialWorkbookPanel canImport canExport onApplied={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Download template" }));
    await screen.findByText("Material template downloaded.");
    const buffer = await new Promise<ArrayBuffer>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer); reader.readAsArrayBuffer(blobs[0]!); });
    const book = new Workbook();
    await book.xlsx.load(buffer);
    expect(book.getWorksheet(1)!.getCell("C105").dataValidation.type).toBe("list");
    expect(book.getWorksheet("Hierarchy Reference")!.getCell("F4").value).toBe("Paint");
    expect(book.getWorksheet(1)!.getRow(5).values).toEqual(expect.arrayContaining([...MATERIAL_WORKBOOK_TECHNICAL_HEADERS]));
    expect(apiClient.get).toHaveBeenCalledWith("/procurement/material-configuration/workbook", expect.anything());
  } finally { click.mockRestore(); }
});

it("applies catalogue rows with their hierarchy and validation token", async () => {
  const catalogueCommand = { rows: [{ row: 6, operation: "add" as const,
    mainBasket: "Interior", subBasket: "Finishes", mainLine: "Paint",
    values: { description: "Primer" } }] };
  vi.mocked(readMaterialCatalogue).mockResolvedValueOnce({ workbook: catalogueCommand, issues: [] });
  vi.mocked(apiClient.post).mockResolvedValueOnce({ rows: [], issues: [], previewToken: "catalogue-token" })
    .mockResolvedValueOnce({ appliedCount: 1 });
  const onApplied = vi.fn();
  render(<MaterialWorkbookPanel canImport canExport onApplied={onApplied} />);
  const user = userEvent.setup();
  await preview(user);
  expect(screen.getByText("materials.xlsx")).toBeVisible();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: "Apply" }));
  await waitFor(() => expect(onApplied).toHaveBeenCalledOnce());
  expect(apiClient.post).toHaveBeenLastCalledWith("/procurement/material-configuration/workbook/apply",
    { ...catalogueCommand, previewToken: "catalogue-token", idempotencyKey: expect.any(String) }, expect.anything());
});

it("blocks Apply after the editor revision changes", async () => {
  vi.mocked(apiClient.post).mockResolvedValueOnce({ rows: [], issues: [], previewToken: "old-token" });
  const { user, update } = setup();
  await preview(user);
  expect(await screen.findByRole("button", { name: "Apply" })).toBeEnabled();
  update({ expectedVersion: 8 });
  expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("older revision");
  await user.click(screen.getByRole("button", { name: "Apply" }));
  expect(apiClient.post).toHaveBeenCalledOnce();
});
