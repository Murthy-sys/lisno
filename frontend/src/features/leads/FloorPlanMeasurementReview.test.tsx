import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getEstimateRoomDefinitions } from "./estimateRoomOptions";
import { FloorPlanMeasurementReview } from "./FloorPlanMeasurementReview";
import { readMeasuredPlan } from "./readMeasuredPlan";
import { downloadLeadFloorPlan } from "./leadFloorPlanApi";
import type { PlanDimension } from "./floorPlanDimensions";
import type { PlanCatalogue } from "./floorPlanItems";
import { zeroImpactTierPricingFixture } from "./configuredEstimate.test-fixture";

vi.mock("./readMeasuredPlan", () => ({ readMeasuredPlan: vi.fn() }));
vi.mock("./leadFloorPlanApi", () => ({ downloadLeadFloorPlan: vi.fn() }));

const kitchen = { id: "ki", typeId: "kitchen", label: "Kitchen", length: 10, width: 8, height: 9,
  openings: [{ id: "d", kind: "door" as const, count: 1, width: 3, height: 7 }] };
const dimension = (label: string, page = 1): PlanDimension => ({ label, page, length: 12, width: 8, source: "12 ft x 8 ft" });
const plan = { fileName: "Rooms.pdf", sizeBytes: 43, uploadedAt: "2026-12-19T12:00:00Z", mimeType: "application/pdf" as const };
const file = new File(["%PDF"], plan.fileName, { type: plan.mimeType });

function lightingPlan() {
  const rates = { sub_vendor: 500, in_house: null, pmc: null };
  const items: PlanCatalogue = {
    lines: [], baskets: new Set(),
    catalogue: { readyNonActiveSupported: true, ineligibleLineCount: 0, items: [{
      id: "lighting", name: "Lighting", displayOrder: 1, subBaskets: [{
        id: "fittings", name: "Fittings", basketId: "lighting", displayOrder: 1, mainLines: [], temporaryItems: [{
          id: "light", mainLineId: "light", name: "Lights Supply and Installation", itemType: "temporary", applicableRoomCategories: ["living"],
          basketId: "lighting", subBasketId: "fittings", displayOrder: 1, revisionId: "light-1",
          itemStatus: "active", revisionStatus: "active", itemVersion: 1, revisionVersion: 1, clientVisible: true,
          uom: { id: "area", name: "sq ft", code: "SQFT", decimalScale: 1 },
          modeBaseRatesPaise: rates, tierPricing: zeroImpactTierPricingFixture(rates)
        }]
      }]
    }] }
  };
  return { leadId: "test", source: { plan, file }, definitions: getEstimateRoomDefinitions("2BHK", null),
    rooms: [], items, disabled: false, onApply: vi.fn(), onClose: vi.fn() };
}

function review(dimensions: PlanDimension[], stored = false) {
  vi.mocked(readMeasuredPlan).mockResolvedValue({ dimensions });
  const onApply = vi.fn(), onClose = vi.fn();
  const view = render(<FloorPlanMeasurementReview leadId="test" source={stored ? { plan } : { plan, file }}
    definitions={getEstimateRoomDefinitions("2BHK", null)} rooms={[kitchen]} disabled={false}
    onApply={onApply} onClose={onClose} />);
  return { onApply, onClose, ...view };
}

describe("Sales floor plan measurement review", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([true, false])("waits for lead and catalogue refresh and applies once (initial access ready %s)", async ready => {
    const props = lightingPlan();
    vi.mocked(readMeasuredPlan).mockResolvedValue({ dimensions: [dimension("Living")] });
    const view = render(<FloorPlanMeasurementReview {...props} openBuilder={ready} loadingItems items={undefined} />);
    await waitFor(() => expect(readMeasuredPlan).toHaveBeenCalledOnce());
    expect(props.onApply).not.toHaveBeenCalled();
    view.rerender(<FloorPlanMeasurementReview {...props} openBuilder />);
    await waitFor(() => expect(props.onApply).toHaveBeenCalledWith([
      { typeId: "living", length: 12, width: 8, itemIds: ["light"] }
    ]));
    view.rerender(<FloorPlanMeasurementReview {...props} openBuilder items={lightingPlan().items} />);
    expect(props.onApply).toHaveBeenCalledOnce();
    expect(readMeasuredPlan).toHaveBeenCalledOnce();
  });

  it.each([
    { reason: "ambiguous room", labels: ["Living", "Bedroom"] },
    { reason: "different saved dimensions", labels: ["Kitchen"], rooms: [kitchen] },
    { reason: "partial extraction", labels: ["Living"], warning: "Page 2 could not be read." },
    { reason: "unavailable catalogue", labels: ["Living"], unavailable: true }
  ])("keeps manual review for $reason without partially applying the plan", async ({ labels, rooms, warning, unavailable }) => {
    const props = lightingPlan();
    vi.mocked(readMeasuredPlan).mockResolvedValue({ dimensions: labels.map(label => dimension(label)), warning });
    render(<FloorPlanMeasurementReview {...props} openBuilder rooms={rooms ?? []}
      items={unavailable ? undefined : props.items} itemsUnavailable={unavailable} />);
    expect(await screen.findByLabelText(labels[0] + " estimate room")).toBeVisible();
    if (warning) expect(screen.getByText(warning)).toBeVisible();
    expect(props.onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("supports bulk lighting changes and corrected measurements during manual review", async () => {
    const props = lightingPlan();
    vi.mocked(readMeasuredPlan).mockResolvedValue({ dimensions: [dimension("Living"), dimension("Dining")] });
    render(<FloorPlanMeasurementReview {...props} />);
    const toggle = await screen.findByRole("checkbox", { name: "Include full-room lighting in 2 rooms" });
    expect(toggle).toBeChecked();
    expect(screen.getAllByText(/Lights Supply and Installation · 96 sq ft/)).toHaveLength(2);
    fireEvent.click(toggle);
    expect(screen.getByText("2 of 2 rooms · 0 new items")).toBeVisible();
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText("Living length (ft) from plan"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Living height (ft) for wall quantities"), { target: { value: "9" } });
    expect(screen.getByText(/Lights Supply and Installation · 80 sq ft/)).toBeVisible();
    expect(screen.getByText("Wall painting")).toBeVisible();
    expect(props.onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply measurements and items" }));
    expect(props.onApply).toHaveBeenCalledWith([
      { typeId: "living", length: 10, width: 8, height: 9, itemIds: ["light"] },
      { typeId: "dining", length: 12, width: 8, itemIds: ["light"] }
    ]);
  });

  it("re-reads the attached file, keeps new rooms separate and never infers the bedroom number", async () => {
    vi.mocked(downloadLeadFloorPlan).mockResolvedValue({ blob: file, filename: file.name });
    const { onApply } = review([dimension("Kitchen"), dimension("Living and Dining"), dimension("Bedroom")], true);
    const apply = await screen.findByRole("button", { name: "Apply measurements" });
    expect(downloadLeadFloorPlan).toHaveBeenCalledWith("test", expect.any(AbortSignal));
    expect(screen.getByLabelText("Bedroom estimate room")).toHaveValue("");
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith([
      { id: "ki", typeId: "kitchen", length: 12, width: 8 },
      { id: undefined, typeId: "living", length: 12, width: 8 }
    ]);
  });

  it.each([true, false])("keeps separate bedrooms, balconies and dining areas on a new or existing setup (new %s)", async fresh => {
    const rooms = fresh ? [] : [
      { id: "one", typeId: "master", label: "Bedroom 1" },
      { id: "two", typeId: "bedroom2", label: "Bedroom 2" }
    ];
    vi.mocked(readMeasuredPlan).mockResolvedValue({ dimensions: [
      "BED ROOM-1", "LIVING", "TOILET", "DINING", "TOILET", "M.BED ROOM", "KITCHEN", "BALCONY", "UTILITY"
    ].map(label => dimension(label)) });
    const onApply = vi.fn();
    render(<FloorPlanMeasurementReview leadId="test" source={{ plan, file }}
      definitions={getEstimateRoomDefinitions("2BHK", null)} rooms={rooms} disabled={false}
      onApply={onApply} onClose={vi.fn()} />);
    expect(await screen.findByLabelText("BED ROOM-1 estimate room")).toHaveValue(fresh ? "add-bedroom2" : "room-two");
    expect(screen.getByLabelText("M.BED ROOM estimate room")).toHaveValue(fresh ? "add-master" : "room-one");
    expect(screen.getByLabelText("TOILET (1) estimate room")).toHaveValue("add-plan_bath_1");
    expect(screen.getByLabelText("TOILET (2) estimate room")).toHaveValue("add-plan_bath_2");
    fireEvent.click(screen.getByRole("button", { name: "Apply measurements" }));
    expect(onApply.mock.calls[0][0].map((room: { typeId: string }) => room.typeId)).toEqual([
      "bedroom2", "living", "plan_bath_1", "dining", "plan_bath_2", "master", "kitchen", "balcony", "utility"
    ]);
  });

  it("requires an explicit choice for repeated labels and prevents overwriting a room twice", async () => {
    const { onApply } = review([dimension("Kitchen"), dimension("Kitchen", 2)]);
    const apply = await screen.findByRole("button", { name: "Apply measurements" });
    expect(apply).toBeDisabled();
    const selects = screen.getAllByRole("combobox");
    for (const select of selects) {
      const option = within(select).getByRole("option", { name: "Kitchen" });
      fireEvent.change(select, { target: { value: (option as HTMLOptionElement).value } });
    }
    expect(apply).toBeDisabled();
    expect(screen.getAllByText(/Choose a different room/)).toHaveLength(2);
    fireEvent.change(selects[1], { target: { value: "" } });
    expect(apply).toBeEnabled();
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith([{ id: "ki", typeId: "kitchen", length: 12, width: 8 }]);
  });

  it("checks retained openings, permits correction and supports cancelling without changes", async () => {
    const { onApply, onClose, unmount } = review([{ ...dimension("Kitchen"), length: 2, width: 2 }]);
    const apply = await screen.findByRole("button", { name: "Apply measurements" });
    expect(screen.getByRole("alert")).toHaveTextContent(/opening exceeds/i);
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Kitchen width (ft) from plan"), { target: { value: "10" } });
    expect(apply).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onApply).not.toHaveBeenCalled();
    const signal = vi.mocked(readMeasuredPlan).mock.calls[0][1];
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("offers the existing manual editor if no dimensions are readable", async () => {
    const { onApply } = review([]);
    const manual = await screen.findByRole("button", { name: "Enter measurements manually" });
    expect(onApply).not.toHaveBeenCalled();
    fireEvent.click(manual);
    await waitFor(() => expect(onApply).toHaveBeenCalledWith([]));
  });
});
