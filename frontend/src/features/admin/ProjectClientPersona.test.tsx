import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { tokenStorage } from "../../api/client";
import type { AdminProjectSummary } from "../../api/types";
import { ProjectClientPersona } from "./ProjectClientPersona";

const auth = vi.hoisted(() => ({ authorization: { permissions: [] as string[] } }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
beforeEach(() => { auth.authorization.permissions = []; });

const project: AdminProjectSummary = {
  id: "project-one", name: "Residence one", status: "planning", location: "Pune",
  client: { name: "Client One", email: "client-one@example.test", mobile: "9000000001" },
  propertyType: "3BHK", budgetMin: 800000, budgetMax: 1200000,
  estimator: null, lead: null, estimate: null, createdAt: "2026-11-24T00:00:00Z",
  nativePlace: "Mysuru", preferredLanguage: "kannada", languagesKnown: ["kannada", "english"],
  category: "self_use", tentativeBudget: "Around 10 lakh, subject to scope", closureTentativeDate: "2026-11-24"
};
const siteScope = {
  lead: { id: "lead-one", stage: "contacted", nextAction: "Site visit", nextActionAt: "2026-12-18T18:30:00.000Z" },
  siteAddress: "Flat 402, Lake View Residency, Baner", builder: "Lake View Residency", areaSqft: 1450, possessionDate: "2027-03-31",
  roomsInScope: ["living_room", "kitchen", "master_bedroom"], decisionMakers: "Mr Rao (owner), Mrs Rao", referredByName: "Anita Desai",
  leadTemperature: "hot", budgetBand: "15_20l",
  floorPlan: { fileName: "lake-view-402.pdf", mimeType: "application/pdf", sizeBytes: 2_516_582, uploadedAt: "2026-12-16T06:00:00.000Z" }
} satisfies Partial<AdminProjectSummary>;

function expectField(label: string, value: string) {
  const region = screen.getByRole("region", { name: "Client persona" });
  expect(within(region).getByText(label, { selector: "dt" }).nextElementSibling).toHaveTextContent(value);
}

describe("ProjectClientPersona", () => {
  it("shows captured intake facts with semantic labels and no inferred persona information", async () => {
    const view = render(<main><h1>Project</h1><ProjectClientPersona project={project} /></main>);
    for (const [label, value] of [
      ["Client name", "Client One"], ["Email", "client-one@example.test"], ["Mobile", "9000000001"],
      ["Native place", "Mysuru"], ["Preferred language", "Kannada"], ["Languages known", "Kannada, English"],
      ["Purpose", "Self use"], ["Budget", "Around 10 lakh, subject to scope"],
      ["Tentative closure date", "24 Nov 2026"]
    ]) expectField(label, value);
    expect(screen.getByText("24 Nov 2026")).toHaveAttribute("datetime", "2026-11-24");
    expect(screen.queryByText(/expected completion|handover|design preferences|personality/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("uses explicit empty states for absent historical metadata and empty contact fields", () => {
    render(<ProjectClientPersona project={{
      ...project, client: { name: " ", email: "", mobile: "" }, nativePlace: undefined,
      preferredLanguage: null, languagesKnown: [], category: undefined, tentativeBudget: "  ", closureTentativeDate: null
    }} />);
    // Nine intake facts and the nine site and scope facts that older projects never captured.
    expect(within(screen.getByRole("region", { name: "Client persona" })).getAllByText("Not captured")).toHaveLength(18);
    expect(screen.queryByRole("button", { name: /floor plan/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
  });

  it("does not turn unknown legacy language or purpose codes into invented labels", () => {
    const legacy = { ...project };
    Reflect.set(legacy, "preferredLanguage", "unknown-language");
    Reflect.set(legacy, "languagesKnown", ["unknown-language"]);
    Reflect.set(legacy, "category", "unknown-purpose");
    render(<ProjectClientPersona project={legacy} />);
    expectField("Preferred language", "Not captured");
    expectField("Languages known", "Not captured");
    expectField("Purpose", "Not captured");
    expect(screen.queryByText(/unknown-language|unknown-purpose/)).not.toBeInTheDocument();
  });

  it.each(["2026-02-29", "2026-13-01", "2026-11-24T12:00:00Z", "not-a-date"])("handles invalid calendar date %s without guessing", closureTentativeDate => {
    render(<ProjectClientPersona project={{ ...project, closureTentativeDate }} />);
    expectField("Tentative closure date", "Not captured");
    expect(document.querySelector("time")).toBeNull();
  });

  it("keeps leap-day calendar dates on the captured day", () => {
    render(<ProjectClientPersona project={{ ...project, closureTentativeDate: "2024-02-29" }} />);
    expectField("Tentative closure date", "29 Feb 2024");
    expect(screen.getByText("29 Feb 2024")).toHaveAttribute("datetime", "2024-02-29");
  });

  it("shows the site and scope values read-only, with labels instead of stored keys", async () => {
    const view = render(<main><h1>Project</h1><ProjectClientPersona project={{ ...project, ...siteScope }} /></main>);
    for (const [label, value] of [
      ["Lead temperature", "Hot"], ["Site address", "Flat 402, Lake View Residency, Baner"], ["Builder / project", "Lake View Residency"],
      ["Carpet area", "1,450 sq ft"], ["Possession / key date", "31 Mar 2027"], ["Rooms in scope", "Living room, Kitchen, Master bedroom"],
      ["Decision makers", "Mr Rao (owner), Mrs Rao"], ["Referred by", "Anita Desai"], ["Floor plan", "lake-view-402.pdf 2.4 MB"]
    ]) expectField(label, value);
    expect(screen.getByText("31 Mar 2027")).toHaveAttribute("datetime", "2027-03-31");
    expect(screen.queryByText(/living_room|15_20l/)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /upload|replace|remove|edit/i })).not.toBeInTheDocument();
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("shows the budget band, then the text entered before bands, then an explicit empty state", () => {
    const view = render(<ProjectClientPersona project={{ ...project, budgetBand: "15_20l" }} />);
    expectField("Budget", "₹15–20 L");
    expect(screen.queryByText("Around 10 lakh, subject to scope")).not.toBeInTheDocument();
    view.rerender(<ProjectClientPersona project={{ ...project, budgetBand: null }} />);
    expectField("Budget", "Around 10 lakh, subject to scope");
    // Saved minimum and maximum figures are never turned into a budget here.
    view.rerender(<ProjectClientPersona project={{ ...project, budgetBand: null, tentativeBudget: null }} />);
    expectField("Budget", "Not captured");
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
  });

  it("offers the floor plan only to a reader who may open it, through the authenticated endpoint", async () => {
    const view = render(<ProjectClientPersona project={{ ...project, ...siteScope }} />);
    expectField("Floor plan", "lake-view-402.pdf 2.4 MB");
    expect(screen.queryByRole("button", { name: "View floor plan" })).not.toBeInTheDocument();

    auth.authorization.permissions = ["estimation.lead_floor_plan.read"];
    view.rerender(<ProjectClientPersona project={{ ...project, ...siteScope, floorPlan: null }} />);
    expectField("Floor plan", "Not captured");
    expect(screen.queryByRole("button", { name: "View floor plan" })).not.toBeInTheDocument();
    // Without the lead there is nothing to open the file through.
    view.rerender(<ProjectClientPersona project={{ ...project, ...siteScope, lead: null }} />);
    expect(screen.queryByRole("button", { name: "View floor plan" })).not.toBeInTheDocument();

    view.rerender(<ProjectClientPersona project={{ ...project, ...siteScope }} />);
    tokenStorage.set("admin-token");
    const requests: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      requests.push(`${init?.method ?? "GET"} ${String(input)}`);
      return new Response(new Blob(["%PDF-1.7"], { type: "application/pdf" }), { headers: { "Content-Disposition": 'attachment; filename="lake-view-402.pdf"' } });
    });
    const createObjectURL = vi.fn(() => "blob:floor-plan");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "View floor plan" });
    button.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(requests).toEqual(["GET /api/v1/leads/lead-one/floor-plan"]);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:floor-plan"));
  });

  it("preserves long captured text and immediately replaces it when the project changes", () => {
    const longBudget = "Please include the existing furniture and allow for staged purchases after the initial rooms are finished.";
    const view = render(<ProjectClientPersona project={{ ...project, tentativeBudget: longBudget }} />);
    expectField("Budget", longBudget);
    view.rerender(<ProjectClientPersona project={{
      ...project, id: "project-two", name: "Residence two", category: "rental", nativePlace: "Kochi",
      client: { name: "Client Two", email: "client-two@example.test", mobile: "9000000002" },
      languagesKnown: ["malayalam"], preferredLanguage: "malayalam", tentativeBudget: null, closureTentativeDate: null
    }} />);
    expectField("Client name", "Client Two");
    expectField("Purpose", "Rental");
    expectField("Preferred language", "Malayalam");
    expectField("Languages known", "Malayalam");
    expectField("Budget", "Not captured");
    expect(screen.queryByText("Client One")).not.toBeInTheDocument();
    expect(screen.queryByText("client-one@example.test")).not.toBeInTheDocument();
    expect(screen.queryByText(longBudget)).not.toBeInTheDocument();
    expect(screen.queryByText("24 Nov 2026")).not.toBeInTheDocument();
  });
});
