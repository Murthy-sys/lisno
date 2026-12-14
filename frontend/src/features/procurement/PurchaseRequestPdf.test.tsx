import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { apiClient } from "../../api/client";
import { PurchaseRequestPdf } from "./PurchaseRequestPdf";
import { scheduledRequestFixture } from "./purchaseRequestTestFixtures";
const digest="b".repeat(64),sourceDigest="a".repeat(64);
beforeEach(()=>{Object.defineProperty(URL,"createObjectURL",{configurable:true,value:vi.fn(()=>"blob:synthetic-po")});Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:vi.fn()});});
it.each(["admin","finance"] as const)("%s opens guarded private PDF with download fallback and no payment mutation",async audience=>{
 const get=vi.spyOn(apiClient,"getBlob").mockResolvedValue({blob:new Blob(["%PDF-test"],{type:"application/pdf"}),filename:"PO-104.pdf"});const post=vi.spyOn(apiClient,"post");const viewed=vi.fn();
 const view=renderWithQuery(<PurchaseRequestPdf audience={audience} request={scheduledRequestFixture()} sourceDigest={sourceDigest} preparationDigest={digest} onViewed={viewed}/>);
 await userEvent.click(screen.getByRole("button",{name:"View purchase order"}));const dialog=within(await screen.findByRole("dialog",{name:"Purchase order PDF"}));
 expect(await dialog.findByRole("link",{name:"Download purchase order"})).toHaveAttribute("href","blob:synthetic-po");expect(dialog.getByLabelText("Purchase order PO-104")).toHaveAttribute("data","blob:synthetic-po");
 expect(get).toHaveBeenCalledWith(`/${audience}/projects/project-a/milestone-payment-requests/request-a/purchase-order.pdf?requestRevisionId=request-revision-a&sourceDigest=${sourceDigest}&preparationDigest=${digest}`,expect.objectContaining({showGlobalLoader:false,maxBytes:12000000}));
 expect(viewed).toHaveBeenCalledWith(digest);expect(post).not.toHaveBeenCalled();view.unmount();expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-po");
});
it("does not mark a failed PDF read reviewed and retries without exposing cached content",async()=>{
 const get=vi.spyOn(apiClient,"getBlob").mockRejectedValueOnce(new Error("PDF unavailable")).mockResolvedValueOnce({blob:new Blob(["%PDF"]),filename:undefined});const viewed=vi.fn();
 renderWithQuery(<PurchaseRequestPdf audience="admin" request={scheduledRequestFixture()} sourceDigest={sourceDigest} preparationDigest={digest} onViewed={viewed}/>);
 await userEvent.click(screen.getByRole("button",{name:"View purchase order"}));expect(await screen.findByText("PDF unavailable")).toBeVisible();expect(viewed).not.toHaveBeenCalled();expect(screen.queryByRole("link",{name:"Download purchase order"})).not.toBeInTheDocument();
 await userEvent.click(screen.getByRole("button",{name:"Retry purchase order"}));await screen.findByRole("link",{name:"Download purchase order"});expect(get).toHaveBeenCalledTimes(2);expect(viewed).toHaveBeenCalledOnce();
});
it("aborts a pending read on unmount without accepting its later result",async()=>{
 let finish:(value:{blob:Blob;filename:undefined})=>void=()=>{};const get=vi.spyOn(apiClient,"getBlob").mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));const viewed=vi.fn();
 const view=renderWithQuery(<PurchaseRequestPdf audience="finance" request={scheduledRequestFixture()} sourceDigest={sourceDigest} preparationDigest={digest} onViewed={viewed}/>);
 await userEvent.click(screen.getByRole("button",{name:"View purchase order"}));expect(within(screen.getByRole("dialog",{name:"Purchase order PDF"})).getByRole("status")).toHaveTextContent("Loading purchase order");view.unmount();expect(get.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);finish({blob:new Blob(["%PDF"]),filename:undefined});await waitFor(()=>expect(viewed).not.toHaveBeenCalled());expect(URL.createObjectURL).not.toHaveBeenCalled();
});
