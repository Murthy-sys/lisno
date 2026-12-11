import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { ProjectFinancePanel } from "./ProjectFinancePanel";
import { baseBucket } from "../../test/fixtures/enterpriseFinanceData";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { role: "super_admin" }, authorization: { permissions: [] } }) }));
vi.mock("./projectFinanceApi", async original => ({ ...await original<typeof import("./projectFinanceApi")>(), getProjectFinanceBucket: vi.fn(), getProjectFinanceEntries: vi.fn() }));
import { getProjectFinanceBucket, getProjectFinanceEntries } from "./projectFinanceApi";
function Draft({ name }: { name: string }) { const [value, setValue] = useState(""); return <input aria-label={name} value={value} onChange={e => setValue(e.target.value)} />; }
describe("budget supporting section state", () => {
  it("preserves document, workflow and payment drafts when navigating sections", async () => {
    const bucket = baseBucket;
    vi.mocked(getProjectFinanceBucket).mockResolvedValue(bucket);
    vi.mocked(getProjectFinanceEntries).mockResolvedValue({ items: [], pagination: { total: 0, offset: 0, limit: 100, hasMore: false } });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ProjectFinancePanel projectId={bucket.projectId} presentation="project-budget" budgetContent={{ documents: <Draft name="PDF draft" />, workflow: <Draft name="Workflow draft" />, overview: <Draft name="Receipt reason" /> }} /></QueryClientProvider>);
    const user = userEvent.setup();
    await user.type(await screen.findByRole("textbox", { name: "Receipt reason" }), "Keep reason");
    await user.click(screen.getByRole("button", { name: "Documents" }));
    await user.type(screen.getByRole("textbox", { name: "PDF draft" }), "Selected document");
    await user.click(screen.getByRole("button", { name: "Workflow" }));
    await user.type(screen.getByRole("textbox", { name: "Workflow draft" }), "Keep assignment");
    await user.click(screen.getByRole("button", { name: "Overview" }));
    expect(screen.getByRole("textbox", { name: "Receipt reason" })).toHaveValue("Keep reason");
    await user.click(screen.getByRole("button", { name: "Documents" }));
    expect(screen.getByRole("textbox", { name: "PDF draft" })).toHaveValue("Selected document");
    await user.click(screen.getByRole("button", { name: "Workflow" }));
    expect(screen.getByRole("textbox", { name: "Workflow draft" })).toHaveValue("Keep assignment");
  });
});
