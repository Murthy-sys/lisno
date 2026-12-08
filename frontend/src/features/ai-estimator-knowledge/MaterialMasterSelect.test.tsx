import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MaterialMasterSelect } from "./MaterialMasterSelect";
import { materialMasterApi, type MaterialMasterOption } from "./materialMasterApi";

const category = (id: string, name: string, active = true): MaterialMasterOption =>
  ({ id, name, kind: "material_category", active, displayOrder: 0, version: 1 });
const type = (id: string, name: string, categoryId: string): MaterialMasterOption =>
  ({ id, name, kind: "material_type", categoryId, active: true, displayOrder: 0, version: 1 });
const board = category("board", "Wood Boards");
const metal = category("metal", "Metal");
const obsolete = category("obsolete", "Previous Materials", false);

function setup(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);
}

afterEach(() => vi.restoreAllMocks());

describe("Material master search", () => {
  it("pages active choices, selects with the keyboard and keeps a saved inactive label separate from search", async () => {
    const user = userEvent.setup();
    const list = vi.spyOn(materialMasterApi, "list").mockImplementation(async input => {
      if (input.selectedId) return { items: [], nextOffset: null, selected: [board, metal, obsolete].find(row => row.id === input.selectedId) };
      if (input.q === "not found") return { items: [], nextOffset: null };
      return input.offset ? { items: [metal], nextOffset: null } : { items: [board, obsolete], nextOffset: 25 };
    });
    function Selection() {
      const [value, setValue] = useState(obsolete.id);
      return <MaterialMasterSelect kind="material_category" value={value} onChange={option => setValue(option?.id ?? "")} />;
    }
    setup(<Selection />);
    const input = screen.getByRole("combobox", { name: "Material Category" });
    await waitFor(() => expect(input).toHaveValue("Previous Materials"));
    expect(screen.getByText(/saved selection is inactive/)).toBeVisible();
    await user.click(input);
    expect(screen.queryByRole("option", { name: "Previous Materials" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Load more options" }));
    expect(await screen.findByRole("option", { name: "Metal" })).toBeVisible();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ kind: "material_category", offset: 25 }), expect.anything());
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(input).toHaveValue("Metal");
    await user.clear(input);
    await user.type(input, "not found");
    expect(await screen.findByText("No options found.")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(input).toHaveValue("Metal");
  });

  it("scopes type queries to the category and cancels obsolete lookups", async () => {
    const user = userEvent.setup();
    let firstSignal: AbortSignal | undefined;
    let resolveOld = () => {};
    const list = vi.spyOn(materialMasterApi, "list").mockImplementation((input, signal) => {
      if (input.categoryId === board.id) {
        firstSignal = signal;
        return new Promise(resolve => { resolveOld = () => resolve({ items: [type("ply", "Plywood", board.id)], nextOffset: null }); });
      }
      return Promise.resolve({ items: [type("aluminium", "Aluminium", metal.id)], nextOffset: null });
    });
    function Selection() {
      const [categoryId, setCategoryId] = useState<string>();
      return <>
        <button onClick={() => setCategoryId(board.id)}>Choose Boards</button>
        <button onClick={() => setCategoryId(metal.id)}>Choose Metal</button>
        <MaterialMasterSelect kind="material_type" categoryId={categoryId} onChange={() => {}} />
      </>;
    }
    setup(<Selection />);
    expect(screen.getByRole("combobox", { name: "Material Type" })).toBeDisabled();
    expect(list).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Choose Boards" }));
    await waitFor(() => expect(firstSignal).toBeDefined());
    await user.click(screen.getByRole("button", { name: "Choose Metal" }));
    await waitFor(() => expect(firstSignal?.aborted).toBe(true));
    await act(async () => resolveOld());
    await user.click(screen.getByRole("combobox", { name: "Material Type" }));
    expect(await screen.findByRole("option", { name: "Aluminium" })).toBeVisible();
    expect(screen.queryByRole("option", { name: "Plywood" })).not.toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ kind: "material_type", categoryId: metal.id }), expect.anything());
  });

  it("selects distinct type IDs for the same name in different categories", async () => {
    const user = userEvent.setup();
    const choices = [type("board-panel", "Panel", board.id), type("metal-panel", "Panel", metal.id)];
    vi.spyOn(materialMasterApi, "list").mockImplementation(async input => ({
      items: choices.filter(option => option.categoryId === input.categoryId), nextOffset: null,
      selected: choices.find(option => option.id === input.selectedId)
    }));
    function Selection() {
      const [categoryId, setCategoryId] = useState(board.id);
      const [value, setValue] = useState<string>();
      return <>
        <button onClick={() => { setCategoryId(metal.id); setValue(undefined); }}>Choose Metal</button>
        <MaterialMasterSelect kind="material_type" categoryId={categoryId} value={value}
          onChange={option => setValue(option?.id)} />
        <output aria-label="Selected type ID">{value}</output>
      </>;
    }
    setup(<Selection />);
    await user.click(screen.getByRole("combobox", { name: "Material Type" }));
    await user.click(await screen.findByRole("option", { name: "Panel" }));
    expect(screen.getByLabelText("Selected type ID")).toHaveTextContent("board-panel");
    await user.click(screen.getByRole("button", { name: "Choose Metal" }));
    await user.click(screen.getByRole("combobox", { name: "Material Type" }));
    await user.click(await screen.findByRole("option", { name: "Panel" }));
    expect(screen.getByLabelText("Selected type ID")).toHaveTextContent("metal-panel");
  });

  it("retries a lookup and selects an inline-created category", async () => {
    const user = userEvent.setup();
    let failed = true;
    vi.spyOn(materialMasterApi, "list").mockImplementation(async input => {
      if (failed && !input.selectedId) {
        failed = false;
        throw new Error("Fixture retry");
      }
      return { items: [board], nextOffset: null, selected: input.selectedId ? metal : undefined };
    });
    const create = vi.spyOn(materialMasterApi, "create").mockResolvedValue(metal);
    function Selection() {
      const [value, setValue] = useState<string>();
      return <MaterialMasterSelect kind="material_category" value={value} allowCreate onChange={option => setValue(option?.id)} />;
    }
    setup(<Selection />);
    const input = screen.getByRole("combobox", { name: "Material Category" });
    await user.click(input);
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("option", { name: "Wood Boards" })).toBeVisible();
    expect(input).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Add material category" }));
    const name = screen.getByRole("textbox", { name: "New material category" });
    expect(name).toHaveFocus();
    await user.type(name, "Metal");
    await user.click(screen.getByRole("button", { name: "Save material category" }));
    await waitFor(() => {
      expect(input).toHaveValue("Metal");
      expect(input).toHaveFocus();
    });
    expect(create).toHaveBeenCalledWith({ kind: "material_category", name: "Metal" });
  });
});
