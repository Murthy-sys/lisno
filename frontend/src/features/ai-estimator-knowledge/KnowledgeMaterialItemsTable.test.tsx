import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { KnowledgeMaterialItemsTable } from "./KnowledgeMaterialItemsTable";
import type { KnowledgeMaterialItem } from "./knowledgeTypes";

const first: KnowledgeMaterialItem = {
  id: "first", description: "Oak board", brandId: "brand-a", materialTypeId: "type-a",
  packSize: "20 sheets", minimumOrderQuantity: 2, pricePaise: 12345,
  verificationBeforeDelivery: true, verificationAfterDelivery: false, stockCheckRequired: true, leadTime: "under_3_days"
};
const second: KnowledgeMaterialItem = { ...first, id: "second", description: "Stone slab", brandId: "brand-b", materialTypeId: "type-b" };
function setup(overrides: Partial<ComponentProps<typeof KnowledgeMaterialItemsTable>> = {}) {
  const props = {
    compactPresentation: true, items: [first, second],
    brands: [{ id: "brand-a", kind: "brand" as const, name: "Acme" }, { id: "brand-b", kind: "brand" as const, name: "Granite Co" }],
    types: [{ id: "type-a", kind: "material_type" as const, name: "Timber" }, { id: "type-b", kind: "material_type" as const, name: "Masonry" }],
    showPrices: false, editable: true, busy: false, onEdit: vi.fn(), onAddVariant: vi.fn(), onRemove: vi.fn(), ...overrides
  };
  render(<KnowledgeMaterialItemsTable {...props} />);
  return { user: userEvent.setup(), props };
}

describe("Saved material items compact presentation", () => {
  it("filters description, brand and type without changing original row action names", async () => {
    const { user, props } = setup();
    expect(screen.getByRole("heading", { name: "Saved Items" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add Material" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 items");
    const search = screen.getByRole("searchbox", { name: "Search materials" });
    for (const query of ["sToNe", "GRANITE", "masonry"]) {
      await user.clear(search);
      await user.type(search, query);
      expect(screen.getByRole("status")).toHaveTextContent("1 of 2 items");
      expect(screen.queryByRole("rowheader", { name: "Oak board" })).not.toBeInTheDocument();
      expect(screen.getByRole("rowheader", { name: "Stone slab" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Edit Stone slab (2)" })).toBeVisible();
    }
    await user.click(screen.getByRole("button", { name: "Edit Stone slab (2)" }));
    expect(props.onEdit).toHaveBeenCalledWith("second");
    await user.click(screen.getByRole("button", { name: "Delete Stone slab (2)" }));
    expect(props.onRemove).toHaveBeenCalledWith("second");
    expect(screen.queryByRole("button", { name: /Add variant/ })).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "missing");
    expect(screen.getByText("No materials match your search.")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("0 of 2 items");
    await user.clear(search);
    expect(screen.getAllByRole("rowheader")).toHaveLength(2);
  });

  it("orders Details, Edit and Delete for keyboard access and preserves expansion through filtering", async () => {
    const { user, props } = setup();
    const details = screen.getByRole("button", { name: "Details for Stone slab (2)" });
    expect(details).toHaveAttribute("aria-expanded", "false");
    const row = screen.getByRole("rowheader", { name: "Stone slab" }).closest("tr")!;
    expect(within(row).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual([
      "Details for Stone slab (2)", "Edit Stone slab (2)", "Delete Stone slab (2)"
    ]);
    details.focus();
    await user.keyboard("{Enter}");
    expect(details).toHaveFocus();
    expect(details).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(details.getAttribute("aria-controls")!)).toBeVisible();
    await user.tab();
    expect(screen.getByRole("button", { name: "Edit Stone slab (2)" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Delete Stone slab (2)" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(props.onRemove).toHaveBeenCalledWith("second");
    expect(within(document.getElementById(details.getAttribute("aria-controls")!)!).queryByRole("button")).not.toBeInTheDocument();
    const search = screen.getByRole("searchbox");
    await user.type(search, "oak");
    await user.clear(search);
    expect(screen.getByRole("button", { name: "Details for Stone slab (2)" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Saved material items table" })).toHaveAttribute("tabindex", "0");
  });

  it("disables mutations when busy while details remain readable", async () => {
    const { user, props } = setup({ busy: true });
    await user.click(screen.getByRole("button", { name: "Details for Oak board (1)" }));
    for (const name of ["Edit Oak board (1)", "Delete Oak board (1)"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
      await user.click(screen.getByRole("button", { name }));
    }
    expect(props.onEdit).not.toHaveBeenCalled();
    expect(props.onAddVariant).not.toHaveBeenCalled();
    expect(props.onRemove).not.toHaveBeenCalled();
  });

  it("retains read-only details, incomplete indicators and conditional prices", async () => {
    const { user } = setup({ editable: false, showPrices: true, items: [{ ...second, packSize: undefined }] });
    expect(screen.getByRole("columnheader", { name: "Price per pack before GST" })).toBeVisible();
    expect(screen.getByText("₹123.45")).toBeVisible();
    expect(screen.getByText("Incomplete")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Details for Stone slab (1)" }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText("<3 days")).toBeVisible();
  });

  it("distinguishes an empty saved list from no search matches", () => {
    setup({ items: [] });
    expect(screen.getByText("No material items added yet.")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("0 items");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("preserves the default shared Configuration presentation and variant callback", async () => {
    const { user, props } = setup({ compactPresentation: false });
    expect(screen.getByRole("heading", { name: "Saved items" })).toBeVisible();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    const row = screen.getByRole("rowheader", { name: "Oak board" }).closest("tr")!;
    expect(within(row).getByRole("button", { name: "Remove Oak board (1)" })).toBeVisible();
    expect(within(row).getByRole("button", { name: "Edit Oak board (1)" })).toHaveTextContent("Edit");
    await user.click(within(row).getByRole("button", { name: "Add variant for Oak board (1)" }));
    expect(props.onAddVariant).toHaveBeenCalledWith("first");
  });
});
