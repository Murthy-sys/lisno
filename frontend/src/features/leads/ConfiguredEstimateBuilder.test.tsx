import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";
import { pickerSelect, selectPickerBranch, selectPickerLine } from "./salesItemPicker.test-fixture";
import { configuredLineFixtures, pmcPricingFixture, profitPricingFixture } from "./configuredEstimate.test-fixture";
import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { buildConfiguredLines, createConfiguredLine, configuredLineAmountPaise, configuredQuantityUnits, parseSellingRate, updateConfiguredLinePricing, type ConfiguredLineDraft } from "./configuredEstimate";
import { ConfiguredEstimateBuilder } from "./ConfiguredEstimateBuilder";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import type { RoomRecommendationView } from "./roomRecommendations";
import { createConfiguredEstimateViewState } from "./useConfiguredEstimateViewState";

const catalogue: EstimationCatalogue = {
  ineligibleLineCount: 0,
  items: [{ id: "basket-pop", name: "POP / Gypsum", displayOrder: 1, directTemporaryItems: [], subBaskets: [{
    id: "sub-na", basketId: "basket-pop", name: "NA", displayOrder: 1,
    mainLines: [{ id: "line-pop", mainLineId: "line-pop", basketId: "basket-pop", subBasketId: "sub-na", showByDefault: true,
      name: "POP false ceiling", displayOrder: 1, revisionId: "revision-pop", itemType: "main_line",
      inHouseBaseRatePaise: 115_000, pmcPricing: pmcPricingFixture(95_000), modeBaseRatesPaise: { pmc: 95_000, sub_vendor: 105_000, in_house: 115_000 }, tierPricing: zeroImpactTierPricingFixture({ pmc: 95_000, sub_vendor: 105_000, in_house: 115_000 }), uom: { id: "uom-sq", code: "SQFT", name: "sq ft", decimalScale: 2 } }],
    temporaryItems: [{ id: "line-cove", mainLineId: "line-cove", basketId: "basket-pop", subBasketId: "sub-na", showByDefault: true,
      name: "Cove in Gypsum", displayOrder: 2, revisionId: "revision-cove", itemType: "temporary",
      inHouseBaseRatePaise: 12_500, modeBaseRatesPaise: { pmc: 0, sub_vendor: 10_500, in_house: null }, uom: { id: "uom-rft", code: "RFT", name: "Rft", decimalScale: 1 } }]
  }, { id: "sub-unused", basketId: "basket-pop", name: "Unused Sub Basket", displayOrder: 2,
    mainLines: [], temporaryItems: [] }] }]
};

const rooms = [{ id: "room-living", typeId: "living", label: "Living & Dining", sqft: 300 }];
const moneyPaise = (value: number) => `₹${(value / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function LiveBuilder({ initialLines = [], editable = true, pricingModeEditable = editable, availableCatalogue = catalogue, roomList = rooms, onLinesChange, itemPresentation = "selected", validateExcluded = false, reviewContextKey = "current" }: {
  initialLines?: ConfiguredLineDraft[]; editable?: boolean; pricingModeEditable?: boolean; availableCatalogue?: EstimationCatalogue;
  roomList?: typeof rooms; onLinesChange?: (lines: ConfiguredLineDraft[]) => void; itemPresentation?: "selected" | "catalogue";
  validateExcluded?: boolean; reviewContextKey?: string;
}) {
  const [lines, setLines] = useState(initialLines);
  const [roomId, setRoomId] = useState(roomList[0]!.id);
  const update = (next: ConfiguredLineDraft[]) => { setLines(next); onLinesChange?.(next); };
  return <ConfiguredEstimateBuilder rooms={roomList} activeRoomId={roomId} onSelectRoom={setRoomId} catalogue={availableCatalogue}
    pricingModeEditable={pricingModeEditable} selectedMainBasketIds={new Set(availableCatalogue.items.map(basket => basket.id))} lines={lines} itemPresentation={itemPresentation} reviewContextKey={reviewContextKey}
    excludedReviewKeys={validateExcluded ? new Set(lines.filter(line => line.persistedId && !line.included &&
      (configuredQuantityUnits(line.quantity, line.uomDecimalScale, false) === null || parseSellingRate(line.rateInput).kind === "invalid")).map(line => line.key)) : undefined}
    onUpdateAvailableLine={(targetRoomId, target, change) => {
      const room = roomList.find(room => room.id === targetRoomId)!;
      const fresh = createConfiguredLine(availableCatalogue, room, target);
      if (fresh) update([...lines, updateConfiguredLinePricing(fresh, change)]);
    }}
    onUpdateLine={(key, change) => update(lines.map(line => line.key === key ? updateConfiguredLinePricing(line, change) : line))}
    onAddLine={target => {
      const room = roomList.find(room => room.id === roomId)!;
      const fresh = createConfiguredLine(availableCatalogue, room, target);
      if (!fresh) return false;
      const existing = lines.find(line => line.key === fresh.key);
      update(existing ? lines.map(line => line.key === fresh.key ? { ...line, included: true } : line) : [...lines, { ...fresh, included: true }]);
      return true;
    }}
    onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
    roomTotal={room => lines.filter(line => line.roomId === room).reduce((sum, line) => sum + (configuredLineAmountPaise(line) ?? 0), 0)}
    roomIcons={{}} moneyPaise={moneyPaise} editable={editable} />;
}
const chosen = () => configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), []).map(line => ({ ...line, included: true }));

describe("Main Line customization labels", () => {
  const props = () => ({
    rooms, activeRoomId: rooms[0]!.id, onSelectRoom: vi.fn(), catalogue,
    selectedMainBasketIds: new Set(["basket-pop"]), lines: chosen(), onUpdateLine: vi.fn(),
    onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
    roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true, pricingModeEditable: false
  });

  it("places the costing action beneath included Custom Main Lines only", async () => {
    const user = userEvent.setup();
    const input = props();
    const mainLine = input.lines.find(line => line.itemType === "main_line")!;
    const onAssign = vi.fn();
    const action = (line: ConfiguredLineDraft) => <button onClick={() => onAssign(line.key)}>Assign Designer for {line.mainLineName}</button>;
    const view = render(<ConfiguredEstimateBuilder {...input} renderCustomCostingAction={action} />);
    expect(screen.queryByRole("button", { name: /Assign Designer/ })).not.toBeInTheDocument();
    view.rerender(<ConfiguredEstimateBuilder {...input} renderCustomCostingAction={action}
      lines={input.lines.map(line => ({ ...line, customizationType: "custom" }))} />);
    const assign = screen.getByRole("button", { name: "Assign Designer for POP false ceiling" });
    expect(screen.getAllByRole("button", { name: /Assign Designer/ })).toHaveLength(1);
    expect(assign.closest(".configured-estimate-line")).toContainElement(screen.getByRole("radio", { name: /^Custom item type.*POP false ceiling/ }));
    assign.focus(); await user.keyboard("{Enter}"); expect(onAssign).toHaveBeenCalledWith(mainLine.key);
    view.rerender(<ConfiguredEstimateBuilder {...input} renderCustomCostingAction={action} itemPresentation="catalogue"
      lines={[{ ...mainLine, customizationType: "custom", included: false, persistedId: "saved-main" }]} />);
    expect(screen.queryByRole("button", { name: /Assign Designer/ })).not.toBeInTheDocument();
  });

  it("uses native keyboard radios and emits only metadata without requiring pricing-mode access", async () => {
    const user = userEvent.setup();
    const input = props();
    const view = render(<ConfiguredEstimateBuilder {...input} />);
    const group = screen.getByRole("group", { name: /Item type for .*POP false ceiling in Living & Dining/ });
    const standard = within(group).getByRole("radio", { name: /^Standard item type/ });
    expect(standard).toBeChecked();
    expect(standard).toBeEnabled();
    expect(screen.queryByRole("group", { name: /Item type for .*Cove in Gypsum/ })).not.toBeInTheDocument();
    standard.focus();
    await user.keyboard("{ArrowRight}");
    const mainLine = input.lines.find(line => line.itemType === "main_line")!;
    expect(input.onUpdateLine).toHaveBeenLastCalledWith(mainLine.key, { customizationType: "custom" });
    view.rerender(<ConfiguredEstimateBuilder {...input} lines={input.lines.map(line => line.key === mainLine.key
      ? { ...line, customizationType: "custom" } : line)} />);
    const custom = within(group).getByRole("radio", { name: /^Custom item type/ });
    expect(custom).toBeChecked();
    expect(standard).not.toBeChecked();
    custom.focus();
    await user.keyboard("{ArrowLeft}");
    expect(input.onUpdateLine).toHaveBeenLastCalledWith(mainLine.key, { customizationType: "standard" });
    expect(input.onUpdateLine).toHaveBeenCalledTimes(2);
  });

  it("keeps the same Main Line in different rooms in independent radio groups", async () => {
    const user = userEvent.setup();
    const first = props();
    const mainLine = first.lines.find(line => line.itemType === "main_line")!;
    first.lines = [{ ...mainLine, customizationType: "custom" }];
    const secondRoom = { ...rooms[0]!, id: "another-room", label: "Guest living room" };
    const secondLine = { ...mainLine, key: `${secondRoom.id}:${mainLine.mainLineId}`, roomId: secondRoom.id, roomName: secondRoom.label };
    const onSecondUpdate = vi.fn();
    render(<><ConfiguredEstimateBuilder {...first} />
      <ConfiguredEstimateBuilder {...first} rooms={[secondRoom]} activeRoomId={secondRoom.id} lines={[secondLine]} onUpdateLine={onSecondUpdate} /></>);
    const firstGroup = screen.getByRole("group", { name: /Item type for .*in Living & Dining/ });
    const secondGroup = screen.getByRole("group", { name: /Item type for .*in Guest living room/ });
    const firstCustom = within(firstGroup).getByRole("radio", { name: /^Custom item type/ });
    const secondCustom = within(secondGroup).getByRole("radio", { name: /^Custom item type/ });
    expect(firstCustom).toBeChecked();
    expect(within(secondGroup).getByRole("radio", { name: /^Standard item type/ })).toBeChecked();
    expect(firstCustom.getAttribute("name")).not.toBe(secondCustom.getAttribute("name"));
    await user.click(secondCustom);
    expect(onSecondUpdate).toHaveBeenCalledWith(secondLine.key, { customizationType: "custom" });
    expect(first.onUpdateLine).not.toHaveBeenCalled();
    expect(firstCustom).toBeChecked();
  });

  it("retains an excluded saved choice and does not include a row through its radios", async () => {
    const user = userEvent.setup();
    const input = props();
    const mainLine = input.lines.find(line => line.itemType === "main_line")!;
    render(<ConfiguredEstimateBuilder {...input} itemPresentation="catalogue"
      lines={[{ ...mainLine, persistedId: "saved-main", included: false, customizationType: "custom" }]} />);
    const group = screen.getByRole("group", { name: /Item type for .*POP false ceiling/ });
    expect(within(group).getByRole("radio", { name: /^Custom item type/ })).toBeChecked();
    within(group).getAllByRole("radio").forEach(radio => expect(radio).toBeDisabled());
    await user.click(within(group).getByRole("radio", { name: /^Standard item type/ }));
    expect(input.onUpdateLine).not.toHaveBeenCalled();
  });

  it.each(["loading", "stale", "error"] as const)("disables metadata editing when current Configuration is %s", availableItemsState => {
    render(<ConfiguredEstimateBuilder {...props()} availableItemsState={availableItemsState} />);
    const group = screen.getByRole("group", { name: /Item type for .*POP false ceiling/ });
    within(group).getAllByRole("radio").forEach(radio => expect(radio).toBeDisabled());
  });

  it.each(["read-only", "refreshing", "missing-source"] as const)("keeps %s rows locked", state => {
    const input = props();
    render(<ConfiguredEstimateBuilder {...input} editable={state !== "read-only"} refreshingAvailableItems={state === "refreshing"}
      lines={input.lines.map(line => state === "missing-source" ? { ...line, persistedId: `saved-${line.key}`, sourceMissing: true } : line)} />);
    const group = screen.getByRole("group", { name: /Item type for .*POP false ceiling/ });
    within(group).getAllByRole("radio").forEach(radio => expect(radio).toBeDisabled());
  });
});

describe("required recommendation selection", () => {
  it("explains the source and protects inclusion while preserving quantity and tier editing", async () => {
    const user = userEvent.setup();
    const lines = chosen();
    const required = lines.find(line => line.mainLineId === "line-cove")!;
    const onUpdateLine = vi.fn(), refresh = vi.fn();
    render(<ConfiguredEstimateBuilder rooms={rooms} activeRoomId={rooms[0]!.id} onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={new Set(["basket-pop"])} lines={lines} onUpdateLine={onUpdateLine}
      requiredBy={new Map([[required.key, ["POP false ceiling"]]])} recommendationMode="probable"
      requiredRecommendationIssue="Checking required items in Bedroom. Save is available after this check."
      onRefreshAvailableItems={refresh} refreshingAvailableItems={false} roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />);
    expect(screen.getByRole("checkbox", { name: "Include Cove in Gypsum in Living & Dining, required by POP false ceiling" })).toBeDisabled();
    expect(screen.getByText("Required by POP false ceiling. Remove the source item first to exclude this item.")).toBeVisible();
    const quantity = screen.getByRole("spinbutton", { name: /Quantity \(Rft\) for .*Cove in Gypsum in Living & Dining/ });
    expect(quantity).toBeEnabled();
    fireEvent.change(quantity, { target: { value: "7" } });
    expect(onUpdateLine).toHaveBeenCalledWith(required.key, { quantity: 7 });
    expect(screen.getByRole("radio", { name: /Signature tier for .*Cove in Gypsum in Living & Dining/ })).toBeEnabled();
    expect(screen.getByText("Checking required items in Bedroom. Save is available after this check.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Refresh required items" }));
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("Sales direct catalogue browsing", () => {
  it("filters POP Gypsum by room type in default browsing, search and the item picker when switching rooms", async () => {
    const user = userEvent.setup();
    const current = structuredClone(catalogue);
    const group = current.items[0]!.subBaskets[0]!;
    group.mainLines[0]!.applicableRoomCategories = ["bedroom", "living"];
    group.temporaryItems![0]!.applicableRoomCategories = ["kitchen"];
    const kitchen = { id: "k1", typeId: "kitchen", label: "Chef's workspace", sqft: 150 };
    const roomList = [...rooms, kitchen,
      { id: "bed1", typeId: "master", label: "Guest suite", sqft: 120 },
      { id: "bed2", typeId: "bedroom2", label: "North room", sqft: 100 },
      { id: "bal2", typeId: "balcony_bedroom2", label: "Bedroom terrace", sqft: 30 },
      { id: "tv-place", typeId: "tv_unit", label: "TV Unit", sqft: 0 }];
    group.mainLines.push({ ...group.mainLines[0]!, id: "television", mainLineId: "television",
      name: "Media console", applicableRoomCategories: ["tv_unit"] });
    render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" roomList={roomList} />);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling in/ })).toBeVisible();
    for (const room of roomList.slice(1)) {
      await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: new RegExp(room.label) }));
      expect(Boolean(screen.queryByRole("checkbox", { name: /POP false ceiling in/ }))).toBe(["master", "bedroom2"].includes(room.typeId));
      expect(Boolean(screen.queryByRole("checkbox", { name: /Cove in Gypsum in/ }))).toBe(room.typeId === "kitchen");
      expect(Boolean(screen.queryByRole("checkbox", { name: /Media console in/ }))).toBe(room.typeId === "tv_unit");
    }
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Chef's workspace/ }));
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "POP false ceiling");
    expect(screen.queryByRole("checkbox", { name: /POP false ceiling in/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add items" }));
    const choices = await selectPickerBranch(user, "POP / Gypsum", "NA");
    expect(within(choices).getByRole("option", { name: "Cove in Gypsum" })).toBeInTheDocument();
    expect(within(choices).queryByRole("option", { name: "POP false ceiling" })).toBeNull();
  });

  it("hides the entire inapplicable Sub-Basket and restores it on room switch or catalogue refresh", async () => {
    const user = userEvent.setup();
    const current = structuredClone(catalogue);
    const [gypsum, kitchenGroup] = current.items[0]!.subBaskets;
    gypsum!.name = "POP Gypsum";
    gypsum!.mainLines[0]!.applicableRoomCategories = ["bedroom", "living"];
    kitchenGroup!.temporaryItems = [{
      ...gypsum!.temporaryItems![0]!, subBasketId: kitchenGroup!.id,
      showByDefault: false, applicableRoomCategories: ["kitchen"]
    }];
    gypsum!.temporaryItems = [];
    kitchenGroup!.name = "Kitchen fittings";
    const roomList = [
      { id: "bed", typeId: "bedroom2", label: "Bedroom", sqft: 180 },
      { id: "kit", typeId: "kitchen", label: "Kitchen", sqft: 90 }
    ];
    const onRemoveSubBasket = vi.fn(), onUpdateLine = vi.fn();
    const props = {
      rooms: roomList, catalogue: current, selectedMainBasketIds: new Set(["basket-pop"]),
      lines: [], itemPresentation: "catalogue" as const, onUpdateLine, onRemoveSubBasket,
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true
    };
    function Builder({ availableCatalogue = current }: { availableCatalogue?: EstimationCatalogue }) {
      const [roomId, setRoomId] = useState("bed");
      return <ConfiguredEstimateBuilder {...props} catalogue={availableCatalogue} activeRoomId={roomId} onSelectRoom={setRoomId} />;
    }
    const view = render(<Builder />);
    expect(screen.getByRole("region", { name: "POP Gypsum" })).toBeVisible();
    const nav = within(screen.getByRole("navigation", { name: "Rooms" }));
    nav.getByRole("button", { name: /Kitchen/ }).focus();
    await user.keyboard("{Enter}");
    expect(screen.queryByText("POP Gypsum", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "POP Gypsum" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Kitchen fittings" })).not.toBeInTheDocument();
    await user.click(nav.getByRole("button", { name: /Bedroom/ }));
    expect(screen.getByRole("region", { name: "POP Gypsum" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Kitchen fittings" })).not.toBeInTheDocument();
    const refreshed = structuredClone(current);
    refreshed.items[0]!.subBaskets[0]!.mainLines[0]!.applicableRoomCategories = ["kitchen"];
    view.rerender(<Builder availableCatalogue={refreshed} />);
    expect(screen.queryByRole("region", { name: "POP Gypsum" })).not.toBeInTheDocument();
    expect(onRemoveSubBasket).not.toHaveBeenCalled();
    expect(onUpdateLine).not.toHaveBeenCalled();
  });

  it("hides an empty Balcony basket and shortcut until an optional item is added", async () => {
    const user = userEvent.setup(), changed = vi.fn(), current = structuredClone(catalogue);
    const group = current.items[0]!.subBaskets[0]!;
    group.name = "POP Gypsum";
    group.mainLines[0]!.applicableRoomCategories = ["bedroom"];
    Object.assign(group.temporaryItems![0]!, { showByDefault: false, applicableRoomCategories: ["balcony"] });
    const roomList = [{ id: "bed", typeId: "master", label: "Bedroom", sqft: 180 },
      { id: "bal", typeId: "balcony", label: "Balcony / Utility", sqft: 60 }];
    render(<LiveBuilder availableCatalogue={current} roomList={roomList} itemPresentation="catalogue" onLinesChange={changed} />);
    const filter = screen.getByRole("combobox", { name: "Filter Main Baskets" });
    await user.selectOptions(filter, "basket-pop");
    const nav = within(screen.getByRole("navigation", { name: "Rooms" }));
    await user.click(nav.getByRole("button", { name: /Balcony/ }));
    expect(filter).toHaveValue("all");
    expect(screen.queryByRole("region", { name: "POP Gypsum" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    const shortcuts = within(screen.getByRole("navigation", { name: "Jump to Main Basket" }));
    expect(shortcuts.queryByRole("button", { name: /POP/ })).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Add items" }));
    const add = await selectPickerLine(user, "POP / Gypsum", "POP Gypsum", "Cove in Gypsum");
    expect(within(pickerSelect("Main Line")).queryByRole("option", { name: "POP false ceiling" })).toBeNull();
    await user.click(add);
    expect(screen.getByRole("region", { name: "POP / Gypsum" })).toBeVisible();
    expect(shortcuts.getByRole("button", { name: /POP/ })).toBeVisible();
    expect(within(screen.getByRole("region", { name: "POP Gypsum" })).getByRole("checkbox", { name: /Cove/ })).toBeChecked();
    const subtotal = nav.getByRole("button", { name: /Balcony/ }).textContent;
    await user.click(nav.getByRole("button", { name: /Bedroom/ }));
    expect(screen.getByRole("checkbox", { name: /POP false ceiling in/ })).toBeVisible();
    await user.click(nav.getByRole("button", { name: /Balcony/ }));
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum in/ })).toBeChecked();
    expect(nav.getByRole("button", { name: /Balcony/ }).textContent).toBe(subtotal);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it.each(["direct", "sibling"] as const)("a %s item keeps its parent visible while its empty Sub-Basket is hidden", placement => {
    const current = structuredClone(catalogue), basket = current.items[0]!;
    const [group, sibling] = basket.subBaskets;
    group!.mainLines[0]!.showByDefault = false;
    const [source] = group!.temporaryItems!.splice(0);
    if (placement === "direct") basket.directTemporaryItems = [{ ...source!, subBasketId: null }];
    else sibling!.temporaryItems = [{ ...source!, subBasketId: sibling!.id }];
    render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" />);
    expect(screen.queryByRole("region", { name: "NA" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "POP / Gypsum" })).getByRole("checkbox", { name: /Cove/ })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Jump to Main Basket" })).getByRole("button", { name: /POP/ })).toBeVisible();
  });

  it("retains price, quantity and a disabled item type for an incompatible room assignment and allows removal", async () => {
    const current = structuredClone(catalogue);
    const saved = { ...chosen()[0]!, persistedId: "original", included: true, quantity: 7, rateInput: "123.45", customizationType: "custom" as const };
    current.items[0]!.subBaskets[0]!.mainLines[0]!.applicableRoomCategories = ["tv_unit"];
    const [retained] = buildConfiguredLines(current, rooms, new Set(["basket-pop"]), [saved]);
    expect(retained).toMatchObject({ persistedId: "original", included: true, roomMismatch: true, quantity: 7, rateInput: "123.45" });
    expect(createConfiguredLine(current, rooms[0]!, { mainLineId: saved.mainLineId, basketId: saved.mainBasketId, subBasketId: saved.subBasketId })).toBeNull();
    const changes = vi.fn();
    render(<LiveBuilder availableCatalogue={current} initialLines={[retained!]} itemPresentation="catalogue" onLinesChange={changes} />);
    const review = screen.getByRole("region", { name: "Room applicability review" });
    expect(review).toHaveTextContent("Before GST: Incomplete");
    expect(review).toHaveTextContent("Designer costing and approval required");
    const itemType = within(review).getByRole("group", { name: /Item type for .*POP false ceiling in Living & Dining/ });
    expect(within(itemType).getByRole("radio", { name: /^Custom item type/ })).toBeChecked();
    within(itemType).getAllByRole("radio").forEach(radio => expect(radio).toBeDisabled());
    await userEvent.click(within(itemType).getByRole("radio", { name: /^Standard item type/ }));
    expect(changes).not.toHaveBeenCalled();
    await userEvent.click(within(review).getByRole("button", { name: "Remove POP false ceiling from Living & Dining" }));
    expect(changes.mock.lastCall?.[0][0]).toMatchObject({ persistedId: "original", included: false, quantity: 7, rateInput: "123.45", customizationType: "custom" });
  });

  it("filters defaults before paging and search while keeping non-default choices in Add items", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue), changed = vi.fn();
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    current.items[0]!.subBaskets[0]!.temporaryItems = [];
    current.items[0]!.subBaskets[0]!.mainLines = Array.from({ length: 45 }, (_, index) => ({ ...source,
      id: `choice-${index}`, mainLineId: `choice-${index}`, name: `Ceiling choice ${index}`, showByDefault: index >= 24 }));
    render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" onLinesChange={changed} />);
    const group = screen.getByRole("region", { name: "NA" });
    expect(within(group).getAllByRole("checkbox")).toHaveLength(20);
    expect(within(group).getByText("0 selected · 21 shown")).toBeVisible();
    expect(screen.getByText("1–20 of 21")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /Ceiling choice 0 in/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(within(group).getAllByRole("checkbox")).toHaveLength(1);
    expect(within(group).getByRole("checkbox", { name: /Ceiling choice 44 in/ })).not.toBeChecked();
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Ceiling choice 0");
    expect(screen.getByText(/No available items match/)).toBeVisible();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Add items" }));
    const add = await selectPickerLine(user, "POP / Gypsum", "NA", "Ceiling choice 0");
    add.focus(); await user.keyboard("{Enter}");
    expect(screen.getByRole("checkbox", { name: /Ceiling choice 0 in/ })).toBeChecked();
    expect(changed.mock.lastCall?.[0]).toEqual([expect.objectContaining({ mainLineId: "choice-0", included: true })]);
    expect(screen.getByText("1 selected item")).toBeVisible();
  });

  it("hides empty groups once ready and preserves catalogue loading and retry feedback", () => {
    const current = structuredClone(catalogue);
    const mainLine = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    mainLine.showByDefault = false;
    delete current.items[0]!.subBaskets[0]!.temporaryItems![0]!.showByDefault;
    current.items[0]!.directTemporaryItems = [{ ...mainLine, id: "direct", mainLineId: "direct", itemType: "temporary", subBasketId: null }];
    const props = { rooms, activeRoomId: rooms[0]!.id, onSelectRoom: vi.fn(), catalogue: current, lines: [],
      selectedMainBasketIds: new Set(["basket-pop"]), itemPresentation: "catalogue" as const,
      onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    expect(screen.queryByRole("region", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add items" })).toBeEnabled();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    view.rerender(<ConfiguredEstimateBuilder {...props} availableItemsState="loading" />);
    expect(screen.queryByText("No default items are configured for this Sub-Basket.")).not.toBeInTheDocument();
    expect(screen.getByText("Loading available items…")).toBeVisible();
    view.rerender(<ConfiguredEstimateBuilder {...props} availableItemsState="error" />);
    expect(screen.getByRole("button", { name: "Retry available items" })).toBeVisible();
    expect(screen.queryByText("No default items are configured for this Sub-Basket.")).not.toBeInTheDocument();
    const unpriced = structuredClone(current);
    Object.assign(unpriced.items[0]!.subBaskets[0]!.mainLines[0]!, { showByDefault: true, hasConfiguredBasePrice: false });
    view.rerender(<ConfiguredEstimateBuilder {...props} catalogue={unpriced} />);
    expect(screen.queryByRole("region", { name: "NA" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("retains explicit edits while unused defaults disappear during refresh", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue), changed = vi.fn();
    const view = render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" onLinesChange={changed} />);
    fireEvent.change(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ }), { target: { value: "7" } });
    const next = structuredClone(current);
    next.items[0]!.subBaskets[0]!.mainLines[0]!.showByDefault = false;
    next.items[0]!.subBaskets[0]!.temporaryItems![0]!.showByDefault = false;
    view.rerender(<LiveBuilder availableCatalogue={next} itemPresentation="catalogue" onLinesChange={changed} />);
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(7);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    expect(screen.getByText("0 selected items")).toBeVisible();
    expect(changed).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("checkbox", { name: /POP false ceiling/ }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(7);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(changed.mock.lastCall?.[0]).toEqual([expect.objectContaining({ included: true, quantity: 7 })]);
  });

  it("returns focus to Add items when a focused unused preview is no longer a default", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue), changed = vi.fn();
    const view = render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" onLinesChange={changed} />);
    await user.click(screen.getByRole("spinbutton", { name: /Quantity.*Cove in Gypsum/ }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*Cove in Gypsum/ })).toHaveFocus();
    const next = structuredClone(current);
    next.items[0]!.subBaskets[0]!.temporaryItems![0]!.showByDefault = false;
    view.rerender(<LiveBuilder availableCatalogue={next} itemPresentation="catalogue" onLinesChange={changed} />);
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add items" })).toHaveFocus();
    expect(changed).not.toHaveBeenCalled();
  });

  it("defaults to description-only even when internal metadata is supplied", () => {
    const line = { ...chosen()[0]!, tierDescriptions: { signature: "Client finish." }, tierDetails: {
      signature: { specifications: [{ id: "internal-board", name: "Private specification", brands: [{ id: "brand", name: "Private brand" }] }] }
    } };
    render(<ConfiguredEstimateBuilder rooms={rooms} activeRoomId={rooms[0]!.id} onSelectRoom={vi.fn()} catalogue={catalogue}
      lines={[line]} selectedMainBasketIds={new Set(["basket-pop"])} onUpdateLine={vi.fn()}
      onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
      roomTotal={() => 105000} roomIcons={{}} moneyPaise={moneyPaise} editable={false} />);
    expect(screen.getByText("Client finish.")).toBeVisible();
    expect(screen.getByRole("region", { name: /^Signature description for/ }).textContent).toBe("Client finish.");
    expect(screen.queryByText(/Private specification|Private brand|Internal specifications/)).not.toBeInTheDocument();
  });

  it("shows only the active tier description as the Sales user changes tiers", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue), onLinesChange = vi.fn();
    const writes = [vi.spyOn(apiClient, "post"), vi.spyOn(apiClient, "patch"), vi.spyOn(apiClient, "put"), vi.spyOn(apiClient, "delete")];
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.applicableTiers = ["signature", "premium", "functional"];
    source.tierPricing = {
      signature: { modeBaseRatesPaise: { pmc: 95000, sub_vendor: 105000, in_house: 115000 } },
      premium: { modeBaseRatesPaise: { pmc: 85000, sub_vendor: 95000, in_house: 105000 } },
      functional: { modeBaseRatesPaise: { pmc: 75000, sub_vendor: 85000, in_house: 95000 } }
    };
    const resolvedModeDetails = { specifications: [{ id: "mode-board", name: "Mode board", brands: [{ id: "mode-brand", name: "Saint-Gobain" }] }] };
    source.tierDetails = {
      signature: resolvedModeDetails,
      premium: { specifications: [{ id: "board", name: "Premium board", brands: [{ id: "brand", name: "Knauf" }] }] },
      functional: resolvedModeDetails
    };
    source.tierDescriptions = { signature: "Signature ceiling finish.", premium: "Mode description with premium specifications.", functional: "Mode description with default specifications." };
    const line = createConfiguredLine(current, rooms[0]!, { mainLineId: source.mainLineId, basketId: source.basketId, subBasketId: source.subBasketId })!;
    render(<LiveBuilder availableCatalogue={current} initialLines={[{ ...line, included: true }]} onLinesChange={onLinesChange} />);
    const row = screen.getByRole("checkbox", { name: /Include POP false ceiling/ }).closest(".configured-estimate-line") as HTMLElement;
    const initialAmount = within(row).getByRole("status", { name: /Amount for/ }).textContent;
    const rate = within(row).getByRole("textbox", { name: /Selling rate/ });
    const initialRate = (rate as HTMLInputElement).value;
    const expectDescription = (tier: string, description: string) => {
      expect(within(row).getByRole("region", { name: new RegExp(`^${tier} description for`) }).textContent).toBe(description);
      expect(row).not.toHaveTextContent(/Mode board|Premium board|Saint-Gobain|Knauf/);
    };
    expectDescription("Signature", source.tierDescriptions.signature!);
    expect(within(row).getByRole("checkbox")).toBeChecked();
    expect(within(row).getByRole("spinbutton")).toHaveValue(1);
    expect(within(row).getByRole("status", { name: /Amount for/ })).toHaveTextContent(initialAmount!);
    expect(rate).toHaveValue(initialRate);
    expect(onLinesChange).not.toHaveBeenCalled();
    await user.click(within(row).getByRole("radio", { name: /Premium tier for/ }));
    expectDescription("Premium", source.tierDescriptions.premium!);
    expect(screen.queryByText(source.tierDescriptions.signature!)).not.toBeInTheDocument();
    expect(onLinesChange).toHaveBeenCalledTimes(1);
    await user.click(within(row).getByRole("radio", { name: /Functional tier for/ }));
    expectDescription("Functional", source.tierDescriptions.functional!);
    expect(screen.queryByText(source.tierDescriptions.premium!)).not.toBeInTheDocument();
    expect(onLinesChange).toHaveBeenCalledTimes(2);
    const functionalRate = (rate as HTMLInputElement).value;
    expect(row.querySelector("details, summary")).toBeNull();
    expect(within(row).getByRole("checkbox")).toBeChecked();
    expect(within(row).getByRole("spinbutton")).toHaveValue(1);
    expect(rate).toHaveValue(functionalRate);
    expect(onLinesChange).toHaveBeenCalledTimes(2);
    for (const write of writes) expect(write).not.toHaveBeenCalled();
  });

  it("shows read-only details directly while withholding stale, empty, manual, and excluded-row details", () => {
    const line = { ...chosen()[0]!, persistedId: "saved-pop", tierDescriptions: { signature: "Saved ceiling finish." }, tierDetails: {
      signature: { specifications: [{ id: "board", name: "Saved board", brands: [{ id: "brand", name: "Knauf" }] }] }
    } };
    const props = { rooms, activeRoomId: rooms[0]!.id, onSelectRoom: vi.fn(), catalogue,
      lines: [line], selectedMainBasketIds: new Set(["basket-pop"]), onUpdateLine: vi.fn(),
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => 105000, roomIcons: {}, moneyPaise, editable: false };
    const { container, rerender } = render(<ConfiguredEstimateBuilder {...props} />);
    expect(screen.getByText("Saved ceiling finish.")).toBeVisible();
    expect(container).not.toHaveTextContent(/Saved board|Knauf/);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...line, tierDescriptions: { signature: "  " } }]} />);
    expect(container.querySelector(".estimate-line-tier-details")).toBeNull();
    expect(container).not.toHaveTextContent(/Saved board|Knauf/);
    rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...line, sourceMissing: true }]} />);
    expect(container.querySelector(".estimate-line-tier-details")).toBeNull();
    expect(screen.queryByText("Saved ceiling finish.")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved board (Knauf)")).not.toBeInTheDocument();
    rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...line, applicableTiers: [] }]} />);
    expect(screen.queryByText("Saved ceiling finish.")).not.toBeInTheDocument();
    expect(container.querySelector(".estimate-line-tier-details")).toBeNull();
    rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...line, tierDetails: { signature: { specifications: [] } } }]} />);
    expect(screen.getByText("Saved ceiling finish.")).toBeVisible();
    rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...line, rateSource: "manual" }]} />);
    expect(screen.queryByText("Internal specifications")).not.toBeInTheDocument();
    expect(container.querySelector(".estimate-line-tier-details")).toBeNull();
    rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...line, included: false }]} />);
    expect(screen.queryByText("Internal specifications")).not.toBeInTheDocument();
    expect(container.querySelector(".estimate-line-tier-details")).toBeNull();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it.each(["catalogue", "selected"] as const)("keeps selected unpriced items in review with their amounts and rooms intact in %s presentation", itemPresentation => {
    const current = structuredClone(catalogue);
    current.items[0]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = false;
    const living = { ...chosen()[0]!, persistedId: "saved-living", quantity: 2, rateInput: "79", rateSource: "manual" as const };
    const kitchen = { ...living, key: "room-kitchen:line-pop", persistedId: "saved-kitchen", roomId: "room-kitchen", roomName: "Kitchen", quantity: 3, rateInput: "44" };
    const allRooms = [...rooms, { id: "room-kitchen", typeId: "kitchen", label: "Kitchen", sqft: 90 }];
    const onUpdateLine = vi.fn();
    const props = { rooms: allRooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue: current,
      lines: [living, kitchen], selectedMainBasketIds: new Set(["basket-pop"]), itemPresentation, onUpdateLine,
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: (id: string) => id === "room-living" ? 15800 : 13200,
      roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    const review = screen.getByRole("region", { name: "Items without a positive base price" });
    expect(within(review).getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(within(review).getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("93.22");
    expect(within(review).getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(2);
    expect(within(review).getByText(/current tier or pricing method has no usable configured price/)).toBeVisible();
    expect(screen.getByText("2 selected items")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Saved items unavailable in current Configuration" })).not.toBeInTheDocument();
    const group = screen.queryByRole("region", { name: "NA" });
    if (group) expect(within(group).queryByRole("checkbox", { name: /POP false ceiling/ })).not.toBeInTheDocument();
    view.rerender(<ConfiguredEstimateBuilder {...props} activeRoomId="room-kitchen" />);
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("51.92");
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(3);
    expect(onUpdateLine).not.toHaveBeenCalled();
    expect(living).toMatchObject({ included: true, persistedId: "saved-living", rateInput: "79" });
  });

  it("preserves historical selected presentation and keeps the draft review visible during temporary edit locks", () => {
    const current = structuredClone(catalogue);
    current.items[0]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = false;
    const props = { rooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue: current,
      lines: [{ ...chosen()[0]!, persistedId: "saved-line", hasConfiguredBasePrice: false }], selectedMainBasketIds: new Set(["basket-pop"]),
      onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: () => 105000,
      roomIcons: {}, moneyPaise, editable: false };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    expect(within(screen.getByRole("region", { name: "NA" })).getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(screen.queryByRole("region", { name: "Items without a positive base price" })).not.toBeInTheDocument();
    view.rerender(<ConfiguredEstimateBuilder {...props} filterUnpricedItems />);
    expect(screen.getByRole("region", { name: "Items without a positive base price" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("keeps excluded saved unpriced values reviewable without offering re-add or duplicating missing sources", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue);
    current.items[0]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = false;
    const saved = { ...chosen()[0]!, persistedId: "saved-line", included: false, quantity: 2, rateInput: "79" };
    const props = { rooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue: current,
      lines: [saved], selectedMainBasketIds: new Set(["basket-pop"]), onUpdateLine: vi.fn(),
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: () => 0,
      roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} itemPresentation="catalogue" />);
    const review = screen.getByRole("region", { name: "Items without a positive base price" });
    const inclusion = within(review).getByRole("checkbox", { name: /POP false ceiling/ });
    expect(inclusion).not.toBeChecked();
    expect(inclusion).toBeDisabled();
    await user.click(inclusion);
    expect(props.onUpdateLine).not.toHaveBeenCalled();
    view.rerender(<ConfiguredEstimateBuilder {...props} itemPresentation="catalogue" excludedReviewKeys={new Set([saved.key])} />);
    expect(screen.queryByRole("region", { name: "Items without a positive base price" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Excluded items needing review" })).getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    view.rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...saved, included: true, sourceMissing: true }]} />);
    expect(screen.queryByRole("region", { name: "Items without a positive base price" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Saved items unavailable in current Configuration" })).getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("shows an empty catalogue when every current line lacks a base without materializing selections", () => {
    const current = structuredClone(catalogue), onUpdateLine = vi.fn(), onUpdateAvailableLine = vi.fn();
    current.items[0]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = false;
    current.items[0]!.subBaskets[0]!.temporaryItems![0]!.hasConfiguredBasePrice = false;
    render(<ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={current}
      selectedMainBasketIds={new Set(["basket-pop"])} lines={[]} itemPresentation="catalogue"
      onUpdateLine={onUpdateLine} onUpdateAvailableLine={onUpdateAvailableLine} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
      roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "NA" })).not.toBeInTheDocument();
    expect(screen.getByText("0 selected items")).toBeVisible();
    expect(screen.queryByRole("navigation", { name: /item pages/ })).not.toBeInTheDocument();
    expect(onUpdateLine).not.toHaveBeenCalled();
    expect(onUpdateAvailableLine).not.toHaveBeenCalled();
  });

  it("filters unpriced choices before catalogue and picker paging and search, then updates after refresh", async () => {
    const user = userEvent.setup();
    const current = structuredClone(catalogue);
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    current.items[0]!.subBaskets[0]!.temporaryItems = [];
    current.items[0]!.subBaskets[0]!.mainLines = Array.from({ length: 45 }, (_, index) => ({ ...source,
      id: `priced-choice-${index}`, mainLineId: `priced-choice-${index}`, name: `Price choice ${index}`,
      hasConfiguredBasePrice: index >= 24 }));
    const props = { rooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue: current,
      lines: [], selectedMainBasketIds: new Set(["basket-pop"]), onUpdateLine: vi.fn(), onAddLine: vi.fn(() => true),
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} itemPresentation="catalogue" />);
    expect(screen.getByText("1–20 of 21")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /Price choice 0 in/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("checkbox", { name: /Price choice 44/ })).toBeVisible();
    const search = screen.getByRole("searchbox", { name: "Search estimate items" });
    await user.type(search, "Price choice 0");
    expect(screen.getByText(/No available items match/)).toBeVisible();
    const refreshed = structuredClone(current);
    refreshed.items[0]!.subBaskets[0]!.mainLines[0]!.hasConfiguredBasePrice = true;
    view.rerender(<ConfiguredEstimateBuilder {...props} catalogue={refreshed} itemPresentation="catalogue" />);
    expect(screen.getByRole("checkbox", { name: /Price choice 0 in/ })).toBeVisible();
    view.rerender(<ConfiguredEstimateBuilder {...props} itemPresentation="selected" />);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    const choices = await selectPickerBranch(user, "POP / Gypsum", "NA");
    expect(within(choices).queryByRole("option", { name: "Price choice 0" })).not.toBeInTheDocument();
    await user.selectOptions(choices, "Price choice 44");
    const withoutSelected = structuredClone(current);
    withoutSelected.items[0]!.subBaskets[0]!.mainLines[44]!.hasConfiguredBasePrice = false;
    view.rerender(<ConfiguredEstimateBuilder {...props} catalogue={withoutSelected} itemPresentation="selected" />);
    expect(within(choices).queryByRole("option", { name: "Price choice 44" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
    expect(props.onAddLine).not.toHaveBeenCalled();
  });

  it("removes an empty compact basket from groups, chips and filter choices while retaining excluded saved-row review", async () => {
    const user = userEvent.setup();
    const selected = { ...chosen()[0]!, persistedId: "saved-recommended-ceiling" };
    const props = { rooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue,
      selectedMainBasketIds: new Set(["basket-pop"]), browseMainBasketIds: new Set<string>(),
      lines: [selected], itemPresentation: "catalogue" as const,
      excludedReviewKeys: new Set([selected.key]), onUpdateLine: vi.fn(),
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => 105000, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    expect(screen.getByRole("region", { name: "POP / Gypsum" })).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter Main Baskets" }), "basket-pop");
    view.rerender(<ConfiguredEstimateBuilder {...props} lines={[{ ...selected, included: false, rateInput: "invalid" }]} />);

    expect(screen.queryByRole("region", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "NA" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Browse other items in POP / Gypsum" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Jump to Main Basket" })).queryByRole("button", { name: /POP \/ Gypsum/ })).not.toBeInTheDocument();
    const filter = screen.getByRole("combobox", { name: "Filter Main Baskets" });
    expect(within(filter).queryByRole("option", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    await waitFor(() => expect(filter).toHaveValue("all"));
    const review = screen.getByRole("region", { name: "Excluded items needing review" });
    expect(within(review).getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    expect(within(review).getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("invalid");
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("keeps explicitly browsable setup baskets visible without selected items", () => {
    render(<ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={new Set(["basket-pop"])} browseMainBasketIds={new Set(["basket-pop"])} lines={[]}
      itemPresentation="catalogue" onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
      roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />);
    expect(screen.getByRole("region", { name: "POP / Gypsum" })).toBeVisible();
    expect(screen.getByRole("region", { name: "NA" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    expect(within(screen.getByRole("combobox", { name: "Filter Main Baskets" })).getByRole("option", { name: "POP / Gypsum" })).toBeInTheDocument();
  });

  it.each(["catalogue", "selected"] as const)("hides an empty room's compact basket and preserves another room's items in %s mode", itemPresentation => {
    const allRooms = [...rooms, { id: "room-kitchen", typeId: "kitchen", label: "Kitchen", sqft: 90 }];
    const otherRoomLine = { ...chosen()[0]!, key: "room-kitchen:line-pop", roomId: "room-kitchen", roomName: "Kitchen", quantity: 3, rateInput: "875", rateSource: "manual" as const };
    const props = { rooms: allRooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue,
      selectedMainBasketIds: new Set(["basket-pop"]), browseMainBasketIds: new Set<string>(), lines: [otherRoomLine],
      itemPresentation, onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: (id: string) => id === "room-kitchen" ? 262500 : 0, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    expect(screen.queryByRole("region", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("combobox", { name: "Filter Main Baskets" })).queryByRole("option", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    view.rerender(<ConfiguredEstimateBuilder {...props} activeRoomId="room-kitchen" />);
    expect(screen.getByRole("region", { name: "POP / Gypsum" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(3);
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("1032.5");
    expect(screen.getByRole("button", { name: /Kitchen 90/ })).toHaveTextContent("₹2,625");
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("shows Sub Baskets and unchecked items immediately without materializing draft lines", () => {
    const onLinesChange = vi.fn();
    render(<LiveBuilder itemPresentation="catalogue" onLinesChange={onLinesChange} />);
    expect(screen.getByRole("region", { name: "NA" })).toBeVisible();
    expect(screen.queryByRole("region", { name: "Unused Sub Basket" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeChecked();
    expect(screen.getByText("0 selected items")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add items" })).toBeVisible();
    expect(onLinesChange).not.toHaveBeenCalled();
  });

  it("moves keyboard focus to the surviving basket toggle after compact Browse reveals unchecked choices", async () => {
    const user = userEvent.setup(), updateLine = vi.fn();
    function CompactBuilder() {
      const [browsed, setBrowsed] = useState(new Set<string>());
      return <ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={catalogue}
        selectedMainBasketIds={new Set(["basket-pop"])} browseMainBasketIds={browsed} lines={[chosen()[0]!]}
        itemPresentation="catalogue" onBrowseRecommendationBasket={basketId => { setBrowsed(new Set([basketId])); return true; }}
        onUpdateLine={updateLine} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
        roomTotal={() => 105000} roomIcons={{}} moneyPaise={moneyPaise} editable />;
    }
    render(<CompactBuilder />);
    const browse = screen.getByRole("button", { name: "Browse other items in POP / Gypsum" });
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    browse.focus(); await user.keyboard("{Enter}");
    expect(screen.queryByRole("button", { name: "Browse other items in POP / Gypsum" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal/ })).toHaveFocus();
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(screen.getByText("1 selected item")).toBeVisible();
    expect(updateLine).not.toHaveBeenCalled();
  });

  it.each(["focus moved", "room changed", "rejected"] as const)("does not restore compact Browse focus when %s before projection changes", async reason => {
    const user = userEvent.setup(), browseRequest = vi.fn(() => reason !== "rejected");
    const allRooms = [...rooms, { id: "room-kitchen", typeId: "kitchen", label: "Kitchen", sqft: 90 }];
    const props = { rooms: allRooms, activeRoomId: "room-living", onSelectRoom: vi.fn(), catalogue,
      selectedMainBasketIds: new Set(["basket-pop"]), browseMainBasketIds: new Set<string>(), lines: [chosen()[0]!],
      itemPresentation: "catalogue" as const, onBrowseRecommendationBasket: browseRequest,
      onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    const browse = screen.getByRole("button", { name: "Browse other items in POP / Gypsum" });
    browse.focus(); await user.keyboard("{Enter}");
    expect(browseRequest).toHaveBeenCalledExactlyOnceWith("basket-pop");
    expect(browse).toHaveFocus();
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    const search = screen.getByRole("searchbox", { name: "Search estimate items" });
    if (reason === "focus moved") await user.click(search);
    view.rerender(<ConfiguredEstimateBuilder {...props} activeRoomId={reason === "room changed" ? "room-kitchen" : "room-living"}
      browseMainBasketIds={new Set(["basket-pop"])} />);
    expect(screen.getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal/ })).not.toHaveFocus();
    if (reason === "focus moved") expect(search).toHaveFocus();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("reveals the exact required source across rooms, filters, collapsed groups and catalogue pages", async () => {
    const user = userEvent.setup();
    const allRooms = [...rooms, { id: "kitchen", typeId: "kitchen", label: "Kitchen", sqft: 90 }];
    const large = structuredClone(catalogue);
    const main = large.items[0]!.subBaskets[0]!.mainLines[0]!;
    large.items[0]!.subBaskets[0]!.mainLines = Array.from({ length: 25 }, (_, index) => ({
      ...main, id: `item-${index}`, mainLineId: `item-${index}`, displayOrder: index, name: `Ceiling ${index}`
    }));
    large.items.push({ id: "other", name: "Other basket", displayOrder: 2, subBaskets: [
      { id: "group", name: "Other group", basketId: "other", displayOrder: 1,
        mainLines: [{ ...main, id: "other", mainLineId: "other", name: "Other item", basketId: "other", subBasketId: "group" }] }
    ] });
    const lines = allRooms.map(room => ({ ...createConfiguredLine(large, room,
      { mainLineId: "item-23", basketId: "basket-pop", subBasketId: "sub-na" })!, included: true }));
    const update = vi.fn();
    function SourceReview() {
      const [roomId, setRoomId] = useState("room-living");
      const [review, setReview] = useState<{ roomId: string; mainLineId: string }>();
      const [viewState, setViewState] = useState(() => ({ ...createConfiguredEstimateViewState(),
        search: "Other item", basketFilter: "other", collapsedBasketIds: new Set(["basket-pop", "other"]),
        collapsedSubBasketIds: new Set(["basket-pop:sub-na"]) }));
      return <>
        <button onClick={() => { setRoomId("kitchen"); setReview({ roomId: "kitchen", mainLineId: "item-23" }); }}>Review source</button>
        <ConfiguredEstimateBuilder salesMeasurements rooms={allRooms} activeRoomId={roomId} onSelectRoom={setRoomId}
          catalogue={large} selectedMainBasketIds={new Set(["basket-pop", "other"])} lines={lines} itemPresentation="catalogue"
          viewState={viewState} onViewStateChange={setViewState} reviewTarget={review} onReviewHandled={() => setReview(undefined)}
          onUpdateLine={update} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
          roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />
      </>;
    }
    render(<SourceReview />);
    const review = screen.getByRole("button", { name: "Review source" });
    const search = screen.getByRole("searchbox", { name: "Search estimate items" });
    const row = () => screen.getByRole("group", { name: "Estimate item Ceiling 23 in Kitchen" });
    expect(screen.queryByRole("checkbox", { name: /Ceiling 23/ })).toBeNull();
    review.focus();
    await user.keyboard("{Enter}");
    expect(row()).toBeVisible();
    expect(row()).toHaveFocus();
    expect(search).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Filter Main Baskets" })).toHaveValue("all");
    expect(screen.getByText("21–26 of 26")).toBeVisible();
    expect(screen.getByRole("button", { name: /Expand Other basket/ })).toHaveAttribute("aria-expanded", "false");
    await user.tab();
    expect(screen.getByRole("checkbox", { name: "Include Ceiling 23 in Kitchen" })).toHaveFocus();
    await user.type(search, "Other item");
    expect(search).toHaveFocus();
    expect(search).toHaveValue("Other item");
    await user.click(review);
    expect(row()).toHaveFocus();
    expect(update).not.toHaveBeenCalled();
  });

  it("focuses a saved unavailable source once and leaves focus alone on subsequent renders", async () => {
    const user = userEvent.setup();
    const source = { ...chosen()[0]!, persistedId: "saved", sourceMissing: true };
    const props = { rooms, activeRoomId: source.roomId, onSelectRoom: vi.fn(), catalogue: { items: [], ineligibleLineCount: 1 },
      selectedMainBasketIds: new Set(["basket-pop"]), lines: [source], itemPresentation: "catalogue" as const,
      reviewTarget: { roomId: source.roomId, mainLineId: source.mainLineId }, onUpdateLine: vi.fn(),
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder salesMeasurements {...props} />);
    expect(screen.getByRole("group", { name: "Estimate item POP false ceiling in Living & Dining" })).toHaveFocus();
    const search = screen.getByRole("searchbox", { name: "Search estimate items" });
    await user.click(search);
    view.rerender(<ConfiguredEstimateBuilder salesMeasurements {...props} lines={[{ ...source }]} />);
    expect(search).toHaveFocus();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("reveals a recommended item beyond the first catalogue page while preserving unrelated collapsed groups", async () => {
    const user = userEvent.setup(), selectedTarget = vi.fn();
    const large = structuredClone(catalogue);
    large.items[0]!.subBaskets[0]!.mainLines = Array.from({ length: 45 }, (_, index) => ({
      ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, id: `choice-${index}`, mainLineId: `choice-${index}`,
      name: `Ceiling choice ${index}`, displayOrder: index
    }));
    large.items[0]!.subBaskets[0]!.temporaryItems = [];
    large.items.push({ id: "basket-other", name: "Other basket", displayOrder: 2,
      subBaskets: [{ id: "sub-other", basketId: "basket-other", name: "Other group", displayOrder: 1,
        mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, id: "other", mainLineId: "other",
          name: "Other item", basketId: "basket-other", subBasketId: "sub-other" }] }] });
    const target = { mainLineId: "choice-25", basketId: "basket-pop", subBasketId: "sub-na" };
    const source = { ...createConfiguredLine(large, rooms[0]!, { ...target, mainLineId: "choice-0" })!, included: true };
    function RecommendationBuilder() {
      const [lines, setLines] = useState([source]);
      const [viewState, setViewState] = useState(() => ({ ...createConfiguredEstimateViewState(),
        search: "Other item", basketFilter: "basket-other",
        collapsedBasketIds: new Set(["basket-pop", "basket-other"]),
        collapsedSubBasketIds: new Set(["basket-pop:sub-na", "basket-pop:sub-unused", "basket-other:sub-other"]) }));
      const recommendation: RoomRecommendationView = { stale: false, historicalSources: [], guidance: [], decisions: [{
        key: "recommended-choice", kind: "main_line", requirement: "must", name: "Ceiling choice 25",
        basketName: "POP / Gypsum", subBasketName: "NA", available: true,
        selected: lines.some(line => line.mainLineId === target.mainLineId && line.included), completionRequired: false,
        unavailableChildCount: 0, target, children: [],
        reasons: [{ ruleId: "rule-choice", sourceId: "choice-0", sourceName: "Ceiling choice 0", reason: "Complete the selected work.", requirement: "must" }]
      }] };
      return <ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={large}
        selectedMainBasketIds={new Set(["basket-pop", "basket-other"])} lines={lines} itemPresentation="catalogue"
        viewState={viewState} onViewStateChange={setViewState} recommendationSourceCount={1} recommendationView={recommendation}
        onSelectRecommendedLine={chosenTarget => {
          selectedTarget(chosenTarget);
          setLines(current => [...current, { ...createConfiguredLine(large, rooms[0]!, chosenTarget)!, included: true }]);
          return true;
        }} onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
        roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />;
    }
    render(<RecommendationBuilder />);
    expect(screen.getByRole("searchbox", { name: "Search estimate items" })).toHaveValue("Other item");
    expect(screen.getByRole("combobox", { name: "Filter Main Baskets" })).toHaveValue("basket-other");
    const add = screen.getByRole("button", { name: "Add Ceiling choice 25" });
    add.focus(); await user.keyboard("{Enter}");
    expect(selectedTarget).toHaveBeenCalledExactlyOnceWith(target);
    expect(screen.getByRole("checkbox", { name: /Ceiling choice 25/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Ceiling choice 25/ })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /Ceiling choice 0 / })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Ceiling choice 25" })).toHaveFocus();
    expect(screen.getByRole("searchbox", { name: "Search estimate items" })).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Filter Main Baskets" })).toHaveValue("all");
    expect(screen.getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /Expand Other basket, subtotal/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Unused Sub Basket" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "NA" })).getByRole("button", { name: /NA.*selected/ }))
      .toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("2 selected items")).toBeVisible();
  });

  it("blocks price edits and keeps selection independent across rooms", async () => {
    const user = userEvent.setup(), onLinesChange = vi.fn();
    render(<LiveBuilder itemPresentation="catalogue" roomList={[...rooms, { id: "room-kitchen", typeId: "kitchen", label: "Kitchen", sqft: 90 }]} onLinesChange={onLinesChange} />);
    const rate = screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ });
    fireEvent.change(rate, { target: { value: "777" } });
    expect(rate).toBeDisabled();
    expect(onLinesChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Kitchen 90/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("1239");
    await user.click(screen.getByRole("checkbox", { name: /Cove in Gypsum/ }));
    await user.click(screen.getByRole("button", { name: /Living & Dining 300/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("1239");
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeChecked();
    const selected = screen.getByRole("checkbox", { name: /POP false ceiling/ });
    selected.focus(); await user.keyboard(" ");
    expect(selected).toBeChecked();
    await user.keyboard(" ");
    expect(selected).not.toBeChecked();
    expect(selected).toHaveFocus();
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("1239");
    expect(onLinesChange.mock.lastCall?.[0]).toHaveLength(2);
    expect(onLinesChange.mock.lastCall?.[0].find((line: ConfiguredLineDraft) => line.roomId === "room-kitchen")).toMatchObject({ mainLineId: "line-cove", included: true });
  });

  it("uses main search, filter and basket jumps for never-selected rows", async () => {
    const user = userEvent.setup(), onLinesChange = vi.fn();
    const both = structuredClone(catalogue);
    both.items.push({ id: "basket-paint", name: "Painting", displayOrder: 2, subBaskets: [{ id: "sub-walls", basketId: "basket-paint", name: "Walls", displayOrder: 1,
      mainLines: [{ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, id: "line-paint", mainLineId: "line-paint", basketId: "basket-paint", subBasketId: "sub-walls", name: "Wall painting" }] }] });
    render(<LiveBuilder itemPresentation="catalogue" availableCatalogue={both} onLinesChange={onLinesChange} />);
    expect(screen.getByRole("checkbox", { name: /Wall painting/ })).not.toBeChecked();
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Cove");
    expect(screen.getByRole("checkbox", { name: /Cove in Gypsum/ })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /POP false ceiling/ })).not.toBeInTheDocument();
    const jump = within(screen.getByRole("navigation", { name: "Jump to Main Basket" })).getByRole("button", { name: /Painting/ });
    await user.click(jump);
    expect(screen.getByRole("searchbox", { name: "Search estimate items" })).toHaveValue("");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter Main Baskets" }), "basket-paint");
    expect(screen.getByRole("checkbox", { name: /Wall painting/ })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Collapse Painting/ }));
    expect(screen.queryByRole("checkbox", { name: /Wall painting/ })).not.toBeInTheDocument();
    await user.click(jump);
    expect(screen.getByRole("checkbox", { name: /Wall painting/ })).toBeVisible();
    expect(onLinesChange).not.toHaveBeenCalled();
  });

  it("bounds a thousand available rows per group and searches before paging", async () => {
    const user = userEvent.setup(), onLinesChange = vi.fn();
    const large = structuredClone(catalogue);
    large.items[0]!.subBaskets[0]!.mainLines = Array.from({ length: 1000 }, (_, index) => ({ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!, id: `line-${index}`, mainLineId: `line-${index}`, name: `Ceiling choice ${index}` }));
    large.items[0]!.subBaskets[0]!.temporaryItems = [];
    render(<LiveBuilder itemPresentation="catalogue" availableCatalogue={large} onLinesChange={onLinesChange} />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(20);
    expect(screen.queryByRole("region", { name: "Unused Sub Basket" })).not.toBeInTheDocument();
    expect(screen.getAllByText("0 selected · 1000 shown")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("checkbox", { name: "Include Ceiling choice 20 in Living & Dining" })).toBeVisible();
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Ceiling choice 999");
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: "Include Ceiling choice 999 in Living & Dining" })).toBeVisible();
    expect(onLinesChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: "Include Ceiling choice 999 in Living & Dining" }));
    expect(onLinesChange.mock.lastCall?.[0]).toEqual([expect.objectContaining({ mainLineId: "line-999", included: true })]);
    await user.clear(screen.getByRole("searchbox", { name: "Search estimate items" }));
    expect(screen.getByRole("checkbox", { name: "Include Ceiling choice 0 in Living & Dining" })).toBeVisible();
    expect(screen.getAllByRole("checkbox")).toHaveLength(20);
  });

  it.each(["loading", "error", "stale"] as const)("keeps rows visible but blocks new edits while catalogue is %s", (availableItemsState) => {
    const onUpdateAvailableLine = vi.fn();
    render(<ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={new Set(["basket-pop"])} lines={[]} itemPresentation="catalogue" onUpdateAvailableLine={onUpdateAvailableLine}
      onUpdateLine={vi.fn()} onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} availableItemsState={availableItemsState}
      roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toBeDisabled();
    expect(screen.getByText(availableItemsState === "loading" ? "Loading available items…" : availableItemsState === "error" ? "Available items could not be refreshed. Your selections are preserved." : "Available items are out of date. Refresh before selecting more items.")).toBeVisible();
    expect(onUpdateAvailableLine).not.toHaveBeenCalled();
  });

  it("retains unchecked rows during a transient editing lock", () => {
    const view = render(<LiveBuilder itemPresentation="catalogue" />);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeEnabled();
    view.rerender(<LiveBuilder itemPresentation="catalogue" editable={false} />);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    expect(screen.getByRole("region", { name: "NA" })).toBeVisible();
  });

  it.each(["selected", "catalogue"] as const)("keeps saved exclusions needing correction in one editor until review finishes in %s mode", async (itemPresentation) => {
    function ReviewingBuilder() {
      const [lines, setLines] = useState([{ ...chosen()[0]!, persistedId: "saved-pop", included: false, quantity: -1 }]);
      return <ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={catalogue}
        selectedMainBasketIds={new Set(["basket-pop"])} lines={lines} itemPresentation={itemPresentation}
        excludedReviewKeys={new Set(lines.filter(line => line.quantity < 0).map(line => line.key))}
        onUpdateLine={(key, change) => setLines(current => current.map(line => line.key === key ? { ...line, ...change } : line))}
        onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />;
    }
    render(<ReviewingBuilder />);
    const review = screen.getByRole("region", { name: "Excluded items needing review" });
    expect(screen.getAllByRole("checkbox", { name: /POP false ceiling/ })).toHaveLength(1);
    expect(within(review).getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    fireEvent.change(within(review).getByRole("spinbutton", { name: /Quantity/ }), { target: { value: "4" } });
    expect(screen.getAllByRole("checkbox", { name: /POP false ceiling/ })).toHaveLength(1);
    expect(within(review).getByRole("spinbutton", { name: /Quantity/ })).toHaveValue(4);
    await userEvent.click(within(review).getByRole("button", { name: "Finish reviewing excluded items" }));
    expect(screen.queryByRole("region", { name: "Excluded items needing review" })).not.toBeInTheDocument();
    if (itemPresentation === "catalogue") {
      expect(within(screen.getByRole("region", { name: "NA" })).getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
      expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(4);
    } else {
      expect(screen.queryByRole("checkbox", { name: /POP false ceiling/ })).not.toBeInTheDocument();
    }
  });

  it("keeps a changed saved source in its correction section without a new catalogue copy", () => {
    const saved = { ...chosen()[0]!, persistedId: "saved-pop", sourceMissing: true, subBasketId: "old-sub", subBasketName: "Previous grouping", rateInput: "777", rateSource: "manual" as const };
    render(<LiveBuilder itemPresentation="catalogue" initialLines={[saved]} />);
    const unavailable = screen.getByRole("region", { name: "Saved items unavailable in current Configuration" });
    expect(screen.getAllByRole("checkbox", { name: /POP false ceiling/ })).toHaveLength(1);
    expect(within(unavailable).getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("916.86");
    expect(within(screen.getByRole("region", { name: "NA" })).queryByRole("checkbox", { name: /POP false ceiling/ })).not.toBeInTheDocument();
  });

  it("keeps a saved excluded quantity editor mounted while clearing and typing its replacement", async () => {
    const user = userEvent.setup(), onLinesChange = vi.fn();
    render(<LiveBuilder itemPresentation="catalogue" validateExcluded initialLines={[{ ...chosen()[0]!, persistedId: "saved-pop", included: false, quantity: 2 }]} onLinesChange={onLinesChange} />);
    const quantity = screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ });
    await user.clear(quantity);
    expect(quantity).toHaveFocus();
    expect(quantity).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toBe(quantity);
    expect(screen.queryByRole("region", { name: "Excluded items needing review" })).not.toBeInTheDocument();
    await user.type(quantity, "4");
    expect(quantity).toHaveFocus();
    expect(quantity).toHaveValue(4);
    expect(screen.getAllByRole("checkbox", { name: /POP false ceiling/ })).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).not.toBeChecked();
    expect(onLinesChange.mock.lastCall?.[0]).toEqual([expect.objectContaining({ persistedId: "saved-pop", included: false, quantity: 4 })]);
  });

  it("preserves a malformed saved excluded price for review without enabling rate entry", () => {
    render(<LiveBuilder itemPresentation="catalogue" validateExcluded initialLines={[{ ...chosen()[0]!, persistedId: "saved-pop", included: false, rateInput: "bad" }]} />);
    const review = screen.getByRole("region", { name: "Excluded items needing review" });
    const rate = within(review).getByRole("textbox", { name: /Selling rate.*POP false ceiling/ });
    expect(rate).toBeDisabled();
    expect(rate).toHaveValue("bad");
    expect(rate).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(rate, { target: { value: "99" } });
    expect(rate).toHaveValue("bad");
    expect(screen.getAllByRole("checkbox", { name: /POP false ceiling/ })).toHaveLength(1);
    expect(within(review).getByText("1 to review")).toBeVisible();
  });

  it("keeps checkbox focus when deselecting a saved row with an invalid value", async () => {
    const user = userEvent.setup();
    render(<LiveBuilder itemPresentation="catalogue" validateExcluded initialLines={[{ ...chosen()[0]!, persistedId: "saved-pop", quantity: Number.NaN }]} />);
    const inclusion = screen.getByRole("checkbox", { name: /POP false ceiling/ });
    inclusion.focus(); await user.keyboard(" ");
    expect(inclusion).toHaveFocus();
    expect(inclusion).not.toBeChecked();
    expect(screen.getAllByRole("checkbox", { name: /POP false ceiling/ })).toHaveLength(1);
  });
});

describe("selected project items and inline picker", () => {
  it("browses unselected baskets and their own sub baskets without changing selection", async () => {
    const user = userEvent.setup(), onAddLine = vi.fn(() => true);
    const available = structuredClone(catalogue);
    available.items.push({ id: "basket-wood", name: "Woodwork", displayOrder: 2,
      subBaskets: [{ id: "sub-doors", basketId: "basket-wood", name: "Doors", displayOrder: 1,
        mainLines: [{ ...available.items[0]!.subBaskets[0]!.mainLines[0]!, id: "wood-door", mainLineId: "wood-door",
          basketId: "basket-wood", subBasketId: "sub-doors", name: "Wooden door" }] }] });
    const props = { rooms, activeRoomId: rooms[0]!.id, onSelectRoom: vi.fn(), catalogue: available,
      selectedMainBasketIds: new Set(["basket-pop"]), lines: chosen().slice(0, 1), onUpdateLine: vi.fn(), onAddLine,
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: () => 0,
      roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    const sub = pickerSelect("Sub Basket"), line = pickerSelect("Main Line");
    expect(sub).toBeDisabled();
    expect(line).toBeDisabled();
    const add = await selectPickerLine(user, "Woodwork", "Doors", "Wooden door");
    expect(within(sub).queryByRole("option", { name: "NA" })).not.toBeInTheDocument();
    await user.selectOptions(pickerSelect("Main Basket"), "POP / Gypsum");
    expect(line).toBeDisabled();
    expect(add).toBeDisabled();
    expect(within(sub).queryByRole("option", { name: "Doors" })).not.toBeInTheDocument();
    expect(onAddLine).not.toHaveBeenCalled();
    await user.click(await selectPickerLine(user, "Woodwork", "Doors", "Wooden door"));
    expect(onAddLine).toHaveBeenCalledExactlyOnceWith({ mainLineId: "wood-door", basketId: "basket-wood", subBasketId: "sub-doors" });
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await selectPickerLine(user, "POP / Gypsum", "NA", "Cove in Gypsum");
    view.rerender(<ConfiguredEstimateBuilder {...props} availableItemsState="error" />);
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    view.rerender(<ConfiguredEstimateBuilder {...props} editable={false} />);
    expect(screen.queryByRole("button", { name: "Close item picker" })).not.toBeInTheDocument();
  });

  it("resets the Main Line when switching between a group and same-named direct choice", async () => {
    const user = userEvent.setup(), changes = vi.fn(), current = structuredClone(catalogue);
    const basket = current.items[0]!;
    basket.directTemporaryItems = [{ ...basket.subBaskets[0]!.temporaryItems![0]!, id: "direct-cove",
      mainLineId: "direct-cove", subBasketId: null }];
    render(<LiveBuilder availableCatalogue={current} onLinesChange={changes} />);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    const add = await selectPickerLine(user, "POP / Gypsum", "NA", "Cove in Gypsum");
    await user.selectOptions(pickerSelect("Sub Basket"), "Direct items");
    expect(add).toBeDisabled();
    expect(changes).not.toHaveBeenCalled();
    await user.selectOptions(pickerSelect("Main Line"), "Cove in Gypsum");
    await user.click(add);
    expect(changes.mock.lastCall?.[0]).toEqual([expect.objectContaining({
      mainLineId: "direct-cove", subBasketId: null, roomId: "room-living", included: true
    })]);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    expect(await selectPickerLine(user, "POP / Gypsum", "Direct items", "Cove in Gypsum")).toBeDisabled();
    expect(await selectPickerLine(user, "POP / Gypsum", "NA", "Cove in Gypsum")).toBeEnabled();
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it("keeps empty rooms navigable and adds only the chosen item in the active room", async () => {
    const user = userEvent.setup();
    const onLinesChange = vi.fn();
    render(<LiveBuilder roomList={[...rooms, { id: "room-bed", typeId: "bedroom", label: "Bedroom", sqft: 150 }]} onLinesChange={onLinesChange} />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Unused Sub Basket" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "POP / Gypsum", "NA", "POP false ceiling"));
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    expect(onLinesChange.mock.lastCall?.[0]).toEqual([expect.objectContaining({ roomId: "room-living", included: true })]);
    await user.click(screen.getByRole("button", { name: /Bedroom/ }));
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
  it("offers every eligible line in a thousand-item branch without materializing drafts", async () => {
    const user = userEvent.setup();
    const large = structuredClone(catalogue);
    large.items[0]!.subBaskets[0]!.mainLines = Array.from({ length: 1000 }, (_, index) => ({ ...catalogue.items[0]!.subBaskets[0]!.mainLines[0]!,
      id: `line-${index}`, mainLineId: `line-${index}`, name: `Ceiling choice ${index}` }));
    large.items[0]!.subBaskets[0]!.temporaryItems = [];
    expect(buildConfiguredLines(large, rooms, new Set(["basket-pop"]), [])).toEqual([]);
    render(<LiveBuilder availableCatalogue={large} />);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "POP / Gypsum", "NA", "Ceiling choice 999"));
    expect(screen.getByRole("checkbox", { name: /Ceiling choice 999/ })).toBeChecked();
  });
  it("reveals an added optional line on its actual estimate page", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue);
    const group = current.items[0]!.subBaskets[0]!;
    const [source] = group.mainLines;
    group.temporaryItems = [];
    group.mainLines = Array.from({ length: 25 }, (_, index) => ({
      ...source!, id: `page-${index}`, mainLineId: `page-${index}`, displayOrder: index,
      name: `Finish ${index}`, showByDefault: index !== 24
    }));
    render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" />);
    expect(screen.getByText("1–20 of 24")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "POP / Gypsum", "NA", "Finish 24"));
    expect(screen.getByText("21–25 of 25")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Finish 24 in/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Add items" })).toHaveFocus();
  });

  it("restores an excluded saved row with its manual quantity and mode choices", async () => {
    const user = userEvent.setup();
    const saved = { ...chosen()[0]!, persistedId: "saved-pop", included: false, quantity: 4, classification: "special" as const,
      pricingMode: "pmc" as const, rateInput: "777", rateSource: "manual" as const };
    const onLinesChange = vi.fn();
    render(<LiveBuilder initialLines={[saved]} onLinesChange={onLinesChange} />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add items" }));
    await user.click(await selectPickerLine(user, "POP / Gypsum", "NA", "POP false ceiling"));
    expect(onLinesChange.mock.lastCall?.[0]).toEqual([expect.objectContaining({ persistedId: "saved-pop", included: true, quantity: 4, pricingMode: "pmc", rateInput: "777" })]);
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
  });
  it("keeps Configuration prices read-only through quantity edits", async () => {
    const user = userEvent.setup();
    render(<LiveBuilder initialLines={[{ ...chosen()[0]!, classification: "special" }]} />);
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    const rate = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toHaveValue("224.2");
    expect(rate).toBeDisabled();
    fireEvent.change(rate, { target: { value: "999" } });
    await user.click(screen.getByRole("button", { name: /Increase quantity/ }));
    expect(rate).toHaveValue("224.2");
    expect(screen.getByRole("spinbutton", { name: /Quantity/ })).toHaveValue(2);
  });
  it("removes the canonical Sub Basket despite filtered and collapsed siblings", async () => {
    const user = userEvent.setup(), onRemoveSubBasket = vi.fn();
    render(<ConfiguredEstimateBuilder rooms={rooms} activeRoomId="room-living" onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={new Set(["basket-pop"])} lines={chosen()} onUpdateLine={vi.fn()} onRemoveSubBasket={onRemoveSubBasket}
      onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false} roomTotal={() => 0} roomIcons={{}} moneyPaise={moneyPaise} editable />);
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "POP false");
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    const group = screen.getByRole("region", { name: "NA" });
    await user.click(within(group).getByRole("button", { name: /NA.*2 items/ }));
    await user.click(screen.getByRole("button", { name: "Remove NA Sub Basket from Living & Dining" }));
    expect(onRemoveSubBasket).toHaveBeenCalledExactlyOnceWith({ roomId: "room-living", mainBasketId: "basket-pop", subBasketId: "sub-na" });
  });
  it("retains unavailable included saved scope and keeps excluded scope out of the estimate", () => {
    const saved = { ...chosen()[0]!, persistedId: "saved-pop", sourceMissing: true };
    render(<LiveBuilder initialLines={[saved, { ...chosen()[1]!, persistedId: "saved-cove", included: false }]} editable={false} />);
    const region = screen.getByRole("region", { name: "Saved items unavailable in current Configuration" });
    expect(within(region).getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(within(region).getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: /Cove in Gypsum/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add items" })).not.toBeInTheDocument();
  });
  it("keeps historical zero prices visible while blocking rate entry", async () => {
    const user = userEvent.setup(), onLinesChange = vi.fn();
    render(<LiveBuilder initialLines={[{ ...chosen()[0]!, persistedId: "legacy-zero", rateInput: "0", rateSource: "manual" }]} onLinesChange={onLinesChange} />);
    const rate = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toBeDisabled();
    await user.type(rate, "900");
    fireEvent.change(rate, { target: { value: "900" } });
    expect(rate).toHaveValue("0");
    expect(rate).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByLabelText(/Amount for POP/)).toHaveTextContent("₹0");
    expect(onLinesChange).not.toHaveBeenCalled();
  });

});


describe("selected item editing regressions", () => {
  it("resets the item pane when changing rooms while retaining item inclusion", () => {
    const allRooms = [...rooms, { id: "room-bed", typeId: "master", label: "Bedroom", sqft: 200 }];
    const lines = configuredLineFixtures(catalogue, allRooms, new Set(["basket-pop"]), [])
      .map((line) => ({ ...line, included: true }));
    const props = { rooms: allRooms, onSelectRoom: vi.fn(), catalogue, selectedMainBasketIds: new Set(["basket-pop"]), lines,
      onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false, roomTotal: () => 0,
      roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} activeRoomId="room-living" />);
    screen.getByRole("region", { name: "Estimate items for Living & Dining" }).scrollTop = 220;
    view.rerender(<ConfiguredEstimateBuilder {...props} activeRoomId="room-bed" />);
    const pane = screen.getByRole("region", { name: "Estimate items for Bedroom" });
    expect(pane.scrollTop).toBe(0);
    expect(within(pane).getByRole("checkbox", { name: /POP false ceiling/ })).toBeChecked();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("opens a row action outside the scrolling boundary and restores its trigger without changing scroll", async () => {
    const user = userEvent.setup();
    const initialLines = configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])
      .map((line) => ({ ...line, included: true, quantity: 3 }));
    render(<LiveBuilder initialLines={initialLines} />);
    const pane = screen.getByRole("region", { name: "Estimate items for Living & Dining" });
    pane.scrollTop = 300;
    const trigger = screen.getByRole("button", { name: "More options for POP false ceiling" });
    await user.click(trigger);
    const menu = screen.getByRole("group", { name: "Options for POP false ceiling" });
    expect(pane).not.toContainElement(menu);
    expect(within(menu).getByRole("button", { name: "Remove from estimate" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Options for POP false ceiling" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(pane.scrollTop).toBe(300);
    await user.click(trigger);
    await user.tab({ shift: true });
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("group", { name: "Options for POP false ceiling" })).not.toBeInTheDocument();
    await user.click(trigger);
    await user.tab();
    expect(screen.getByRole("button", { name: "Reset quantity" })).toHaveFocus();
    await user.tab();
    expect(screen.queryByRole("group", { name: "Options for POP false ceiling" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("checkbox", { name: "Include Cove in Gypsum in Living & Dining" })).toHaveFocus();
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "Reset quantity" }));
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toHaveValue(1);
    expect(trigger).toHaveFocus();
    expect(pane.scrollTop).toBe(300);
  });

  it("keeps tiers selectable with PMC off and on, clearing unavailable prices without switching methods", async () => {
    const user = userEvent.setup(), current = structuredClone(catalogue), changed = vi.fn();
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.applicableTiers = ["signature", "premium", "functional"];
    source.tierPricing = {
      signature: { pmcPricing: pmcPricingFixture(95000), modeBaseRatesPaise: { pmc: 95000, sub_vendor: 105000, in_house: null } },
      premium: { pmcPricing: pmcPricingFixture(24000), modeBaseRatesPaise: { pmc: 24000, sub_vendor: null, in_house: null } },
      functional: { modeBaseRatesPaise: { pmc: null, sub_vendor: 36000, in_house: null } }
    };
    const initial = configuredLineFixtures(current, rooms, new Set(["basket-pop"]), [])[0]!;
    render(<LiveBuilder availableCatalogue={current} initialLines={[{ ...initial, included: true }]} onLinesChange={changed} />);
    const premium = screen.getByRole("radio", { name: /Premium tier for/ });
    expect(premium).toBeEnabled();
    await user.click(premium);
    expect(premium).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("");
    expect(screen.getByRole("status", { name: /Amount for/ })).toHaveTextContent("Pending");
    expect(changed.mock.lastCall?.[0][0]).toMatchObject({ modeTier: "premium", pricingMode: "sub_vendor", rateInput: "" });
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("56.64");
    const functional = screen.getByRole("radio", { name: /Functional tier for/ });
    expect(functional).toBeEnabled();
    functional.focus(); await user.keyboard(" ");
    expect(functional).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("");
    expect(screen.getByRole("status", { name: /Amount for/ })).toHaveTextContent("Pending");
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("424.8");
    await user.click(screen.getByRole("radio", { name: /Signature tier for/ }));
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("1239");
  });

  it("keeps mode read-only without blocking quantity edits and prevents an indirect Standard reset", async () => {
    const user = userEvent.setup();
    const line = { ...configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])[0]!,
      included: true, classification: "special" as const, pricingMode: "pmc" as const, rateInput: "42", rateSource: "manual" as const };
    const changed = vi.fn();
    render(<LiveBuilder initialLines={[line]} pricingModeEditable={false} onLinesChange={changed} />);
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeDisabled();
    expect(screen.getByText("PMC")).toBeVisible();
    expect(screen.getByRole("radio", { name: /^Standard item type/ })).toBeEnabled();
    expect(screen.queryByRole("radio", { name: /^Special/ })).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Increase quantity/ }));
    expect(changed).toHaveBeenLastCalledWith([expect.objectContaining({ pricingMode: "pmc", classification: "special", rateInput: "190", rateSource: "configuration" })]);
  });

  it("shows the saved mode without mode controls when its current source is missing", () => {
    const line = { ...configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])[0]!,
      persistedId: "saved-pop", included: true, sourceMissing: true,
      classification: "special" as const, pricingMode: "pmc" as const };
    render(<LiveBuilder initialLines={[line]} />);
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeDisabled();
  });

  it("explains catalogue, source, access and read-only restrictions on the selected row", async () => {
    const user = userEvent.setup();
    const line = chosen()[0]!;
    const props = { rooms, activeRoomId: rooms[0]!.id, onSelectRoom: vi.fn(), catalogue, lines: [line],
      selectedMainBasketIds: new Set(["basket-pop"]), onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(),
      refreshingAvailableItems: false, roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true };
    const view = render(<ConfiguredEstimateBuilder {...props} />);
    const toggle = () => screen.getByRole("switch", { name: /PMC pricing mode/ });
    expect(toggle()).toBeEnabled();
    for (const [options, reason] of [
      [{ refreshingAvailableItems: true }, "Loading current pricing."],
      [{ availableItemsState: "stale" }, "Refresh available items to load current pricing."],
      [{ pricingModeEditable: false }, "Your access at this estimate stage does not allow pricing mode changes."],
      [{ lines: [{ ...line, persistedId: "saved-pop", sourceMissing: true }] }, "Current Configuration for this main line is unavailable."],
      [{ editable: false }, "This estimate is read-only."]
    ] as const) {
      view.rerender(<ConfiguredEstimateBuilder {...props} {...options} lines={"lines" in options ? [...options.lines] : props.lines} />);
      expect(toggle()).toBeDisabled();
      const info = screen.getByRole("button", { name: /PMC.*POP false ceiling/i });
      expect(info).toHaveAttribute("aria-expanded", "false");
      await user.click(info);
      expect(screen.getByText(reason)).toBeVisible();
      await user.keyboard("{Escape}");
    }
    view.rerender(<ConfiguredEstimateBuilder {...props} />);
    expect(toggle()).toBeEnabled();
    expect(props.onUpdateLine).not.toHaveBeenCalled();
  });

  it("preserves saved classification and Sub-Vendor when mode editing is unavailable", async () => {
    const user = userEvent.setup();
    const line = { ...configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])[0]!,
      included: true, classification: "special" as const, pricingMode: "sub_vendor" as const };
    const changed = vi.fn();
    render(<LiveBuilder initialLines={[line]} pricingModeEditable={false} onLinesChange={changed} />);
    expect(screen.getByRole("radio", { name: /^Standard item type/ })).toBeEnabled();
    expect(screen.queryByRole("radio", { name: /^Special/ })).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
    expect(screen.queryByText("Vendor")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Increase quantity/ }));
    expect(changed).toHaveBeenLastCalledWith([expect.objectContaining({ classification: "special", pricingMode: "sub_vendor", quantity: 2 })]);
  });

  it("switches Standard to PMC with the keyboard and restores its type and configured price", async () => {
    const user = userEvent.setup();
    const initialLines = chosen().map(line => ({ ...line, classification: "standard" as const }));
    const changed = vi.fn();
    render(<LiveBuilder initialLines={initialLines} onLinesChange={changed} />);
    const pop = screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    const cove = screen.getByText("Cove in Gypsum").closest(".configured-estimate-line") as HTMLElement;
    const rate = within(pop).getByRole("textbox", { name: /Selling rate/ });
    const pmc = within(pop).getByRole("switch", { name: /PMC pricing mode/ });
    expect(pmc).not.toBeChecked();
    expect(within(pop).queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    expect(within(pop).queryByText(/^(Pricing|Type|Special)$/)).not.toBeInTheDocument();
    expect(within(pop).getByRole("radio", { name: /^Standard item type/ })).toBeChecked();
    expect(rate).toHaveValue("1239");
    expect(changed).not.toHaveBeenCalled();
    pmc.focus(); await user.keyboard(" ");
    expect(pmc).toBeChecked(); expect(pmc).toHaveFocus();
    expect(rate).toHaveValue("224.2");
    expect(rate).toBeDisabled();
    expect(within(pop).getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹224.2");
    expect(changed.mock.lastCall?.[0][0]).toMatchObject({ classification: "special", pricingMode: "pmc", rateInput: "190" });
    fireEvent.change(rate, { target: { value: "999.25" } });
    await user.keyboard("{Enter}");
    expect(pmc).not.toBeChecked(); expect(pmc).toHaveFocus();
    expect(rate).toHaveValue("1239");
    expect(within(cove).getByRole("switch", { name: /PMC pricing mode/ })).toBeDisabled();
    expect(changed).toHaveBeenLastCalledWith([
      expect.objectContaining({ classification: "standard", pricingMode: "sub_vendor", rateInput: "1050" }),
      expect.objectContaining({ classification: "standard", pricingMode: "sub_vendor", rateInput: "105" })
    ]);
  });

  it.each([null, 0])("blocks PMC when its configured price is %s without changing the line", async pmcRate => {
    const user = userEvent.setup(); const changed = vi.fn();
    const line = { ...chosen()[1]!, classification: "standard" as const,
      modeBaseRatesPaise: { pmc: pmcRate, sub_vendor: 10500, in_house: null } };
    render(<LiveBuilder initialLines={[line]} onLinesChange={changed} />);
    const pmc = screen.getByRole("switch", { name: /PMC pricing mode/ });
    expect(pmc).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /PMC.*Cove in Gypsum/i }));
    expect(screen.getByText("Signature PMC pricing is unavailable in Configuration.")).toBeVisible();
    await user.click(pmc);
    const rate = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toBeDisabled(); expect(rate).toHaveValue("123.9");
    fireEvent.change(rate, { target: { value: "71.25" } });
    expect(rate).toHaveValue("123.9");
    expect(changed).not.toHaveBeenCalled();
  });

  it("distinguishes a saved PMC base price with incomplete settings from an unpriced tier", async () => {
    const user = userEvent.setup();
    const line = chosen()[0]!;
    const availability = { pmc: true, sub_vendor: true, in_house: false };
    render(<LiveBuilder initialLines={[{ ...line, pmcPricing: undefined, tierPricing: { signature: { ...line.tierPricing!.signature!, pmcPricing: undefined } }, basePriceAvailability: {
      default: availability, signature: availability, premium: availability, functional: availability
    } }]} />);
    const toggle = screen.getByRole("switch", { name: /PMC pricing mode/ });
    expect(toggle).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /PMC.*POP false ceiling/i }));
    expect(screen.getByText("Signature has a PMC base price. Check its saved low-quantity limit, impact and maximum margin.")).toBeVisible();
  });

  it("keeps missing historical prices read-only and blocks an unavailable PMC transition", async () => {
    const changed = vi.fn(); const user = userEvent.setup();
    const line = { ...chosen()[1]!, persistedId: "saved-cove", classification: "special" as const,
      pricingMode: "in_house" as const, rateInput: "" };
    render(<LiveBuilder initialLines={[line]} onLinesChange={changed} />);
    expect(screen.getByRole("region", { name: "Items without a positive base price" })).toBeVisible();
    expect(screen.getByText("Configured price unavailable")).toBeVisible();
    const rate = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toBeDisabled(); expect(rate).toHaveValue("");
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(changed).not.toHaveBeenCalled();
  });

  it("preserves mode-less historical prices until a PMC choice and shows saved states read-only", async () => {
    const user = userEvent.setup(); const changed = vi.fn();
    const initialLines = configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])
      .map(line => ({ ...line, included: true, persistedId: `saved-${line.mainLineId}`, classification: "special" as const,
        pricingMode: undefined, rateSource: "manual" as const, rateInput: "77.25" }));
    const view = render(<LiveBuilder initialLines={initialLines} onLinesChange={changed} />);
    const pop = screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    const pmc = within(pop).getByRole("switch", { name: /PMC pricing mode/ });
    expect(pmc).not.toBeChecked();
    expect(within(pop).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("91.16");
    expect(changed).not.toHaveBeenCalled();
    await user.click(pmc);
    expect(within(pop).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("224.2");
    await user.click(pmc);
    expect(within(pop).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("1239");
    expect(changed.mock.lastCall?.[0][0]).toMatchObject({ classification: "standard", pricingMode: "sub_vendor" });
    view.rerender(<LiveBuilder key="readonly-mode" initialLines={initialLines.map((line, index) => index ? line : { ...line, pricingMode: "pmc" })} editable={false} />);
    expect(screen.getAllByRole("radio").every(radio => radio.closest("fieldset")?.disabled)).toBe(true);
    expect(screen.queryByRole("radio", { name: /pricing mode/ })).not.toBeInTheDocument();
    const toggles = screen.getAllByRole("switch");
    expect(toggles).toHaveLength(2);
    expect(toggles[0]).toBeChecked(); expect(toggles[1]).not.toBeChecked();
    for (const toggle of toggles) expect(toggle).toBeDisabled();
    expect(screen.getAllByRole("textbox", { name: /Selling rate/ })[0]).toHaveValue("91.16");
  });

  it("loads a saved PMC manual price without writing and defaults toggle-off to Sub-Vendor", async () => {
    const user = userEvent.setup(); const onLinesChange = vi.fn();
    const saved = { ...chosen()[0]!, persistedId: "saved-pmc", classification: "special" as const,
      pricingMode: "pmc" as const, rateSource: "manual" as const, rateInput: "777" };
    render(<LiveBuilder initialLines={[saved]} onLinesChange={onLinesChange} />);
    const pmc = screen.getByRole("switch", { name: /PMC pricing mode/ });
    expect(pmc).toBeChecked();
    expect(screen.queryByRole("radio", { name: /Sub-Vendor pricing mode/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("916.86");
    expect(onLinesChange).not.toHaveBeenCalled();
    pmc.focus(); await user.keyboard("{Enter}");
    expect(pmc).not.toBeChecked(); expect(pmc).toHaveFocus();
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("1239");
    expect(onLinesChange).toHaveBeenCalledTimes(1);
    expect(onLinesChange.mock.lastCall?.[0][0]).toMatchObject({ classification: "standard", pricingMode: "sub_vendor", rateSource: "configuration" });
  });

  it("keeps PMC choices separate across rooms and returns off to Sub-vendor after filtering", async () => {
    const user = userEvent.setup();
    const roomList = [...rooms, { ...rooms[0]!, id: "bedroom", label: "Bedroom" }];
    const initialLines = configuredLineFixtures(catalogue, roomList, new Set(["basket-pop"]), [])
      .filter(line => line.mainLineId === "line-pop")
      .map(line => ({ ...updateConfiguredLinePricing(line, { pricingMode: line.roomId === rooms[0]!.id ? "in_house" : "sub_vendor" }),
        included: true, classification: "special" as const }));
    render(<LiveBuilder initialLines={initialLines} roomList={roomList} />);
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Bedroom/ }));
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    await user.click(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Living & Dining/ }));
    const search = screen.getByRole("searchbox", { name: /Search/ });
    await user.type(search, "not present");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    await user.clear(search);
    await user.click(screen.getByRole("button", { name: /Collapse POP \/ Gypsum/ }));
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Expand POP \/ Gypsum/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("1239");
  });

  it("keeps the explicit PMC-off default across context changes without rewriting saved values", async () => {
    const user = userEvent.setup(); const onLinesChange = vi.fn();
    const line = { ...updateConfiguredLinePricing(chosen()[0]!, { pricingMode: "in_house" }), classification: "special" as const };
    const view = render(<LiveBuilder initialLines={[line]} reviewContextKey="estimate-a" onLinesChange={onLinesChange} />);
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    view.rerender(<LiveBuilder initialLines={[line]} reviewContextKey="estimate-b" onLinesChange={onLinesChange} />);
    view.rerender(<LiveBuilder initialLines={[line]} reviewContextKey="estimate-a" onLinesChange={onLinesChange} />);
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("224.2");
    expect(onLinesChange).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.getByRole("switch", { name: /PMC pricing mode/ })).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("1239");
  });

  it("returns an explicitly toggled historical In-house line to the Sub-vendor estimate basis", async () => {
    const user = userEvent.setup(); const onLinesChange = vi.fn();
    const line = { ...chosen()[0]!, classification: "special" as const, pricingMode: "in_house" as const,
      rateSource: "manual" as const, rateInput: "20", selectedInHouseComponentIds: ["labor"],
      inHouseComponents: [{ id: "labor", basketId: "labor", basketName: "Labor", subBasketId: "finish", subBasketName: "Finish", baseRatePaise: 1200 }] };
    render(<LiveBuilder initialLines={[line]} onLinesChange={onLinesChange} />);
    expect(screen.getByRole("checkbox", { name: /Labor \/ Finish/ })).toBeChecked();
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.queryByRole("group", { name: /In-house components/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: /PMC pricing mode/ }));
    expect(screen.queryByRole("checkbox", { name: /Labor \/ Finish/ })).not.toBeInTheDocument();
    expect(onLinesChange.mock.lastCall?.[0][0]).toMatchObject({ pricingMode: "sub_vendor", classification: "standard", rateSource: "configuration", rateInput: "1050" });
  });

  it("shows independent Main Line item type while preserving pricing classifications and temporary rows", async () => {
    const user = userEvent.setup();
    const initialLines = configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])
      .map((line) => ({ ...line, included: true, classification: line.itemType === "temporary" ? "special" as const : undefined }));
    const changed = vi.fn();
    const view = render(<LiveBuilder initialLines={initialLines} onLinesChange={changed} />);
    const pop = screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    const cove = screen.getByText("Cove in Gypsum").closest(".configured-estimate-line") as HTMLElement;
    for (const row of [pop, cove]) {
      expect(within(row).queryByText(/^(Type|Special)$/)).not.toBeInTheDocument();
      expect(within(row).getByRole("textbox", { name: /Selling rate/ })).toBeDisabled();
    }
    expect(within(pop).getByRole("radio", { name: /^Standard item type/ })).toBeChecked();
    expect(within(pop).getByRole("radio", { name: /^Custom item type/ })).toBeEnabled();
    expect(within(cove).queryByRole("group", { name: /Item type/ })).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
    await user.click(within(pop).getByRole("button", { name: /Increase quantity/ }));
    expect(changed).toHaveBeenLastCalledWith([
      expect.objectContaining({ classification: undefined, pricingMode: "sub_vendor", quantity: 2, rateInput: "1050" }),
      expect.objectContaining({ classification: "special", pricingMode: "sub_vendor", quantity: 1, rateInput: "105" })
    ]);

    view.rerender(<LiveBuilder key="classification-read-only" initialLines={initialLines} editable={false} />);
    const readOnlyPop = screen.getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    const readOnlyCove = screen.getByText("Cove in Gypsum").closest(".configured-estimate-line") as HTMLElement;
    for (const row of [readOnlyPop, readOnlyCove]) {
      expect(within(row).queryByText(/^(Type|Special)$/)).not.toBeInTheDocument();
      expect(within(row).getByRole("spinbutton", { name: /Quantity/ })).toBeDisabled();
    }
    within(readOnlyPop).getAllByRole("radio", { name: /item type/ }).forEach(option => expect(option).toBeDisabled());
    expect(within(readOnlyCove).queryByRole("group", { name: /Item type/ })).not.toBeInTheDocument();
    within(readOnlyPop).getAllByRole("radio", { name: /tier for/ }).forEach(option => expect(option).toBeDisabled());
  });

  it("marks selected blank and malformed rates incomplete without losing their input errors", async () => {
    const user = userEvent.setup();
    const initialLines = configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])
      .map((line) => line.mainLineId === "line-pop"
        ? { ...line, quantity: 100, rateInput: "", rateSource: "manual" as const, included: true }
        : line);
    render(<LiveBuilder initialLines={initialLines} />);

    const basket = screen.getByRole("region", { name: "POP / Gypsum" });
    const row = within(basket).getByText("POP false ceiling").closest(".configured-estimate-line") as HTMLElement;
    const rate = within(row).getByRole("textbox", { name: /Selling rate \(₹\/sq ft\) for.*POP false ceiling/ });
    expect(within(row).getByRole("status", { name: /Amount for.*POP false ceiling/ })).toHaveTextContent("Pending");
    expect(within(basket).getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal Incomplete/ })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Rooms" })).getByRole("button", { name: /Living & Dining.*Incomplete/ })).toBeVisible();
    const required = within(row).getByText("Configured price unavailable");
    expect(rate).toHaveAttribute("aria-invalid", "true");
    expect(rate).toHaveAttribute("aria-describedby", required.id);

    expect(rate).toBeDisabled();
    fireEvent.change(rate, { target: { value: "bad" } });
    expect(within(row).getByRole("status", { name: /Amount for.*POP false ceiling/ })).toHaveTextContent("Pending");
    expect(within(basket).getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal Incomplete/ })).toBeVisible();
    const invalid = within(row).getByText("Configured price unavailable");
    expect(rate).toHaveAttribute("aria-invalid", "true");
    expect(rate).toHaveAttribute("aria-describedby", invalid.id);

    await user.click(within(row).getByRole("radio", { name: /Signature tier for/ }));
    expect(within(row).getByRole("status", { name: /Amount for.*POP false ceiling/ })).toHaveTextContent("₹1,23,900");
    expect(within(basket).getByRole("button", { name: /Collapse POP \/ Gypsum, subtotal ₹1,05,000/ })).toBeVisible();
    expect(rate).toHaveAttribute("aria-invalid", "false");
    expect(rate).not.toHaveAttribute("aria-describedby");
  });

});

it("changes only the selected Main Line, preserving siblings outside search and pagination and the same line in another room", async () => {
  const user = userEvent.setup(); const current = structuredClone(catalogue);
  const sub = current.items[0]!.subBaskets[0]!;
  const source = sub.mainLines[0]!;
  sub.temporaryItems = [];
  sub.mainLines = Array.from({ length: 23 }, (_, index) => ({ ...source, id: `line-${index}`, mainLineId: `line-${index}`, name: `Ceiling choice ${index}`,
    applicableTiers: ["signature", "premium", "functional"], tierPricing: { signature: { modeBaseRatesPaise: source.modeBaseRatesPaise! },
      premium: { modeBaseRatesPaise: { pmc: 100, sub_vendor: 12500 + index, in_house: null } } } }));
  const roomList = [...rooms, { ...rooms[0]!, id: "second-room", label: "Other room" }];
  const initial = configuredLineFixtures(current, roomList, new Set(["basket-pop"]), []).map(line => ({ ...line, included: true }));
  const changed = vi.fn();
  render(<LiveBuilder initialLines={initial} availableCatalogue={current} roomList={roomList} itemPresentation="catalogue" onLinesChange={changed} />);
  await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Ceiling choice 0");
  const premium = screen.getByRole("radio", { name: /Premium tier for/ });
  expect(screen.getByRole("radio", { name: /Functional tier for/ })).toBeEnabled();
  expect(screen.getAllByRole("radio", { name: /Premium tier for/ })).toHaveLength(1);
  expect(within(screen.getByText("Ceiling choice 0").closest(".configured-estimate-line") as HTMLElement).getByRole("radio", { name: /Premium tier for/ })).toBe(premium);
  await user.click(premium);
  expect(changed).toHaveBeenCalledTimes(1);
  const after = changed.mock.lastCall![0] as ConfiguredLineDraft[];
  expect(after.filter(line => line.roomId === rooms[0]!.id)).toHaveLength(23);
  expect(after.find(line => line.roomId === rooms[0]!.id && line.mainLineId === "line-0")).toMatchObject({ modeTier: "premium", rateSource: "configuration" });
  expect(after.filter(line => !(line.roomId === rooms[0]!.id && line.mainLineId === "line-0"))).toEqual(initial.filter(line => !(line.roomId === rooms[0]!.id && line.mainLineId === "line-0")));
  expect(after.filter(line => line.roomId === "second-room")).toEqual(initial.filter(line => line.roomId === "second-room"));
  expect(screen.getByRole("textbox", { name: /Selling rate.*Ceiling choice 0/ })).toHaveValue("147.5");
});

it("allows a line tier when a sibling hidden by search has no configured price", async () => {
  const user = userEvent.setup(); const current = structuredClone(catalogue);
  const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
  source.applicableTiers = ["signature", "premium"];
  source.tierPricing = { signature: { modeBaseRatesPaise: source.modeBaseRatesPaise! }, premium: { modeBaseRatesPaise: { pmc: 100, sub_vendor: 12500, in_house: null } } };
  const initial = configuredLineFixtures(current, rooms, new Set(["basket-pop"]), []).map(line => ({ ...line, included: true }));
  const changed = vi.fn();
  render(<LiveBuilder initialLines={initial} availableCatalogue={current} onLinesChange={changed} />);
  await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "POP false");
  const premium = screen.getByRole("radio", { name: /Premium tier for/ });
  expect(premium).toBeEnabled();
  await user.click(premium);
  expect(changed).toHaveBeenCalledTimes(1);
  expect((changed.mock.lastCall![0] as ConfiguredLineDraft[]).filter(line => line.mainLineId !== source.mainLineId)).toEqual(initial.filter(line => line.mainLineId !== source.mainLineId));
});

it("uses line identities for same-named rows and preserves excluded line prices", async () => {
  const user = userEvent.setup(); const current = structuredClone(catalogue);
  const sub = current.items[0]!.subBaskets[0]!; const source = sub.mainLines[0]!;
  sub.temporaryItems = [];
  sub.mainLines = ["first", "second", "excluded"].map((id, index) => ({ ...source, id, mainLineId: id, name: "Matching finish",
    applicableTiers: ["signature", "premium"], tierPricing: { signature: { modeBaseRatesPaise: source.modeBaseRatesPaise! },
      premium: { modeBaseRatesPaise: { pmc: 100, sub_vendor: 12_500 + index * 500, in_house: null } } } }));
  const initial = configuredLineFixtures(current, rooms, new Set(["basket-pop"]), []).map(line => ({ ...line,
    included: line.mainLineId !== "excluded", rateSource: "manual" as const, rateInput: "79" }));
  const changed = vi.fn(); render(<LiveBuilder initialLines={initial} availableCatalogue={current} onLinesChange={changed} />);
  const options = screen.getAllByRole("radio", { name: /Premium tier for/ });
  expect(options).toHaveLength(2);
  expect(options[0]!.getAttribute("name")).not.toBe(options[1]!.getAttribute("name"));
  await user.click(options[1]!);
  const after = changed.mock.lastCall![0] as ConfiguredLineDraft[];
  expect(after.find(line => line.mainLineId === "second")).toMatchObject({ modeTier: "premium", rateInput: "130", rateSource: "configuration" });
  expect(after.filter(line => line.mainLineId !== "second")).toEqual(initial.filter(line => line.mainLineId !== "second"));
});


describe("mandatory row dimensions", () => {
  function measuredLine() {
    return { ...configuredLineFixtures(catalogue, rooms, new Set(["basket-pop"]), [])[0]!, included: true,
      dimensionsMandatory: true, dimensionRule: { formula: "length_width" as const, inputUnit: "ft" as const, quantityUnit: "sq_ft" as const, uomId: "uom-sq", decimalScale: 2 },
      dimensions: { length: "2", width: "3", height: "4" }, quantity: 6 };
  }
  it("replaces direct quantity controls, records height and calculates length × width", async () => {
    const onLinesChange = vi.fn(); render(<LiveBuilder initialLines={[measuredLine()]} onLinesChange={onLinesChange} />);
    const dimensions = screen.getByRole("group", { name: /^Dimensions for / });
    expect(within(dimensions).getByText("Dimensions")).toBeVisible();
    expect(dimensions).not.toHaveTextContent("Enter positive length");
    expect(dimensions).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByRole("spinbutton", { name: /Quantity/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Increase quantity/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Length \(ft\)/ }), { target: { value: "5.5" } });
    expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("16.5");
    fireEvent.change(screen.getByRole("textbox", { name: /Height \(ft\)/ }), { target: { value: "99" } });
    expect(onLinesChange.mock.lastCall![0][0]).toMatchObject({ quantity: 16.5, dimensions: { height: "99" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Length \(ft\)/ }), { target: { value: "" } });
    expect(dimensions).toHaveAccessibleDescription("Enter valid dimensions.");
    expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("Pending");
    await userEvent.click(screen.getByRole("button", { name: /More options/ }));
    expect(screen.queryByRole("button", { name: "Reset quantity" })).not.toBeInTheDocument();
  });
  it("requires rule confirmation and respects read-only controls", async () => {
    const view = render(<LiveBuilder initialLines={[{ ...measuredLine(), dimensionsNeedReview: true }]} />);
    expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("Pending");
    expect(screen.getByRole("group", { name: /^Dimensions for / })).toHaveAccessibleDescription("Measurement rule changed. Review dimensions (ft).");
    expect(screen.getByRole("button", { name: /Confirm dimensions for/ })).toHaveTextContent(/^Confirm dimensions$/);
    await userEvent.click(screen.getByRole("button", { name: /Confirm dimensions for/ }));
    expect(screen.getByLabelText(/Calculated quantity for/)).toHaveTextContent("6");
    view.unmount(); render(<LiveBuilder initialLines={[measuredLine()]} editable={false} />);
    expect(screen.getByRole("textbox", { name: /Length \(ft\)/ })).toBeDisabled();
  });
});


describe("Configuration-owned estimation prices", () => {
  const pricingFixture = () => {
    const current = structuredClone(catalogue);
    current.items[0]!.subBaskets[0]!.temporaryItems = [];
    const source = current.items[0]!.subBaskets[0]!.mainLines[0]!;
    source.applicableTiers = ["signature", "premium", "functional"];
    source.hasConfiguredBasePrice = true;
    source.basePriceAvailability = {
      default: { pmc: false, sub_vendor: false, in_house: false },
      signature: { pmc: true, sub_vendor: false, in_house: false },
      premium: { pmc: false, sub_vendor: true, in_house: false },
      functional: { pmc: false, sub_vendor: false, in_house: false }
    };
    source.tierPricing = {
      signature: { profitPricing: profitPricingFixture(0), modeBaseRatesPaise: { pmc: 9500, sub_vendor: 0, in_house: null } },
      premium: { profitPricing: profitPricingFixture(2500), modeBaseRatesPaise: { pmc: null, sub_vendor: 2500, in_house: null } },
      functional: { profitPricing: profitPricingFixture(0), modeBaseRatesPaise: { pmc: null, sub_vendor: 0, in_house: null } }
    };
    return { current, source };
  };

  it("starts with a priced Premium tier, enables applicable tiers and prevents mouse, keyboard and synthetic rate edits", async () => {
    const user = userEvent.setup(), changed = vi.fn();
    const { current } = pricingFixture();
    render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" onLinesChange={changed} />);
    const rate = screen.getByRole("textbox", { name: /Selling rate/ });
    expect(rate).toHaveValue("29.5");
    expect(rate).toBeDisabled();
    await user.type(rate, "999");
    fireEvent.change(rate, { target: { value: "999" } });
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox", { name: /POP false ceiling/ }));
    expect(screen.getByRole("radio", { name: /Premium tier for/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Signature tier for/ })).toBeEnabled();
    expect(screen.getByRole("radio", { name: /Functional tier for/ })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    expect(changed.mock.lastCall?.[0][0]).toMatchObject({ modeTier: "premium", rateInput: "25", rateSource: "configuration" });
  });

  it("keeps a default-only positive source visible but blocks Add in catalogue and picker", async () => {
    const user = userEvent.setup(), changed = vi.fn();
    const { current, source } = pricingFixture();
    source.basePriceAvailability!.default.sub_vendor = true;
    source.basePriceAvailability!.premium.sub_vendor = false;
    source.tierPricing!.premium!.modeBaseRatesPaise.sub_vendor = null;
    const view = render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" onLinesChange={changed} />);
    expect(screen.getByRole("checkbox", { name: /POP false ceiling/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "More options for POP false ceiling" }));
    expect(screen.getByRole("button", { name: "Add to estimate" })).toBeDisabled();
    view.unmount();
    render(<LiveBuilder availableCatalogue={current} onLinesChange={changed} />);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    expect(await selectPickerLine(user, "POP / Gypsum", "NA", "POP false ceiling")).toBeDisabled();
    expect(screen.getByText("No usable financial tier is configured for this item.")).toBeVisible();
    expect(changed).not.toHaveBeenCalled();
  });

  it("hides PMC-only Royal Emulsion from Standard catalogue, search and picker without writes", async () => {
    const user = userEvent.setup(), changed = vi.fn();
    const { current, source } = pricingFixture();
    source.name = "Royal Emulsion";
    source.basePriceAvailability!.premium.sub_vendor = false;
    source.tierPricing!.premium!.modeBaseRatesPaise.sub_vendor = null;
    const view = render(<LiveBuilder availableCatalogue={current} itemPresentation="catalogue" onLinesChange={changed} />);
    expect(screen.queryByRole("checkbox", { name: /Royal Emulsion/ })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search estimate items" }), "Royal Emulsion");
    expect(screen.queryByRole("button", { name: "Add Royal Emulsion" })).not.toBeInTheDocument();
    view.unmount();
    render(<LiveBuilder availableCatalogue={current} onLinesChange={changed} />);
    await user.click(screen.getByRole("button", { name: "Add items" }));
    expect(within(pickerSelect("Main Basket")).queryByRole("option", { name: "POP / Gypsum" })).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
  });

  it("retains a saved unusable tier and amount until an explicit enabled tier choice", async () => {
    const user = userEvent.setup(), changed = vi.fn();
    const { current } = pricingFixture();
    const initial = { ...chosen()[0]!, persistedId: "saved-signature", rateSource: "manual" as const, rateInput: "79", quantity: 3, modeTier: "signature" as const };
    render(<LiveBuilder availableCatalogue={current} initialLines={buildConfiguredLines(current, rooms, new Set(["basket-pop"]), [initial])} itemPresentation="catalogue" onLinesChange={changed} />);
    const review = screen.getByRole("region", { name: "Items without a positive base price" });
    expect(within(review).getByRole("textbox", { name: /Selling rate/ })).toHaveValue("93.22");
    expect(within(review).getByRole("status", { name: /Amount for/ })).toHaveTextContent("₹279.66");
    expect(within(review).getByRole("radio", { name: /Signature tier for/ })).toBeEnabled();
    expect(changed).not.toHaveBeenCalled();
    await user.click(within(review).getByRole("radio", { name: /Premium tier for/ }));
    expect(screen.queryByRole("region", { name: "Items without a positive base price" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Selling rate/ })).toHaveValue("29.5");
    expect(changed.mock.lastCall?.[0][0]).toMatchObject({ persistedId: "saved-signature", quantity: 3, included: true, rateInput: "25", modeTier: "premium", rateSource: "configuration" });
  });
});

describe("Sales measured quantities", () => {
  const setup = (lines: ConfiguredLineDraft[], itemPresentation: "catalogue" | "selected" = "selected") => {
    const onUpdateLine = vi.fn();
    render(<ConfiguredEstimateBuilder salesMeasurements itemPresentation={itemPresentation} rooms={rooms} activeRoomId={rooms[0]!.id} onSelectRoom={vi.fn()} catalogue={catalogue}
      selectedMainBasketIds={new Set(["basket-pop"])} lines={lines} onUpdateLine={onUpdateLine}
      onRefreshAvailableItems={vi.fn()} refreshingAvailableItems={false}
      roomTotal={() => null} roomIcons={{}} moneyPaise={moneyPaise} editable />);
    return onUpdateLine;
  };

  it.each([
    { action: "Increase", quantity: 111.1, expectedUnits: 11210 },
    { action: "Increase", quantity: 248.95, expectedUnits: 24995 },
    { action: "Decrease", quantity: 113.1, expectedUnits: 11210 },
    { action: "Decrease", quantity: 0.25, expectedUnits: 1 }
  ])("keeps $action quantity from $quantity valid and priced at the item's precision", async ({ action, quantity, expectedUnits }) => {
    const user = userEvent.setup();
    const changed = vi.fn<(lines: ConfiguredLineDraft[]) => void>();
    render(<LiveBuilder initialLines={[{ ...chosen()[0]!, quantity }]} onLinesChange={changed} />);
    await user.click(screen.getByRole("button", { name: new RegExp(action + " quantity for .*POP false ceiling") }));
    const input = screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ });
    expect(input).toHaveValue(expectedUnits / 100);
    expect(input).toHaveAttribute("aria-invalid", "false");
    const line = changed.mock.lastCall![0][0]!;
    expect(configuredQuantityUnits(line.quantity, line.uomDecimalScale, true)).toBe(expectedUnits);
    expect(configuredLineAmountPaise(line)).toBe(expectedUnits * 1050);
  });

  it("puts plan furniture first and keeps unpriced pieces separate from selected lines and room totals", () => {
    const room = { ...rooms[0]!, length: 30, width: 10 };
    const bedroom = { id: "bedroom", typeId: "bedroom", label: "Bedroom", sqft: 120 };
    const props = { rooms: [room, bedroom], activeRoomId: room.id, onSelectRoom: vi.fn(), catalogue,
      selectedMainBasketIds: new Set(["basket-pop"]), lines: [], onUpdateLine: vi.fn(),
      onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => 0, roomIcons: {}, moneyPaise, editable: true, salesMeasurements: true };
    const furnitureCounts = new Map([[room.id, 5], [bedroom.id, 1], ["removed-room", 8]]);
    const furniture = <section aria-label="Plan furniture">Table and four chairs</section>;
    const view = render(<ConfiguredEstimateBuilder {...props} planFurniture={furniture} furnitureCounts={furnitureCounts} />);
    const pane = screen.getByRole("region", { name: "Estimate items for Living & Dining" });
    expect(pane.firstElementChild).toBe(screen.getByRole("region", { name: "Plan furniture" }));
    expect(screen.queryByText(/No items selected in this room/)).toBeNull();
    expect(screen.getByText("0 selected items")).toBeVisible();
    expect(screen.getByText("6 unpriced pieces")).toBeVisible();
    expect(screen.getByRole("button", { name: /Living & Dining 300 sqft 5 unpriced pieces/ })).toBeVisible();
    expect(screen.getByRole("button", { name: /Bedroom.*1 unpriced piece$/ })).toBeVisible();

    view.rerender(<ConfiguredEstimateBuilder {...props} furnitureCounts={new Map([[room.id, 0]])} />);
    expect(screen.queryByText(/unpriced piece/)).toBeNull();
    expect(screen.getByText(/No items selected in this room/)).toBeVisible();
  });

  it("identifies a default room area until length and width are both measured", () => {
    const props = { activeRoomId: rooms[0]!.id, onSelectRoom: vi.fn(), catalogue, selectedMainBasketIds: new Set(["basket-pop"]),
      lines: chosen(), onUpdateLine: vi.fn(), onRefreshAvailableItems: vi.fn(), refreshingAvailableItems: false,
      roomTotal: () => null, roomIcons: {}, moneyPaise, editable: true };
    const room = rooms[0]!;
    const view = render(<ConfiguredEstimateBuilder salesMeasurements {...props} rooms={[{ ...room, length: 25, width: null }]} />);
    expect(screen.getByRole("button", { name: /Living & Dining.*Default 300 sqft/ })).toBeVisible();
    view.rerender(<ConfiguredEstimateBuilder salesMeasurements {...props} rooms={[{ ...room, length: 30, width: 10 }]} />);
    expect(screen.getByRole("button", { name: /Living & Dining 300 sqft/ })).toBeVisible();
    expect(screen.queryByText(/Default 300 sqft/)).toBeNull();
  });

  it("offers mandatory paint its same-room source and manual dimensions without a room-area substitution", async () => {
    const user = userEvent.setup();
    const parent = { ...chosen().find(line => line.itemType === "main_line")!, quantity: 200 };
    const child = { ...parent, mainLineId: "finish", mainLineName: "Ceiling painting", key: "finish", quantity: Number.NaN,
      recommendationSourceMainLineIds: [parent.mainLineId], quantityBasis: "parent" as const, quantityParentId: parent.mainLineId,
      dimensionsMandatory: true, dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", decimalScale: 2, uomId: parent.uomId } as const };
    const update = setup([parent, child]);
    const source = screen.getByRole("combobox", { name: /Quantity source for Ceiling painting/ });
    expect(source).toHaveValue("parent:" + parent.mainLineId);
    expect(within(source).queryByRole("option", { name: /Room ceiling/ })).toBeNull();
    expect(screen.getByText(/Enter item dimensions to confirm/)).toBeVisible();
    await user.selectOptions(source, "manual");
    expect(update).toHaveBeenCalledWith("finish", { quantityBasis: "manual", quantityParentId: undefined });
  });

  it("keeps the rate and amount pending and applies bulk tier only to unchosen items", async () => {
    const user = userEvent.setup();
    const lines = chosen();
    const main = lines.find(line => line.itemType === "main_line")!;
    const onUpdate = setup(lines.map(line => line === main ? { ...line, tierPending: true } : line));
    expect(screen.getByRole("radio", { name: /Signature tier.*POP false ceiling/ })).not.toBeChecked();
    expect(screen.getByLabelText(/Amount for .*POP false ceiling/)).toHaveTextContent("Pending");
    await user.click(screen.getByRole("button", { name: "Signature (1)" }));
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(main.key, { modeTier: "signature", rateSource: "configuration" });
  });

  it.each([1, Number.NaN])("keeps excluded previews pending without invalid price or quantity warnings for %s", quantity => {
    const pending = updateConfiguredLinePricing({ ...chosen()[0]!, tierPending: true, quantity }, { included: false });
    setup([pending], "catalogue");
    const preview = screen.getByRole("status", { name: /Preview amount for .*POP false ceiling/ });
    expect(preview).toHaveTextContent("Pending");
    expect(screen.getByRole("textbox", { name: /Selling rate.*POP false ceiling/ })).toHaveValue("Pending");
    expect(screen.getByRole("spinbutton", { name: /Quantity.*POP false ceiling/ })).toBeValid();
    expect(screen.queryByText(/Amount too large/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose a tier to see the price/)).not.toBeInTheDocument();
  });

  it("still flags an actual price overflow once a tier has been chosen", () => {
    setup([{ ...chosen()[0]!, tierPending: false, quantity: 10_000_000_000_000 }]);
    expect(screen.getByRole("status", { name: /Amount for .*POP false ceiling/ })).toHaveTextContent("Too large");
    expect(screen.getByText(/Amount too large/)).toBeVisible();
  });

  it("resets an ambiguous Sales length to pending instead of pricing a single unit", async () => {
    const user = userEvent.setup();
    const cove = chosen().find(line => line.mainLineId === "line-cove")!;
    const update = setup([{ ...cove, quantityBasis: "manual", quantity: 45 }]);
    await user.click(screen.getByRole("button", { name: "More options for Cove in Gypsum" }));
    await user.click(screen.getByRole("button", { name: "Reset quantity" }));
    expect(update).toHaveBeenCalledWith(cove.key, expect.objectContaining({ quantityBasis: "manual", quantity: Number.NaN }));
  });

  it("offers a standalone cove a manual Rft quantity or an explicit perimeter choice", async () => {
    const user = userEvent.setup();
    const cove = chosen().find(line => line.mainLineId === "line-cove")!;
    const update = setup([{ ...cove, quantityBasis: "manual", quantity: Number.NaN }]);
    const source = screen.getByRole("combobox", { name: /Quantity source for Cove in Gypsum/ });
    expect(source).toHaveValue("manual");
    expect(screen.getByText("Enter a quantity in Rft to confirm this item.")).toBeVisible();
    expect(within(source).getAllByRole("option").map(option => option.textContent)).toEqual(["Manual", "Perimeter"]);
    await user.selectOptions(source, "perimeter");
    expect(update).toHaveBeenCalledWith(cove.key, { quantityBasis: "perimeter", quantityParentId: undefined });
  });

  it("offers only linked parents with matching units and supports a manual override", async () => {
    const user = userEvent.setup();
    const lines = chosen();
    const parent = lines.find(line => line.itemType === "main_line")!;
    const child = { ...parent, mainLineId: "paint", mainLineName: "Painting", key: "paint",
      recommendationSourceMainLineIds: lines.map(line => line.mainLineId) };
    const update = setup([...lines, child]);
    const source = screen.getByRole("combobox", { name: /Quantity source for Painting/ });
    expect(within(source).queryByRole("option", { name: /Cove/ })).toBeNull();
    await user.selectOptions(source, "parent:" + parent.mainLineId);
    expect(update).toHaveBeenCalledWith("paint", { quantityBasis: "parent", quantityParentId: parent.mainLineId });
    await user.selectOptions(source, "walls");
    expect(update).toHaveBeenLastCalledWith("paint", { quantityBasis: "walls", quantityParentId: undefined });
  });
});
