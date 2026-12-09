import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import * as orders from "../procurement/purchaseOrderApi";
import { VendorApprovedOrder } from "./VendorApprovedOrder";

it("loads the approved order only when its disclosure is opened", async () => {
  const read = vi.spyOn(orders, "getVendorPurchaseOrder").mockRejectedValue(new Error("offline"));
  renderWithQuery(<VendorApprovedOrder orderId="order-one" />);
  expect(read).not.toHaveBeenCalled();
  expect(screen.queryByText("Loading approved purchase order…")).not.toBeInTheDocument();
  await userEvent.click(screen.getByText("Approved purchase order"));
  expect(await screen.findByText("The approved purchase order could not be loaded.")).toBeVisible();
  expect(read).toHaveBeenCalledWith("order-one");
});


it("hides the cached order number after an access-denied refresh", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const order: orders.VendorPurchaseOrder = { id: "order-one", orderNumber: "PO-PRIVATE", projectId: "project-one", vendor: { id: "vendor-one", name: "Vendor", code: "V1" }, revision: 1, approvedAt: "2026-12-01T00:00:00Z", terms: null, lines: [], totals: { netPaise: 100, gstPaise: 0, totalPaise: 100 } };
  const read = vi.spyOn(orders, "getVendorPurchaseOrder").mockResolvedValue(order);
  render(<QueryClientProvider client={client}><VendorApprovedOrder orderId="order-one" /></QueryClientProvider>);
  await userEvent.click(screen.getByText("Approved purchase order"));
  expect(await screen.findByText("Approved purchase order PO-PRIVATE")).toBeVisible();
  read.mockRejectedValue(new ApiError(403, "FORBIDDEN", "Access denied"));
  await act(async () => { await client.invalidateQueries({ queryKey: orders.purchaseOrderKeys.vendorOrder("order-one") }); });
  expect(await screen.findByText("Access denied")).toBeVisible();
  expect(screen.queryByText(/PO-PRIVATE/)).not.toBeInTheDocument();
  client.clear();
});
