import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AnnotationDocumentV1,
  EstimateDesignClientRevision
} from "../../api/types";
import { withPublishedReview } from "./clientEstimateReviewTestUtils";
import { tokenStorage } from "../../api/client";
import { authorizationFor } from "../../test/authFixtures";
import { renderApp } from "../../test/render";
import {
  projectDrawingAnnotationsToPage,
  projectDrawingCommentsToPage,
  projectPlanCommentsToDrawing,
  selectEditablePlanRequestForDrawing
} from "./ClientEstimateDrawings";

const client = {
  id: "client-1",
  name: "Aurora Homes",
  email: "client@lisno.example",
  role: "client" as const
};
const page = {
  id: "page-1",
  uploadId: "upload-1",
  pageNumber: 1,
  width: 1_000,
  height: 800
};
const emptyAnnotations: AnnotationDocumentV1 = {
  schemaVersion: 1,
  imageWidth: 1_000,
  imageHeight: 800,
  elements: []
};
const markedAnnotations: AnnotationDocumentV1 = {
  ...emptyAnnotations,
  elements: [{
    id: "client-note",
    type: "text",
    x: 0.25,
    y: 0.4,
    text: "Keep this opening",
    color: "#ef4444",
    strokeWidth: 2
  }]
};

function estimate(id: string, projectName: string, status = "sent_to_client") {
  return {
    id,
    leadId: `lead-${id}`,
    propertyType: "3BHK",
    rooms: [
      { id: "room-living", label: "Living Room", aliases: ["lounge"], icon: "🛋️", typeId: "living", sqft: 200 },
      { id: "room-bedroom", label: "Bedroom", icon: "🛏️", typeId: "bedroom", sqft: 160 }
    ],
    scopes: ["FC", "EL"],
    lineItems: [{
      catalogueId: "FC01",
      roomName: "  LOUNGE Layout  ",
      specification: "plain_gyp",
      unit: "sqft",
      rate: 95,
      quantity: 100,
      included: true
    }],
    subtotal: 100_000,
    gst: 18_000,
    total: 118_000,
    status,
    approvalRequired: true,
    projectId: null,
    lead: {
      _id: `lead-${id}`,
      clientName: "Aurora Homes",
      clientEmail: "client@lisno.example",
      projectName,
      location: "Bengaluru"
    }
  };
}

function drawing(
  id: string,
  title: string,
  roomId: string,
  scopeSectionId: string
) {
  return {
    id,
    uploadId: "upload-1",
    sourcePageId: "page-1",
    estimateId: "estimate-a",
    active: true,
    verified: true,
    roomId,
    scopeSectionId,
    catalogueId: "FC01",
    mappingStatus: "auto_mapped" as const,
    detectedTitle: title,
    displayTitle: title,
    source: "ocr" as const,
    roomConfidence: 0.98,
    scopeConfidence: 0.98,
    ocrConfidence: 0.98,
    roomEvidence: [{ value: roomId }],
    scopeEvidence: [{ value: scopeSectionId }]
  };
}

function revision(
  id: string,
  drawingId: string,
  label: string,
  roomId: string,
  scopeSectionId: string,
  reviewStatus: "submitted" | "approved" | "changes_requested",
  annotations: AnnotationDocumentV1 | null = null
) {
  return {
    id,
    drawingId,
    revisionNumber: 1,
    sourcePageId: "page-1",
    crop: { x: 0, y: 0, width: 1_000, height: 800 },
    roomId,
    scopeSectionId,
    catalogueId: "FC01",
    mappingStatus: "auto_mapped" as const,
    label,
    reviewStatus,
    submittedAt: "2026-07-30T00:00:00.000Z",
    reviewerId: reviewStatus === "submitted" ? null : "client-1",
    reviewedAt: reviewStatus === "submitted" ? null : "2026-07-30T01:00:00.000Z",
    changeSummary: reviewStatus === "changes_requested" ? "Move the opening left." : null,
    annotationLayerId: reviewStatus === "changes_requested" ? "layer-1" : null,
    annotations,
    replacementUploadId: null,
    replacesRevisionId: null,
    annotationDraft: null
  };
}

const drawings = [
  drawing("drawing-living", "Living ceiling", "room-living", "FC"),
  drawing("drawing-detail", "Living detail", "room-living", "FC"),
  drawing("drawing-electrical", "Bedroom electrical", "room-bedroom", "EL")
];
const revisions = [
  revision("revision-living", "drawing-living", "Living ceiling", "room-living", "FC", "submitted"),
  revision("revision-detail", "drawing-detail", "Living detail", "room-living", "FC", "approved"),
  revision(
    "revision-electrical",
    "drawing-electrical",
    "Bedroom electrical",
    "room-bedroom",
    "EL",
    "changes_requested",
    markedAnnotations
  )
];

function workspace(
  nextRevisions: EstimateDesignClientRevision[] = revisions,
  readiness = {
    ready: false,
    total: 3,
    approved: 1,
    awaitingReview: 1,
    changesRequested: 1
  }
) {
  return {
    uploads: [],
    pages: [page],
    drawings,
    revisions: nextRevisions,
    readiness
  };
}

function json(data: unknown, status = 200) {
  return Response.json({ data }, { status });
}

function commonResponse(url: string) {
  if (url.endsWith("/api/v1/auth/me")) return json(client);
  if (url.endsWith("/api/v1/auth/authorization")) {
    return json(authorizationFor(client.role));
  }
  if (url.includes("/api/v1/client/project-summaries?")) {
    return json({
      items: [],
      pagination: { limit: 100, offset: 0, total: 0, hasMore: false }
    });
  }
  if (url.endsWith("/api/v1/client/latest-approved-versions")) return json([]);
  return undefined;
}

beforeEach(() => {
  tokenStorage.set("client-token");
  vi.stubGlobal("PointerEvent", MouseEvent);
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:authenticated-drawing")
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn()
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function waitForCanvas() {
  await waitFor(() =>
    expect(document.querySelector("svg image")).toHaveAttribute(
      "href",
      "blob:authenticated-drawing"
    )
  );
  return screen.getByRole("img", { name: "Drawing annotation canvas" });
}

async function addTextNote() {
  const user = userEvent.setup();
  const canvas = await waitForCanvas();
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 1_000,
    height: 800,
    right: 1_000,
    bottom: 800,
    x: 0,
    y: 0,
    toJSON: () => ({})
  });
  await user.click(screen.getByRole("button", { name: "Text" }));
  fireEvent.pointerDown(canvas, {
    pointerId: 1,
    clientX: 250,
    clientY: 320
  });
  const noteDialog = screen.getByRole("dialog", { name: "Add text note" });
  await user.type(within(noteDialog).getByLabelText("Text note"), "Shift this door");
  await user.click(within(noteDialog).getByRole("button", { name: "Add note" }));
}

describe("client estimate drawings", () => {
  it("projects an extracted draft into its canonical page and deduplicates its submitted request", () => {
    const draftRevision = {
      ...revision("revision-living", "drawing-living", "Living ceiling", "room-living", "FC", "submitted"),
      crop: { x: 200, y: 100, width: 400, height: 300 },
      annotationDraft: {
        id: "draft-1",
        revisionId: "revision-living",
        version: 1,
        annotations: {
          schemaVersion: 1 as const,
          imageWidth: 400,
          imageHeight: 300,
          elements: [{ id: "crop-note", type: "text" as const, x: 0.5, y: 0.5, text: "Move crop", color: "#ef4444", strokeWidth: 2 }]
        }
      }
    };
    const drawingWorkspace = { ...workspace([draftRevision]), drawings: [drawings[0]!] };
    const planPage = { ...page, currentRevisionId: "manifest-1", status: "awaiting_review" as const, thumbnailUrl: "/thumb", currentImageUrl: "/current", annotationDraft: null };
    const planWorkspace = { uploads: [{ id: "upload-1", originalFilename: "plan.pdf", mimeType: "application/pdf", pageCount: 1, pages: [planPage] }], pages: [planPage], openRequests: [] };

    expect(projectDrawingAnnotationsToPage(planPage, drawingWorkspace, planWorkspace)).toEqual([
      expect.objectContaining({ id: "drawing:revision-living:crop-note", x: 0.4, y: 0.3125 })
    ]);

    const submitted = {
      ...planWorkspace,
      openRequests: [{
        id: "request-1", sourcePageId: "page-1", version: 1, summary: "Move crop",
        annotations: { schemaVersion: 1 as const, imageWidth: 1000, imageHeight: 800, elements: [{ id: "crop-note", type: "text" as const, x: 0.4, y: 0.3125, text: "Move crop", color: "#ef4444", strokeWidth: 2 }] },
        targets: [{ drawingId: "drawing-living", requestedRevisionId: "revision-living", status: "open" as const, resolvedByRevisionId: null }],
        unassigned: false, status: "open" as const
      }]
    };
    expect(projectDrawingAnnotationsToPage(planPage, drawingWorkspace, submitted)).toEqual([
      expect.objectContaining({ id: "request:request-1:crop-note", x: 0.4, y: 0.3125 })
    ]);
    expect(projectDrawingCommentsToPage(planPage, drawingWorkspace, submitted)).toEqual([
      { id: "request-1", summary: "Move crop", status: "open", source: "plan" }
    ]);
    expect(projectPlanCommentsToDrawing("drawing-living", submitted)).toEqual([
      { id: "request-1", summary: "Move crop", status: "open", source: "plan" }
    ]);
    expect(projectPlanCommentsToDrawing("drawing-detail", submitted)).toEqual([]);
    expect(selectEditablePlanRequestForDrawing("drawing-living", submitted)).toMatchObject({ id: "request-1", version: 1, summary: "Move crop" });

    const replacementRevision = {
      ...draftRevision,
      id: "revision-living-2",
      revisionNumber: 2,
      sourcePageId: "replacement-page",
      crop: { x: 0, y: 0, width: 800, height: 600 },
      replacesRevisionId: "revision-living",
      annotationDraft: {
        ...draftRevision.annotationDraft,
        id: "draft-2",
        revisionId: "revision-living-2",
        annotations: { ...draftRevision.annotationDraft.annotations, imageWidth: 800, imageHeight: 600 }
      }
    };
    const replacementWorkspace = {
      ...drawingWorkspace,
      pages: [...drawingWorkspace.pages, { ...page, id: "replacement-page", uploadId: "replacement-upload", width: 800, height: 600 }],
      revisions: [{ ...draftRevision, annotationDraft: null }, replacementRevision]
    };
    expect(projectDrawingAnnotationsToPage(planPage, replacementWorkspace, planWorkspace)).toEqual([
      expect.objectContaining({ id: "drawing:revision-living-2:crop-note", x: 0.4, y: 0.3125 })
    ]);
    expect(projectDrawingCommentsToPage(planPage, {
      ...replacementWorkspace,
      revisions: [{ ...draftRevision, annotationDraft: null }, { ...replacementRevision, changeSummary: "Use revised cabinet width" }]
    }, planWorkspace)).toEqual([
      { id: "drawing:revision-living-2", summary: "Use revised cabinet width", status: "submitted", source: "drawing" }
    ]);
  });

  it.each([
    [{ width: 80, height: 160 }, { x: 0.155, y: 0.2 }],
    [{ width: 320, height: 100 }, { x: 0.21, y: 0.16875 }]
  ])("projects a fitted replacement's edge onto its visible content for %j", (source, expected) => {
    const original = { ...revisions[0]!, crop: { x: 50, y: 60, width: 160, height: 100 } };
    const replacement = { ...original, id: "fitted-revision", revisionNumber: 2, sourcePageId: "replacement-page", replacesRevisionId: original.id,
      crop: { x: 0, y: 0, ...source }, annotations: { schemaVersion: 1 as const, imageWidth: source.width, imageHeight: source.height,
        elements: [{ id: "edge", type: "text" as const, x: 1, y: 1, text: "Edge", color: "#ff0000", strokeWidth: 2 }] } };
    const planPage = { ...page, currentRevisionId: "manifest-1", status: "awaiting_review" as const, thumbnailUrl: "/thumb", currentImageUrl: "/current", annotationDraft: null };
    const drawingWorkspace = { ...workspace([original, replacement]), drawings: [drawings[0]!] };
    expect(projectDrawingAnnotationsToPage(planPage, drawingWorkspace, { uploads: [], pages: [planPage], openRequests: [] })).toEqual([
      expect.objectContaining({ id: "drawing:fitted-revision:edge", ...expected })
    ]);
  });

  it("loads drawings only inside the matching expanded estimate and keeps preview expansion state", async () => {
    const estimates = [
      estimate("estimate-a", "Aurora Villa"),
      estimate("estimate-b", "Cedar Loft", "client_approved")
    ];
    const requestedWorkspaces: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const common = commonResponse(url);
      if (common) return common;
      if (url.endsWith("/api/v1/client/estimates")) return json(estimates);
      if (url.endsWith("/api/v1/client/estimates/estimate-a/design-drawings")) {
        requestedWorkspaces.push("estimate-a");
        const data = workspace();
        return json({
          ...data,
          uploads: [{ id: "upload-1", layoutType: "layout_2d" }, { id: "upload-3d", layoutType: "layout_3d" }, { id: "upload-render", layoutType: "renders" }],
          drawings: [
            ...data.drawings.map((item) => item.id === "drawing-detail" ? { ...item, uploadId: "upload-3d", sourcePageId: "page-3d" } : item),
            { ...drawing("drawing-excluded", "Excluded ceiling detail", "room-living", "FC"), catalogueId: "FC02" },
            drawing("drawing-extra", "Another 2D plan", "room-living", "FC"),
            { ...drawing("drawing-render", "Living room render", "room-living", "FC"), uploadId: "upload-render" },
            { ...drawing("drawing-legacy", "Unclassified plan", "room-living", "FC"), uploadId: "upload-legacy" }
          ],
          pages: [...data.pages, { ...page, id: "page-3d", uploadId: "upload-3d" }],
          revisions: [
            ...data.revisions.map((item) => item.id === "revision-detail" ? { ...item, sourcePageId: "page-3d" } : item),
            revision("revision-excluded", "drawing-excluded", "Excluded ceiling detail", "room-living", "FC", "submitted"),
            revision("revision-extra", "drawing-extra", "Another 2D plan", "room-living", "FC", "submitted"),
            revision("revision-render", "drawing-render", "Living room render", "room-living", "FC", "submitted"),
            revision("revision-legacy", "drawing-legacy", "Unclassified plan", "room-living", "FC", "submitted")
          ]
        });
      }
      if (url.endsWith("/api/v1/client/estimates/estimate-b/design-drawings")) {
        requestedWorkspaces.push("estimate-b");
        return json(workspace([
          revision(
            "revision-living",
            "drawing-living",
            "Living ceiling",
            "room-living",
            "FC",
            "submitted"
          )
        ], {
          ready: false,
          total: 1,
          approved: 0,
          awaitingReview: 1,
          changesRequested: 0
        }));
      }
      if (url.includes("/api/v1/estimate-design-revisions/") && url.endsWith("/image")) {
        return new Response(new Blob(["image"], { type: "image/png" }));
      }
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();

    renderApp(["/client?estimate="]);
    const villa = (await screen.findByRole("heading", {
      name: "Aurora Villa",
      level: 3
    })).closest("article")!;
    const loft = screen.getByRole("heading", {
      name: "Cedar Loft",
      level: 3
    }).closest("article")!;
    expect(within(villa).queryByText("Living ceiling")).not.toBeInTheDocument();
    expect(within(loft).queryByText("Living ceiling")).not.toBeInTheDocument();

    const villaToggle = within(villa).getByRole("button", { name: /Aurora Villa/ });
    await user.click(villaToggle);

    const ceilingGroup = await within(villa).findByRole("region", {
      name: "Living Room, False Ceiling drawings"
    });
    const layout2d = within(ceilingGroup).getByRole("region", { name: "2D layouts" });
    const layout3d = within(ceilingGroup).getByRole("region", { name: "3D layouts" });
    expect(layout2d).toHaveTextContent("Living ceiling");
    expect(layout2d).toHaveTextContent("Another 2D plan");
    expect(layout3d).toHaveTextContent("Living detail");
    expect(within(ceilingGroup).queryByRole("region", { name: "Renders" })).not.toBeInTheDocument();
    expect(within(ceilingGroup).queryByText("Living room render")).not.toBeInTheDocument();
    expect(within(ceilingGroup).getByText("Unclassified plan")).toBeVisible();
    expect(within(villa).queryByRole("region", { name: "Bedroom, Electrical drawings" })).not.toBeInTheDocument();
    const misc = within(villa).getByRole("region", { name: "Miscellaneous drawings" });
    expect(misc).toHaveTextContent("Bedroom electrical");
    expect(misc).toHaveTextContent("Excluded ceiling detail");
    expect(within(loft).queryByText("Living ceiling")).not.toBeInTheDocument();
    expect(requestedWorkspaces).toEqual(["estimate-a"]);

    const mappedPreview = within(ceilingGroup).getByRole("button", {
      name: "Preview Living ceiling"
    });
    expect(mappedPreview).toHaveClass("button", "button--secondary");
    await user.click(mappedPreview);
    await waitForCanvas();
    expect(screen.getByRole("toolbar", { name: "Annotation tools" })).toBeVisible();
    await user.click(within(screen.getByRole("dialog", {
      name: "Living ceiling preview"
    })).getByRole("button", {
      name: "Close Living ceiling preview"
    }));
    expect(villaToggle).toHaveAttribute("aria-expanded", "true");

    const readOnlyPreview = within(ceilingGroup).getByRole("button", {
      name: "Preview Living detail"
    });
    expect(readOnlyPreview).toHaveClass("button", "button--secondary");
    await user.click(readOnlyPreview);
    await waitForCanvas();
    expect(screen.queryByRole("toolbar", { name: "Annotation tools" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save as draft" })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog", {
      name: "Living detail preview"
    })).getByRole("button", {
      name: "Close Living detail preview"
    }));

    await user.click(within(loft).getByRole("button", { name: /Cedar Loft/ }));
    const finalRow = await within(loft).findByRole("article", {
      name: "Living ceiling drawing"
    });
    await user.click(within(finalRow).getByRole("button", {
      name: "Preview Living ceiling"
    }));
    await waitForCanvas();
    expect(screen.queryByRole("toolbar", { name: "Annotation tools" })).not.toBeInTheDocument();
    expect(requestedWorkspaces).toEqual(["estimate-a", "estimate-b"]);
  });

  it("shows a submitted true-null mapping in a client Misc group", async () => {
    const miscDrawing = {
      ...drawing("drawing-misc", "Unassigned TV detail", "", ""),
      roomId: null,
      scopeSectionId: null,
      catalogueId: null,
      mappingStatus: "misc" as const
    };
    const miscRevision = {
      ...revision(
        "revision-misc",
        "drawing-misc",
        "Unassigned TV detail",
        "",
        "",
        "submitted"
      ),
      roomId: null,
      scopeSectionId: null,
      catalogueId: null,
      mappingStatus: "misc" as const
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const common = commonResponse(url);
      if (common) return common;
      if (url.endsWith("/api/v1/client/estimates")) {
        return json([estimate("estimate-a", "Aurora Villa")]);
      }
      if (url.endsWith(
        "/api/v1/client/estimates/estimate-a/design-drawings"
      )) {
        return json({
          uploads: [],
          pages: [page],
          drawings: [miscDrawing],
          revisions: [miscRevision],
          readiness: {
            ready: false,
            total: 1,
            approved: 0,
            awaitingReview: 1,
            changesRequested: 0
          }
        });
      }
      if (url.includes("/estimate-design-revisions/")) {
        return new Response(new Blob(["image"], { type: "image/png" }));
      }
      throw new Error(`Unhandled request: ${url}`);
    });

    const user = userEvent.setup();
    renderApp(["/client?estimate="]);
    const card = (await screen.findByRole("heading", {
      name: "Aurora Villa",
      level: 3
    })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));

    const misc = await within(card).findByRole("region", {
      name: "Miscellaneous drawings"
    });
    expect(within(misc).getByRole("heading", {
      name: "Miscellaneous",
      level: 5
    })).toBeVisible();
    expect(misc).toHaveTextContent(
      "This drawing has no matching included estimate item."
    );
    expect(within(misc).getByRole("article", {
      name: "Unassigned TV detail drawing"
    })).toBeVisible();
    expect(within(misc).getByRole("button", {
      name: "Preview Unassigned TV detail"
    })).toHaveClass("button", "button--secondary");
    expect(within(misc).getByRole("button", {
      name: "Approve Unassigned TV detail"
    })).toBeEnabled();
  });

  it("uses the exact plural copy for multiple client Misc drawings", async () => {
    const miscDrawings = [
      {
        ...drawing("drawing-misc-one", "Unassigned TV detail", "", ""),
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc" as const
      },
      {
        ...drawing("drawing-misc-two", "Unassigned profile detail", "", ""),
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc" as const
      }
    ];
    const miscRevisions = [
      {
        ...revision(
          "revision-misc-one",
          "drawing-misc-one",
          "Unassigned TV detail",
          "",
          "",
          "submitted"
        ),
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc" as const
      },
      {
        ...revision(
          "revision-misc-two",
          "drawing-misc-two",
          "Unassigned profile detail",
          "",
          "",
          "submitted"
        ),
        roomId: null,
        scopeSectionId: null,
        catalogueId: null,
        mappingStatus: "misc" as const
      }
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const common = commonResponse(url);
      if (common) return common;
      if (url.endsWith("/api/v1/client/estimates")) {
        return json([estimate("estimate-a", "Aurora Villa")]);
      }
      if (url.endsWith(
        "/api/v1/client/estimates/estimate-a/design-drawings"
      )) {
        return json({
          uploads: [],
          pages: [page],
          drawings: miscDrawings,
          revisions: miscRevisions,
          readiness: {
            ready: false,
            total: 2,
            approved: 0,
            awaitingReview: 2,
            changesRequested: 0
          }
        });
      }
      if (url.includes("/estimate-design-revisions/")) {
        return new Response(new Blob(["image"], { type: "image/png" }));
      }
      throw new Error(`Unhandled request: ${url}`);
    });

    const user = userEvent.setup();
    renderApp(["/client?estimate="]);
    const card = (await screen.findByRole("heading", {
      name: "Aurora Villa",
      level: 3
    })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));

    const misc = await within(card).findByRole("region", {
      name: "Miscellaneous drawings"
    });
    expect(misc).toHaveTextContent(
      "These drawings have no matching included estimate items."
    );
  });

  it("restores a saved annotation draft after the estimate workspace remounts and submits one marked change request independently", async () => {
    let currentRevisions = revisions.map((item) => {
      if (item.id === "revision-living") {
        return {
          ...item,
          crop: { x: 100, y: 50, width: 400, height: 300 }
        };
      }
      return item.id === "revision-electrical"
        ? revision(
            "revision-electrical",
            "drawing-electrical",
            "Bedroom electrical",
            "room-bedroom",
            "EL",
            "submitted"
          )
        : item;
    });
    const requests: Array<{ url: string; body?: unknown }> = [];
    let savedDraft: AnnotationDocumentV1 | null = null;
    let draftVersion = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const common = commonResponse(url);
      if (common) return common;
      if (url.endsWith("/api/v1/client/estimates")) {
        return json([estimate("estimate-a", "Aurora Villa")]);
      }
      if (url.endsWith("/api/v1/client/estimates/estimate-a/design-drawings")) {
        const approved = currentRevisions.filter((item) => item.reviewStatus === "approved").length;
        const changesRequested = currentRevisions.filter(
          (item) => item.reviewStatus === "changes_requested"
        ).length;
        return json(workspace(currentRevisions.map((item) =>
          item.id === "revision-living"
            ? {
                ...item,
                annotationDraft: savedDraft
                  ? {
                      id: "draft-revision-living",
                      revisionId: "revision-living",
                      version: draftVersion,
                      annotations: savedDraft
                    }
                  : null
              }
            : item
        ), {
          ready: approved === currentRevisions.length,
          total: currentRevisions.length,
          approved,
          awaitingReview: currentRevisions.length - approved - changesRequested,
          changesRequested
        }));
      }
      if (url.includes("/api/v1/estimate-design-revisions/") && url.endsWith("/image")) {
        return new Response(new Blob(["image"], { type: "image/png" }));
      }
      if (url.endsWith("/api/v1/client/estimate-design-revisions/revision-living/annotation-draft")) {
        const body = JSON.parse(String(init?.body));
        expect(body.version).toBe(draftVersion);
        requests.push({ url, body });
        savedDraft = body.annotations;
        draftVersion += 1;
        return json({
          id: "draft-revision-living",
          revisionId: "revision-living",
          version: draftVersion,
          annotations: savedDraft
        });
      }
      if (url.endsWith("/api/v1/client/estimate-design-revisions/revision-living/decision")) {
        const body = JSON.parse(String(init?.body));
        requests.push({ url, body });
        currentRevisions = currentRevisions.map((item) =>
          item.id === "revision-living"
            ? {
                ...item,
                reviewStatus: "changes_requested" as const,
                changeSummary: body.summary,
                annotations: body.annotations
              }
            : item
        );
        return json(currentRevisions.find((item) => item.id === "revision-living"));
      }
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();

    renderApp(["/client?estimate="]);
    const card = (await screen.findByRole("heading", {
      name: "Aurora Villa",
      level: 3
    })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));
    const livingRow = await within(card).findByRole("article", {
      name: "Living ceiling drawing"
    });
    const electricalRow = within(card).getByRole("article", {
      name: "Bedroom electrical drawing"
    });
    await user.click(within(livingRow).getByRole("button", {
      name: "Preview Living ceiling"
    }));
    await addTextNote();
    await user.click(screen.getByRole("button", { name: "Save as draft" }));

    await waitFor(() => expect(requests[0]?.body).toEqual({
      version: 0,
      annotations: expect.objectContaining({
        schemaVersion: 1,
        imageWidth: 400,
        imageHeight: 300,
        elements: [expect.objectContaining({ type: "text", text: "Shift this door" })]
      })
    }));
    expect(within(livingRow).getByText("Awaiting client review")).toBeVisible();
    expect(within(electricalRow).getByText("Awaiting client review")).toBeVisible();

    await user.click(within(screen.getByRole("dialog", {
      name: "Living ceiling preview"
    })).getByRole("button", {
      name: "Close Living ceiling preview"
    }));
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));

    const restoredLivingRow = await within(card).findByRole("article", {
      name: "Living ceiling drawing"
    });
    const restoredElectricalRow = within(card).getByRole("article", {
      name: "Bedroom electrical drawing"
    });
    await user.click(within(restoredLivingRow).getByRole("button", {
      name: "Preview Living ceiling"
    }));
    await waitForCanvas();
    expect(within(screen.getByRole("dialog", {
      name: "Living ceiling preview"
    })).getByText("Shift this door")).toBeVisible();

    await addTextNote();
    await user.click(screen.getByRole("button", { name: "Save as draft" }));
    await waitFor(() => expect(requests[1]?.body).toEqual({
      version: 1,
      annotations: expect.objectContaining({
        elements: [
          expect.objectContaining({ type: "text", text: "Shift this door" }),
          expect.objectContaining({ type: "text", text: "Shift this door" })
        ]
      })
    }));

    await user.type(screen.getByLabelText("Change summary"), "Shift the door left.");
    await user.click(screen.getByRole("button", { name: "Submit change request" }));

    await waitFor(() => expect(requests[2]?.body).toEqual({
      version: 1,
      decision: "request_changes",
      summary: "Shift the door left.",
      annotations: expect.objectContaining({
        imageWidth: 400,
        imageHeight: 300,
        elements: [
          expect.objectContaining({ type: "text", text: "Shift this door" }),
          expect.objectContaining({ type: "text", text: "Shift this door" })
        ]
      })
    }));
    expect(await within(card).findByText("Changes requested")).toBeVisible();
    expect(within(restoredElectricalRow).getByText("Awaiting client review")).toBeVisible();
  });

  it("keeps an in-flight drawing approval scoped to its own row", async () => {
    let resolveApproval: ((response: Response) => void) | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const common = commonResponse(url);
      if (common) return common;
      if (url.endsWith("/api/v1/client/estimates")) {
        return json([estimate("estimate-a", "Aurora Villa")]);
      }
      if (url.endsWith("/api/v1/client/estimates/estimate-a/design-drawings")) {
        return json(workspace());
      }
      if (url.includes("/api/v1/estimate-design-revisions/") && url.endsWith("/image")) {
        return new Response(new Blob(["image"], { type: "image/png" }));
      }
      if (
        url.endsWith("/api/v1/client/estimate-design-revisions/revision-living/decision") &&
        init?.method === "POST"
      ) {
        return new Promise<Response>((resolve) => {
          resolveApproval = resolve;
        });
      }
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();

    renderApp(["/client?estimate="]);
    const card = (await screen.findByRole("heading", {
      name: "Aurora Villa",
      level: 3
    })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));
    const livingRow = await within(card).findByRole("article", {
      name: "Living ceiling drawing"
    });
    const electricalRow = within(card).getByRole("article", {
      name: "Bedroom electrical drawing"
    });
    await user.click(within(livingRow).getByRole("button", {
      name: "Approve Living ceiling"
    }));

    expect(within(livingRow).getByRole("button", {
      name: "Approving Living ceiling"
    })).toBeDisabled();
    expect(within(electricalRow).getByRole("button", {
      name: "Review changes for Bedroom electrical"
    })).toBeEnabled();

    resolveApproval?.(json(revisions[0]));
  });

  it("refreshes a conflicting commercial decision without mutating drawing approvals", async () => {
    let workspaceReads = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const common = commonResponse(url);
      if (common) return common;
      if (url.endsWith("/api/v1/client/estimates")) {
        return json([withPublishedReview(estimate("estimate-a", "Aurora Villa"))]);
      }
      if (url.endsWith("/api/v1/client/estimates/estimate-a/design-drawings")) {
        workspaceReads += 1;
        return json(workspace(revisions.map((item) => ({
          ...item,
          reviewStatus: "approved" as const
        })), workspaceReads === 1 ? {
          ready: true,
          total: 3,
          approved: 3,
          awaitingReview: 0,
          changesRequested: 0
        } : {
          ready: false,
          total: 3,
          approved: 2,
          awaitingReview: 1,
          changesRequested: 0
        }));
      }
      if (
        url.endsWith("/api/v1/client/estimates/estimate-a/decision") &&
        init?.method === "POST"
      ) {
        return Response.json({
          error: {
            code: "ESTIMATE_DRAWINGS_UNRESOLVED",
            message: "Every submitted drawing must be approved before approving the estimate."
          }
        }, { status: 409 });
      }
      throw new Error(`Unhandled request: ${url}`);
    });
    const user = userEvent.setup();

    renderApp(["/client?estimate="]);
    const card = (await screen.findByRole("heading", {
      name: "Aurora Villa",
      level: 3
    })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: /Aurora Villa/ }));
    const approve = await within(card).findByRole("button", {
      name: "Approve estimate"
    });
    expect(approve).toBeEnabled();
    expect(within(card).getByText("3 of 3 drawings approved.")).toBeVisible();

    await user.click(approve);
    await user.click(screen.getByRole("button", { name: "Confirm approval" }));

    expect(await within(card).findByRole("alert")).toHaveTextContent(
      "Every submitted drawing must be approved before approving the estimate."
    );
    expect(within(card).queryByRole("button", { name: "Approve estimate" })).not.toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Refresh estimate" }));
    expect(await within(card).findByRole("button", { name: "Approve estimate" })).toBeEnabled();
    expect(workspaceReads).toBe(1);
    expect(within(card).getByText("3 of 3 drawings approved.")).toBeVisible();
  });
});
