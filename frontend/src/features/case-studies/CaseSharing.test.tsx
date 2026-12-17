import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CaseSharing } from "./CaseSharing";
import { SharedPresentation } from "./SharedPresentation";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "sales" } }) }));
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../api/client", () => ({ apiClient: api }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("requires a checked reviewed preview and sends its proof before providing a link", async () => {
  const user = userEvent.setup();
  const proof = { proof: "test", previewedAt: 123, studies: [{ id: "s", version: 1 }] };
  api.get.mockResolvedValue({ links: [], opens: [] });
  api.post
    .mockResolvedValueOnce({ ...proof, items: [] })
    .mockResolvedValueOnce({ id: "link", token: "abc", expiresAt: "2026-12-25" });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CaseSharing leadId="a" items={[{ id: "s", propertyType: "3BHK", area: 1250, tier: "Premium" }]} />
    </QueryClientProvider>,
  );
  const preview = screen.getByRole("button", { name: "Preview client view" });
  expect(preview).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: /3BHK/ }));
  await user.click(preview);
  const create = await screen.findByRole("button", { name: "Create link" });
  expect(create).toBeDisabled();
  await user.click(screen.getByRole("checkbox", { name: /I checked/ }));
  await user.click(create);
  expect(((await screen.findByLabelText("Client link")) as HTMLInputElement).value).toMatch(
    /shared-studies#token=abc$/,
  );
  expect(api.post).toHaveBeenLastCalledWith("/leads/a/case-shares", { ...proof, reviewed: true });
});
it("makes no automatic public requests and keeps the same request ID on retry", async () => {
  const user = userEvent.setup();
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(Response.json({ data: { items: [] } }));
  vi.stubGlobal("fetch", fetcher);
  render(<SharedPresentation token="private" />);
  const button = screen.getByRole("button", { name: "View projects" });
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(button);
  await screen.findByRole("alert");
  await user.click(button);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[0]![1].body).toBe(fetcher.mock.calls[1]![1].body);
  expect(fetcher.mock.calls[0]![0]).not.toContain("private");
  expect(fetcher.mock.calls[0]![1].credentials).toBe("omit");
});
