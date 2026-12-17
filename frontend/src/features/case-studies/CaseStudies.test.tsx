import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { it, expect, vi, beforeEach } from "vitest";
import { CaseStudyEditor, LeadCaseStudies, CaseStudyLibrary } from "./CaseStudies";
import type { ReactNode } from "react";
const auth = vi.hoisted(() => ({ user: { id: "staff", role: "estimator_sales" } }));
const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../api/client", async (original) => ({
  ...(await original<typeof import("../../api/client")>()),
  apiClient: api,
}));
function show(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </MemoryRouter>,
  );
  return userEvent.setup();
}
beforeEach(() => {
  auth.user.role = "estimator_sales";
  vi.clearAllMocks();
});
const items = [1100, 1400, 1600].map((area) => ({
  id: String(area),
  area,
  propertyType: "3BHK",
  tier: "Premium",
  actualStart: "2025-01-01",
  actualEnd: "2025-03-01",
}));
const matches = { tier: "Premium", version: 0, items, locationKnown: true, budgetKnown: true };
it("limits a stalled suggestion to two matched projects", async () => {
  api.get.mockImplementation(async (url: string) =>
    url.endsWith("/case-shares") ? { links: [], opens: [] } : matches,
  );
  show(<LeadCaseStudies leadId="l" compact stalled />);
  expect(await screen.findByText(/1100 sq ft.*1400 sq ft/)).toBeVisible();
  expect(screen.queryByText(/1600/)).toBeNull();
});
it("updates tier only for the current lead and handles no results", async () => {
  api.get.mockImplementation(async (url: string) =>
    url.endsWith("/case-shares") ? { links: [], opens: [] } : matches,
  );
  api.put.mockResolvedValue({ ...matches, tier: "Signature", version: 1, items: [] });
  const user = show(<LeadCaseStudies leadId="l" />);
  await user.selectOptions(await screen.findByLabelText("Preferred design tier"), "Signature");
  expect(await screen.findByText(/No eligible completed projects/)).toBeVisible();
  expect(api.put).toHaveBeenCalledWith("/leads/l/case-studies", { tier: "Signature", version: 0 });
});
it("keeps the case study editor hidden from Sales", () => {
  show(<CaseStudyEditor projectId="p" />);
  expect(api.get).not.toHaveBeenCalled();
});
it("saves draft amounts in paise and preserves explicit refusal", async () => {
  auth.user.role = "site_manager";
  api.get.mockResolvedValue({
    version: 0,
    propertyType: "",
    area: null,
    valuePaise: null,
    consent: "unknown",
    ready: false,
  });
  const user = show(<CaseStudyEditor projectId="p" />);
  await user.click(screen.getByText("Project case study"));
  await user.type(await screen.findByLabelText("Final value (₹)"), "12000.75");
  await user.selectOptions(screen.getByLabelText("Client consent"), "no");
  await user.click(screen.getByRole("button", { name: "Save case study" }));
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith(
      "/projects/p/case-study",
      expect.objectContaining({ valuePaise: 1200075, version: 0, consent: "no", ready: false }),
    ),
  );
});
it("filters the admin library and preserves pagination filters", async () => {
  auth.user.role = "super_admin";
  api.get.mockResolvedValue({ items: [], more: true });
  const user = show(<CaseStudyLibrary />);
  await user.type(await screen.findByLabelText("Project"), "Pine House");
  await user.click(screen.getByRole("button", { name: "Search library" }));
  await user.click(await screen.findByRole("button", { name: "Next" }));
  await waitFor(() => expect(api.get).toHaveBeenLastCalledWith("/case-studies?page=2&q=Pine+House"));
});

it("only offers consent withdrawal on an accepted study", async () => {
  auth.user.role = "site_manager";
  const fields = { version: 4, scope: "Original", ready: true, consent: "yes" };
  api.get.mockResolvedValue({ ...fields, locked: true, id: "s", before: false, after: false, missing: [] });
  const user = show(<CaseStudyEditor projectId="p" />);
  await user.click(screen.getByText("Project case study"));
  await user.click(await screen.findByRole("button", { name: "Withdraw client consent" }));
  expect(screen.queryByRole("button", { name: "Save case study" })).toBeNull();
  await waitFor(() => expect(api.put).toHaveBeenCalledWith("/projects/p/case-study", { ...fields, consent: "no" }));
});

it("explains missing matching inputs without offering unfiltered projects", async () => {
  api.get.mockImplementation(async (url: string) => url.endsWith("/case-shares")
    ? { links: [], opens: [] }
    : { ...matches, tier: "", budgetKnown: false, locationKnown: false, items: [] });
  show(<LeadCaseStudies leadId="l" />);
  expect(await screen.findByText(/Choose the lead’s design tier/)).toBeVisible();
  expect(screen.getByText(/Record the lead’s budget/)).toBeVisible();
  expect(screen.getByText(/Record a builder/)).toBeVisible();
  expect(screen.queryByText("Preview client view")).toBeNull();
});
