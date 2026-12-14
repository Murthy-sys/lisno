import { fileURLToPath } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicUser } from "../src/services/auth.service.js";
import type { PurchaseRequestPreparationSnapshot } from "../src/contracts/procurement-milestone-payment-requests.js";
const mocks = vi.hoisted(() => ({ access: vi.fn(), revision: vi.fn(), source: vi.fn(), preparation: vi.fn(), session: {} }));
vi.mock("../src/services/procurement-lifecycle/transaction.js", () => ({ lcTransaction: (work: (session: unknown) => unknown) => work(mocks.session) }));
vi.mock("../src/services/procurement-milestone-payment-requests/access.js", () => ({ requirePaymentRequest: mocks.access }));
vi.mock("../src/models/ProcurementMilestonePaymentRequest.js", () => ({ ProcurementMilestonePaymentRequestRevisionModel: { findOne: mocks.revision } }));
vi.mock("../src/services/procurement-payments/source.js", () => ({ readPaymentSource: mocks.source }));
vi.mock("../src/services/procurement-milestone-payment-requests/preparation.js", () => ({ purchaseRequestPreparation: mocks.preparation }));
import { createProcurementMilestoneRequestPdfService, renderMilestonePurchaseOrderPdf, type MilestonePurchaseOrderPdfData } from "../src/services/procurement-milestone-request-pdf.service.js";
const snapshot = (): PurchaseRequestPreparationSnapshot => ({
 version:1,capturedAt:"2026-12-14T06:00:00Z",project:{id:"project-a",name:"Synthetic Orchard"},
 order:{id:"order-a",number:"PO-20261214-TEST",revisionId:"issued-a",issuedAt:"2026-12-14T05:00:00Z",status:"approved",category:"non_pmc"},
 buyer:{name:"Lisno",gstin:null,address:null,contact:null},
 vendor:{id:"vendor-a",name:"Synthetic Joinery",gstRegistered:false,gstin:null,address:"12 Synthetic Street, Test City",representative:"Synthetic Contact",phone:"0000000000",email:"vendor@example.test"},
 bank:{accountHolderName:"Synthetic Joinery",bankName:"Test Bank",accountNumber:"000000000000",ifscCode:"TEST0000000",branchName:"Test Branch"},
 delivery:{address:null,expectedDate:null,scope:[]},items:[],totals:{netPaise:31500000,gstPaise:5670000,grossPaise:37170000},
 schedule:[{id:"advance",name:"Advance",basisPoints:2000,grossPaise:7434000},{id:"final",name:"Final",basisPoints:8000,grossPaise:29736000}],terms:null,preparedBy:{id:"proc-a",name:"Synthetic Buyer"}
});
const document=(value=snapshot()):MilestonePurchaseOrderPdfData=>({snapshot:value,requestId:"request-a",requestRevisionId:"request-revision-a",purpose:"Advance",basisPoints:2000,amountPaise:7434000,requestedAt:"2026-12-14T06:00:00Z"});
async function extracted(bytes:Buffer){
 const pdf=await getDocument({data:new Uint8Array(bytes),standardFontDataUrl:fileURLToPath(new URL("../node_modules/pdfjs-dist/standard_fonts/",import.meta.url))}).promise;
 const pages:string[]=[];
 for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),content=await page.getTextContent();pages.push(content.items.map(item=>"str" in item?item.str:"").join(" "));}
 await pdf.destroy();return pages;
}
const actor={id:"admin-a",role:"super_admin",name:"Synthetic Admin"} as PublicUser;
let revision:Record<string,any>;
beforeEach(()=>{
 vi.clearAllMocks();mocks.access.mockResolvedValue({_id:"request-a",projectId:"project-a",orderId:"order-a",orderRevisionId:"issued-a",vendorId:"vendor-a",milestoneId:"advance",currentRevisionId:"request-revision-a"});
 revision={_id:"request-revision-a",amountKind:"scheduled_gross_v1",scheduledGrossPaise:7434000,amountPaise:0,preparationSnapshot:snapshot(),preparationDigest:"frozen-bank",sourceDigest:"frozen-source",createdAt:"2026-12-14T06:00:00Z"};
 mocks.revision.mockImplementation(()=>({session:()=>({lean:async()=>revision})}));
 mocks.source.mockResolvedValue({available:true,paymentPolicy:"request_approval",order:{approvedRevisionId:"issued-a",vendorId:"vendor-a"},digest:"current-source"});
 mocks.preparation.mockResolvedValue({snapshot:snapshot(),preparationDigest:"current-bank"});
});
describe("milestone purchase-order PDF",()=>{
 it("renders reference sections and exact selected amount, omitting unavailable and internal fields",async()=>{
  const pages=await extracted(await renderMilestonePurchaseOrderPdf(document()));expect(pages).toHaveLength(1);const text=pages.join(" ");
  for(const value of ["LISNO","PURCHASE ORDER","BUYER DETAILS","VENDOR / SUPPLIER DETAILS","VENDOR BANK DETAILS","PAYMENT PURPOSE","Synthetic Joinery","Test Bank","000000000000","TEST0000000","Advance","20%","Rs 74,340.00","Page 1 of 1"])expect(text).toContain(value);
  for(const value of ["GSTIN","Expected Delivery","Signature","Enter vendor","Rs 3,71,700.00","Final","request-revision-a","issued-a"])expect(text).not.toContain(value);
 });
 it("omits empty sections instead of placeholders",async()=>{
  const sparse=snapshot();sparse.vendor={...sparse.vendor,address:null,representative:null,phone:null,email:null};sparse.bank={accountHolderName:null,bankName:null,accountNumber:null,ifscCode:null,branchName:null};
  const text=(await extracted(await renderMilestonePurchaseOrderPdf(document(sparse)))).join(" ");expect(text).toContain("Synthetic Joinery");expect(text).not.toMatch(/VENDOR BANK DETAILS|GSTIN|Billing Address|Contact Person|Not recorded|undefined|null/u);
 });
 it("preserves long details and purpose amount across numbered pages",async()=>{
  const long=snapshot();long.vendor.address=`${"Synthetic long address with a detailed location. ".repeat(150)} ADDRESS-END`;long.vendor.name="Synthetic Long Vendor Name ".repeat(10);
  const pages=await extracted(await renderMilestonePurchaseOrderPdf(document(long)));expect(pages.length).toBeGreaterThan(1);expect(pages.join(" ")).toContain("ADDRESS-END");expect(pages.find(text=>text.includes("PAYMENT PURPOSE"))).toContain("Rs 74,340.00");pages.forEach((text,index)=>expect(text).toContain(`Page ${index+1} of ${pages.length}`));
 });
 it("keeps frozen bank data when a current assessment changes the financial source digest",async()=>{
  const result=await createProcurementMilestoneRequestPdfService().pdf(actor,"project-a","request-a",{requestRevisionId:"request-revision-a",preparationDigest:"frozen-bank",sourceDigest:"current-source"});
  expect(mocks.access).toHaveBeenCalledWith(actor,"project-a","request-a",mocks.session);
  expect(mocks.revision).toHaveBeenCalledWith({_id:"request-revision-a",requestId:"request-a",projectId:"project-a",orderId:"order-a",orderRevisionId:"issued-a",vendorId:"vendor-a",milestoneId:"advance"});
  expect(mocks.source).toHaveBeenCalledWith("project-a","order-a",mocks.session);expect(mocks.preparation).not.toHaveBeenCalled();expect(result.preparationDigest).toBe("frozen-bank");expect(result.sourceDigest).toBe("current-source");expect(result.filename).toBe("purchase-order-PO-20261214-TEST-request-revision-a.pdf");
 });
 it("propagates authority denial before any revision query",async()=>{
  mocks.access.mockRejectedValue(new Error("Not available"));await expect(createProcurementMilestoneRequestPdfService().pdf(actor,"foreign-project","request-a",{requestRevisionId:"request-revision-a"})).rejects.toThrow("Not available");expect(mocks.revision).not.toHaveBeenCalled();
 });
 it.each([{requestRevisionId:"old-revision"},{requestRevisionId:"request-revision-a",preparationDigest:"old-bank"},{requestRevisionId:"request-revision-a",sourceDigest:"old-source"}])("rejects stale guards %j",async expected=>{
  await expect(createProcurementMilestoneRequestPdfService().pdf(actor,"project-a","request-a",expected)).rejects.toMatchObject({status:409});
 });
 it("rejects another vendor's stored snapshot",async()=>{
  revision.preparationSnapshot.vendor.id="vendor-b";await expect(createProcurementMilestoneRequestPdfService().pdf(actor,"project-a","request-a",{requestRevisionId:"request-revision-a"})).rejects.toMatchObject({status:409});
 });
 it("reads legacy current source without a write fence and rejects a changed bank digest",async()=>{
  revision={_id:"request-revision-a",amountPaise:5000000,createdAt:"2026-12-14T06:00:00Z"};const finance={...actor,id:"finance-a",role:"finance_head"} as PublicUser;
  const result=await createProcurementMilestoneRequestPdfService().pdf(finance,"project-a","request-a",{requestRevisionId:"request-revision-a",sourceDigest:"current-source",preparationDigest:"current-bank"});
  expect(mocks.preparation).toHaveBeenCalledWith(expect.anything(),finance,mocks.session,expect.any(Date),false);expect(result.sourceDigest).toBe("current-source");expect((await extracted(result.bytes)).join(" ")).toContain("Rs 50,000.00");
  await expect(createProcurementMilestoneRequestPdfService().pdf(finance,"project-a","request-a",{requestRevisionId:"request-revision-a",preparationDigest:"older-bank"})).rejects.toMatchObject({status:409});
 });
 it("rejects a changed legacy issued revision",async()=>{
  revision={_id:"request-revision-a",amountPaise:5000000,createdAt:"2026-12-14T06:00:00Z"};mocks.source.mockResolvedValue({available:true,paymentPolicy:"request_approval",order:{approvedRevisionId:"issued-b",vendorId:"vendor-a"}});
  await expect(createProcurementMilestoneRequestPdfService().pdf(actor,"project-a","request-a",{requestRevisionId:"request-revision-a"})).rejects.toMatchObject({status:409});
 });
 it("optionally writes synthetic visual-QA documents",async()=>{
  if(!process.env.LISNO_PDF_QA_DIR)return;const directory=resolve(process.env.LISNO_PDF_QA_DIR);await mkdir(directory,{recursive:true});const normal=snapshot(),sparse=snapshot(),long=snapshot();
  sparse.vendor={...sparse.vendor,address:null,representative:null,phone:null,email:null};sparse.bank={accountHolderName:null,bankName:null,accountNumber:null,ifscCode:null,branchName:null};long.vendor.address=`${"Synthetic long address with a detailed location. ".repeat(150)} ADDRESS-END`;
  for(const[name,value]of[["normal",normal],["sparse",sparse],["long",long]]as const)await writeFile(resolve(directory,`${name}.pdf`),await renderMilestonePurchaseOrderPdf(document(value)));
 });
});
