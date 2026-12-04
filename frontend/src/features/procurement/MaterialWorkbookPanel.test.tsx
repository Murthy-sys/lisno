import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { MaterialWorkbookPanel } from "./MaterialWorkbookPanel";
import { readMaterialWorkbook } from "./materialWorkbook";

vi.mock("../../api/client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
vi.mock("./materialWorkbook", () => ({ readMaterialWorkbook: vi.fn(), downloadMaterialWorkbook: vi.fn() }));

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
    expect(screen.getByText(/Leave its ID blank/)).not.toBeVisible();
    expect(upload).toHaveAccessibleDescription(expect.stringContaining("Unchanged rows appear as No change"));

    upload.focus();
    await user.tab();
    expect(instructions).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(instructions).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Workbook instructions" })).toBeVisible();
    expect(screen.getByText(/Leave its ID blank/)).toBeVisible();
    expect(screen.getByText(/Use its exported ID/)).toBeVisible();
    expect(openPicker).not.toHaveBeenCalled();
    expect(apiClient.get).not.toHaveBeenCalled();

    await user.keyboard(" ");
    expect(instructions).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/Leave its ID blank/)).not.toBeVisible();
  });

  it("labels mixed rows before apply", async () => {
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
    const table = within(await screen.findByRole("table", { name: "Workbook preview" }));
    expect(table.getByRole("columnheader", { name: "Operation" })).toBeVisible();
    expect(within(table.getByRole("row", { name: /Marine plywood/ })).getByRole("cell", { name: "Add" })).toBeVisible();
    expect(within(table.getByRole("row", { name: /Exterior paint/ })).getByRole("cell", { name: "Update" })).toBeVisible();
    const unchanged = within(table.getByRole("row", { name: /Cement/ }));
    expect(unchanged.getByRole("cell", { name: "No change" })).toBeVisible();
    expect(unchanged.queryByText(/Review \d field/)).not.toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledTimes(1);
  });

  it("previews through the server and applies only after explicit confirmation", async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      rows: [{ row: 6, operation: "add", description: "Marine plywood" }], issues: [], previewToken: "reviewed-token"
    }).mockResolvedValueOnce({ appliedCount: 1 });
    const { user, update } = setup({ hasUnsavedChanges: true });
    await preview(user);
    expect(within(await screen.findByRole("table", { name: "Workbook preview" })).getByRole("cell", { name: "Marine plywood" })).toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/line-1\/workbook\/preview$/u), command, expect.anything());
    const apply = screen.getByRole("button", { name: "Apply workbook changes" });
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
    expect(screen.queryByRole("button", { name: "Apply workbook changes" })).not.toBeInTheDocument();
  });

  it("blocks a foreign workbook before sending rows to the server", async () => {
    vi.mocked(readMaterialWorkbook).mockResolvedValueOnce({ workbook: { mainLineId: "another-line", command }, issues: [] });
    const { user } = setup();
    await preview(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("This workbook is for another Main Line or an older revision.");
    expect(apiClient.post).not.toHaveBeenCalled();
  });
});
