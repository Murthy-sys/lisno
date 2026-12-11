import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProcurementDashboard, ProcurementDashboardProject } from "../../../../shared/procurement/dashboard";
import { buildProcurementDashboardCsv, downloadProcurementDashboardCsv } from "./procurementDashboardExport";
const filters = { search: "", stage: "all", sort: "name_asc" };
const projects: ProcurementDashboardProject[] = [
  { id: "one", name: "Room, one", projectNumber: "LIS1", status: "Procurement ready", stageKey: "procurement_ready", latestActivityAt: "2026-12-10T08:00:00.000Z", canOpen: true },
  { id: "two", name: 'Room "two"\nSecond floor', projectNumber: null, status: "Design approval", stageKey: "design_approval", latestActivityAt: null, canOpen: false },
  { id: "three", name: "Room three", projectNumber: "LIS3", status: "Design approval", stageKey: "design_approval", latestActivityAt: null, canOpen: true }
];
const data: ProcurementDashboard = {
  serverNow: "2026-12-11T08:00:00.000Z", timezone: "Asia/Kolkata", projects,
  summary: { totalProjects: 3, procurementReady: 1, purchaseOrders: 0, preProcurement: 2, completed: 0 },
  stageDistribution: [
    { stageKey: "procurement_ready", label: "Procurement ready", projectIds: ["one"] },
    { stageKey: "design_approval", label: "Design approval", projectIds: ["two", "three"] }
  ],
  weeks: [
    { startsOn: "2026-11-14", endsOn: "2026-11-20", projectIds: ["one"] },
    { startsOn: "2026-11-21", endsOn: "2026-11-27", projectIds: [] },
    { startsOn: "2026-11-28", endsOn: "2026-12-04", projectIds: ["one", "two"] },
    { startsOn: "2026-12-05", endsOn: "2026-12-11", projectIds: ["two"] }
  ],
  pipeline: [{ stage: "design_approval", projectIds: ["two", "three"] }], needsReviewProjectIds: []
};
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("procurement dashboard CSV", () => {
  it("exports current snapshot and filtered rows without summing overlapping weeks", () => {
    const csv = buildProcurementDashboardCsv(data, [projects[1]], { search: "two", stage: "design_approval", sort: "name_desc" });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    for (const text of ['"Snapshot timestamp","2026-12-11T08:00:00.000Z"', '"Timezone","Asia/Kolkata"', '"Total projects","3"', '"Procurement ready","1"', '"Design approval","2"', '"2026-11-28","2026-12-04","2"', '"2026-11-21","2026-11-27","0"', '"Filtered projects","1"', '"Search","two"', '"Stage filter","design_approval"', '"Sort","name_desc"']) expect(csv).toContain(text);
    expect(csv).toContain('"Room ""two""\nSecond floor","","Design approval",""');
    expect(csv).not.toContain('"Room, one"');
    expect(csv).toContain("a project can appear in multiple weeks");
  });
  it("quotes punctuation and preserves measured zeroes", () => {
    const csv = buildProcurementDashboardCsv(data, projects, filters);
    expect(csv).toContain('"Room, one","LIS1","Procurement ready","2026-12-10T08:00:00.000Z"');
    expect(csv).toContain('"Room ""two""\nSecond floor"');
    expect(csv).toContain('"Completed projects","0"');
  });
  it.each(["=1+2", "+SUM(A1)", "-1+2", "@SUM(A1)", " \t=HYPERLINK(\"x\")", "\r\n+1", "\u0000\u0085-1"])("neutralizes spreadsheet formula %s", value => {
    const unsafe = { ...data, projects: [{ ...projects[0], name: value, projectNumber: value, status: value }] };
    const csv = buildProcurementDashboardCsv(unsafe, unsafe.projects, { search: value, stage: value, sort: value });
    const escaped = value.replaceAll('"', '""');
    expect(csv).toContain(`"Search","'${escaped}"`);
    expect(csv).toContain(`"'${escaped}","'${escaped}","'${escaped}"`);
  });
  it("reports empty filters without suppressing portfolio totals", () => {
    const csv = buildProcurementDashboardCsv(data, [], filters);
    expect(csv).toContain('"Total projects","3"');
    expect(csv).toContain('"Filtered projects","0"');
    expect(csv.endsWith('"Project","Project ID","Current stage","Last procurement activity"\r\n')).toBe(true);
  });
  it("downloads the CSV and releases temporary resources", () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn((_blob: Blob) => "blob:test-export");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("procurement-dashboard-2026-12-11.csv");
      expect(this.href).toBe("blob:test-export");
    });
    downloadProcurementDashboardCsv(data, projects, filters);
    expect(click).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(document.querySelector("a[download]")).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-export");
  });
});
