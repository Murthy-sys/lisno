import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { ProcurementBasketModeEditor } from "./ProcurementBasketModeEditor";
import { procurementBasketKeys, type ProcurementBasketLine } from "./procurementBasketApi";
import type { PurchaseOrderModeDraftPreview, PurchaseOrderModePreview } from "./purchaseOrderApi";

const digest = "a".repeat(64);
const estimateSource = { estimateId: "estimate-one", estimateVersion: 2, estimateReviewRoundId: null };
const configuredPreview: PurchaseOrderModePreview = {
  formulaVersion: "mode-v1", mode: "in_house", quantity: "2", quantityScale: 2,
  baseCostPaise: 10000, adjustedCostPaise: 12500, lowQuantityImpactPaise: 2500,
  sellingPaise: 17500, finalVendorChargesPaise: null, floorSellingPaise: 16000,
  marginBps: 2500, appliedImpactBps: 2500, discountBps: 0, discountAmountPaise: 0,
  quantityRule: null, procurementQuantitySuggestion: null,
  settings: { scopes: [{ scope: "in_house_labor", source: "scoped", baseRatePaise: 5000,
    lowQuantityLimit: "150", impactBps: 2500, minimumMarkupBps: 2000, startingMarkupBps: 2500 }],
    configuredMarginBps: 2500, markupBasis: "starting" },
  components: [{ scope: "labor", adjustedCostPaise: 12500, sellingPaise: 17500, floorSellingPaise: 16000 }]
};
const line: ProcurementBasketLine = { sourceLineItemKey: "room-one:line-one", roomId: "room-one", roomName: "Living Room",
  subBasketId: "sub-one", subBasketName: "False Ceiling", mainLineId: "line-one", mainLineName: "POP false ceiling",
  approvedQuantity: "2", approvedUnit: "sq-ft", approvedAmountPaise: 20000, included: true, source: "configuration",
  baseUnitRatePaise: null, projectRate: { version: 0, overridePaise: null }, standardCost: null,
  mode: { executionPolicy: { intent: "execution", allowedModes: ["sub_vendor", "in_house"] }, state: "selection_required", options: [{ key: "pmc", label: "PMC" }, { key: "sub_vendor", label: "Sub-vendor" },
    { key: "in_house", label: "In-house" }], decision: null, preview: null, issues: [],
    revision: { id: "revision-one", version: 2, status: "active", contentDigest: digest },
    uom: { id: "uom-one", code: "sq-ft", decimalScale: 2 } } };
const previewResponse: PurchaseOrderModeDraftPreview = { projectId: "project-one", estimateSource,
  sourceLineItemKey: line.sourceLineItemKey, decisionVersion: 0, revision: line.mode!.revision,
  uom: line.mode!.uom, preview: configuredPreview, scopes: [], issues: [] };

describe("basket configured mode editor", () => {
  it("keeps PMC fixed to vendor handoff without offering an execution-source change", async () => {
    const pmcLine: ProcurementBasketLine = { ...line, mode: { ...line.mode!, executionPolicy: { intent: "pmc", allowedModes: ["pmc"] } } };
    const user = userEvent.setup();
    renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={pmcLine} classification="standard" frozen={false} />);
    await user.click(screen.getByRole("button", { name: "Confirm PMC for POP false ceiling" }));
    expect(screen.getByText(/Vendor handoff/)).toBeVisible();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview calculation" })).toBeEnabled();
  });

  it.each([undefined, { intent: "unrecorded" as const, allowedModes: [] }])("blocks edits when current execution policy is unavailable: %s", policy => {
    renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={{ ...line, mode: { ...line.mode!, executionPolicy: policy } }} classification="standard" frozen={false} />);
    expect(screen.getByRole("button", { name: "Choose mode for POP false ceiling" })).toBeDisabled();
    expect(screen.getByText(policy?.intent === "unrecorded"
      ? "The approved estimate has no recorded execution choice. Review the approved estimate before choosing a mode."
      : "Execution details are unavailable. Refresh this page before choosing a mode.")).toBeVisible();
    expect(screen.queryByText(policy?.intent === "unrecorded"
      ? "Execution details are unavailable. Refresh this page before choosing a mode."
      : "The approved estimate has no recorded execution choice. Review the approved estimate before choosing a mode.")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("shows radios directly and explains unavailable choices", async () => {
    renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={{ ...line, mode: { ...line.mode!, availability: [
        { key: "sub_vendor", label: "Sub-vendor", available: true, issues: [] },
        { key: "in_house", label: "In-house", available: false, issues: [{ code: "MISSING_PRESET", message: "Configure In-house components before choosing this source." }] }
      ] } }} classification="standard" frozen={false} />);
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "In-house" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "In-house" })).toHaveAccessibleDescription("Configure In-house components before choosing this source.");
    expect(screen.queryByRole("button", { name: "Preview calculation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save mode" })).not.toBeInTheDocument();
  });

  it("automatically validates the clicked mode, saves and invalidates only affected project caches", async () => {
    let client!: QueryClient;
    const previews: unknown[] = []; const saves: unknown[] = [];
    function Capture() { client = useQueryClient(); return <ProcurementBasketModeEditor projectId="project-one" basketId="basket-one"
      source={estimateSource} line={line} classification="special" frozen={false} />; }
    server.use(http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", async ({ request }) => {
      previews.push(await request.json()); return HttpResponse.json({ data: previewResponse });
    }), http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
      saves.push(await request.json()); return HttpResponse.json({ data: { id: "saved", version: 1 } });
    }));
    const user = userEvent.setup(); const view = renderWithQuery(<Capture />);
    const keys = ["basket-enquiries", "basket-enquiry", "basket-comparison", "basket-award", "basket-monitor", "basket-invitation-preview", "basket-vendors", "basket-vendor-suggestions"].map(key => ["procurement", key, "project-one", "basket-one", "record"]);
    const unrelated = ["procurement", "basket-comparison", "project-two", "basket-one", "record"];
    for (const key of [...keys, unrelated]) client.setQueryData(key, { current: true });
    screen.getByRole("radio", { name: "In-house" }).focus(); await user.keyboard(" ");
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(previews[0]).toMatchObject({ mode: "in_house", quantity: "2", expectedVersion: 0 });
    expect(saves[0]).toMatchObject({ mode: "in_house", quantity: "2", expectedVersion: 0,
      expectedEstimateSource: estimateSource, expectedRevisionDigest: digest, idempotencyKey: expect.any(String) });
    expect(saves[0]).not.toHaveProperty("selectedInHouseComponentIds");
    await waitFor(() => { for (const key of keys) expect(client.getQueryState(key)?.isInvalidated).toBe(true); });
    expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
    expect(screen.queryByText("₹125.00")).not.toBeInTheDocument();
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("keeps both radios read-only while the current source is frozen", () => {
    renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={line} classification="special" frozen />);
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "In-house" })).toBeDisabled();
  });

  it("does not issue a second write while the first calculation is pending", async () => {
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    const previews: unknown[] = []; const saves: unknown[] = [];
    server.use(http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", async ({ request }) => {
      previews.push(await request.json()); await gate;
      return HttpResponse.json({ data: { ...previewResponse, preview: { ...configuredPreview, mode: "sub_vendor" } } });
    }), http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
      saves.push(await request.json()); return HttpResponse.json({ data: { id: "saved", version: 1 } });
    }));
    const user = userEvent.setup();
    renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={line} classification="standard" frozen={false} />);
    await user.click(screen.getByRole("radio", { name: "Sub-vendor" }));
    await waitFor(() => expect(previews).toHaveLength(1));
    expect(screen.getByText("Calculating and saving…")).toHaveAttribute("role", "status");
    expect(screen.getByRole("radio", { name: "In-house" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "In-house" }));
    release();
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(previews).toHaveLength(1);
    expect(saves[0]).toMatchObject({ mode: "sub_vendor" });
  });

  it("rejects a delayed calculation after its approved source changes", async () => {
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    const saves: unknown[] = [];
    server.use(http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", async () => {
      await gate; return HttpResponse.json({ data: previewResponse });
    }), http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
      saves.push(await request.json()); return HttpResponse.json({ data: {} });
    }));
    function Harness() {
      const [currentLine, setLine] = useState(line);
      return <><button onClick={() => setLine({ ...line, approvedQuantity: "3" })}>Receive changed quantity</button>
        <ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
          line={currentLine} classification="standard" frozen={false} /></>;
    }
    const user = userEvent.setup(); renderWithQuery(<Harness />);
    await user.click(screen.getByRole("radio", { name: "In-house" }));
    await user.click(screen.getByRole("button", { name: "Receive changed quantity" }));
    release();
    expect(await screen.findByRole("alert")).toHaveTextContent("approved source changed");
    expect(saves).toHaveLength(0);
  });

  it("restores the saved radio after rejection and keeps the request identity for an unresolved retry", async () => {
    const savedLine = { ...line, mode: { ...line.mode!, decision: { id: "saved", version: 2, mode: "sub_vendor", quantity: "2" } } } as ProcurementBasketLine;
    const saves: Array<{ idempotencyKey: string }> = [];
    server.use(http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", () => HttpResponse.json({ data: previewResponse })),
      http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
        saves.push(await request.json() as { idempotencyKey: string }); return HttpResponse.json({ error: { message: "Mode changed by another user", code: "VERSION_CONFLICT" } }, { status: 409 });
      }));
    const user = userEvent.setup(); renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={savedLine} classification="standard" frozen={false} />);
    await user.click(screen.getByRole("radio", { name: "Sub-vendor" }));
    expect(saves).toHaveLength(0);
    await user.click(screen.getByRole("radio", { name: "In-house" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "In-house" }));
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1]!.idempotencyKey).toBe(saves[0]!.idempotencyKey);
  });

  it("requires Configuration recovery after an explicit Procurement execution choice", async () => {
    const observedDigest = "b".repeat(64);
    const mismatch = { code: "PINNED_DIGEST_MISMATCH", message: "The saved Configuration content does not match its activated digest." };
    const observedLine: ProcurementBasketLine = { ...line,
      standardCost: { state: "observed_unverified", mode: "sub_vendor", calculationQuantity: "2",
        baseRates: [{ scope: "sub_vendor", ratePaise: 5_000 }], baseCostPaise: 10_000,
        adjustedCostPaise: 12_500, issues: [mismatch] },
      mode: { ...line.mode!, state: "unavailable", issues: [mismatch],
        integrity: { status: "mismatch", activatedDigest: digest, observedDigest,
          candidateAvailability: [{ key: "sub_vendor", label: "Sub-vendor", available: true, issues: [] }] } } };
    const previews: unknown[] = []; const saves: unknown[] = [];
    server.use(
      http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", async ({ request }) => {
        previews.push(await request.json());
        return HttpResponse.json({ data: { ...previewResponse, preview: { ...configuredPreview, mode: "sub_vendor" } } });
      }),
      http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
        saves.push(await request.json()); return HttpResponse.json({ data: { id: "decision-recovered", version: 1 } });
      })
    );
    const user = userEvent.setup();
    renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one"
      source={estimateSource} line={observedLine} classification="standard" frozen={false} compact />);
    await user.click(screen.getByRole("button", { name: "Review mode for POP false ceiling" }));
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).not.toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Sub-vendor" }));
    expect(screen.getByRole("button", { name: "Preview calculation" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Reason" }), "Confirmed observed configuration cost");
    await user.click(screen.getByRole("checkbox", { name: /I reviewed the observed saved content/u }));
    await user.click(screen.getByRole("button", { name: "Preview calculation" }));
    await waitFor(() => expect(previews).toHaveLength(1));
    expect(previews[0]).toMatchObject({ mode: "sub_vendor", quantity: "2", expectedObservedDigest: observedDigest });
    await user.click(screen.getByRole("button", { name: "Save mode" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]).toMatchObject({ mode: "sub_vendor", expectedRevisionDigest: digest,
      recovery: { expectedObservedDigest: observedDigest, reason: "Confirmed observed configuration cost", acknowledge: true } });
  });

  it.each([false, true])("restores lost radio focus without stealing an intentional focus move: moved=%s", async moved => {
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    let client!: QueryClient;
    function Harness() { client = useQueryClient(); return <><button type="button">Another action</button>
      <ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
        line={line} classification="standard" frozen={false} /></>; }
    server.use(http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", async () => {
      await gate; return HttpResponse.json({ data: previewResponse });
    }), http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", () => {
      client.setQueryData(procurementBasketKeys.detail("project-one", "basket-one"), { lines: [{ ...line,
        mode: { ...line.mode, decision: { mode: "in_house" } } }] });
      return HttpResponse.json({ data: { id: "saved", version: 1 } });
    }));
    const user = userEvent.setup(); renderWithQuery(<Harness />);
    const radio = screen.getByRole("radio", { name: "In-house" });
    await user.click(radio);
    expect(radio).toBeDisabled();
    radio.blur(); // Browsers drop focus when the radio's fieldset becomes disabled.
    if (moved) await user.click(screen.getByRole("button", { name: "Another action" }));
    release();
    await waitFor(() => expect(radio).toBeEnabled());
    expect(moved ? screen.getByRole("button", { name: "Another action" }) : radio).toHaveFocus();
  });

  it.each(["PURCHASE_ORDER_MODE_QUANTITY_MISMATCH", "IN_HOUSE_COMPONENT_BASIS_CHANGED"])("allows explicit same-mode reconfirmation for %s with no alternative mode", async code => {
    const saves: unknown[] = [];
    const reconfirmLine: ProcurementBasketLine = { ...line, mode: { ...line.mode!, state: "unavailable", decision: {
      id: "saved", version: 2, sourceLineItemKey: line.sourceLineItemKey, mode: "in_house", quantity: "1", discountBps: 0, markupBasis: "starting",
      exceptionReason: null, revisionId: "revision-one", revisionDigest: digest, updatedAt: "2026-12-09T00:00:00Z"
    }, issues: [{ code, message: "Reconfirm this saved execution basis." }], availability: [
      { key: "in_house", label: "In-house", available: true, issues: [] },
      { key: "sub_vendor", label: "Sub-vendor", available: false, issues: [] }
    ] } };
    server.use(http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-previews", () => HttpResponse.json({ data: previewResponse })),
      http.post("/api/v1/procurement/projects/project-one/purchase-order-mode-decisions", async ({ request }) => {
        saves.push(await request.json()); return HttpResponse.json({ data: { id: "saved", version: 3 } });
      }));
    const user = userEvent.setup(); renderWithQuery(<ProcurementBasketModeEditor projectId="project-one" basketId="basket-one" source={estimateSource}
      line={reconfirmLine} classification="standard" frozen={false} />);
    await user.click(screen.getByRole("button", { name: "Review mode for POP false ceiling" }));
    expect(screen.getByRole("radio", { name: "In-house" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Sub-vendor" })).toBeDisabled();
    expect(saves).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Preview calculation" }));
    await user.click(await screen.findByRole("button", { name: "Save mode" }));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]).toMatchObject({ mode: "in_house", quantity: "2", expectedVersion: 2 });
  });

});
