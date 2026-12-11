const text = { type: "string" };
const amount = { type: "integer", minimum: 0 };
const nullableAmount = { type: ["integer", "null"], minimum: 0 };
const boolean = { type: "boolean" };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const array = (name: string) => ({ type: "array", items: ref(name) });
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
export const VENDOR_PAYMENT_REQUEST_SCHEMAS = {
 VendorPaymentBlocker: object({code:text,message:text}),
 VendorNextPayment: object({milestoneId:text,milestoneName:text,issuedBudgetPaise:amount,authorizedNetPaise:nullableAmount,availableToRequestPaise:nullableAmount,dueDate:{type:["string","null"]},canRequest:boolean,blockers:array("VendorPaymentBlocker")}),
 VendorPaymentScope: object({orderLineId:text,sourceLineItemKey:text,mainLineId:{type:["string","null"]},mainLineName:text,route:{type:"string",enum:["client_to_vendor","lisno_finance"]},approvedTotalPaise:amount,paidPaise:nullableAmount,balancePaise:nullableAmount,pendingReceiptPaise:nullableAmount,requestedOutstandingPaise:nullableAmount,attributionAvailable:boolean,nextPayments:array("VendorNextPayment")}),
 VendorIssuedPaymentLine: object({orderLineId:text,sourceLineItemKey:text,mainLineId:{type:["string","null"]},mainLineName:{type:["string","null"]},itemName:text,roomName:text,approvedTotalPaise:amount}),
 VendorPaymentOrder: object({projectStatus:{type:["string","null"]},awardAvailable:boolean,issuedLines:array("VendorIssuedPaymentLine"),projectId:text,projectName:text,orderId:text,orderNumber:text,orderRevisionId:text,vendorId:text,sourceDigest:text,approvedTotalPaise:nullableAmount,paidPaise:nullableAmount,balancePaise:nullableAmount,pendingReceiptPaise:amount,unallocatedPaidPaise:amount,authorizedNetPaise:nullableAmount,withholdingPaise:nullableAmount,authorizedRemainingPaise:nullableAmount,sourceAvailable:boolean,blockers:array("VendorPaymentBlocker"),scopes:array("VendorPaymentScope")}),
 VendorPaymentRequest: object({id:text,version:amount,projectId:text,projectName:text,orderId:text,orderNumber:text,orderRevisionId:text,vendorId:text,vendorName:text,orderLineId:text,mainLineName:text,milestoneId:text,milestoneName:text,sourceDigest:text,recipient:{type:"string",enum:["client","finance"]},amountPaise:amount,paidPaise:amount,pendingReceiptPaise:amount,remainingPaise:amount,approvalStatus:{type:"string",enum:["pending","approved","rejected"]},status:{type:"string",enum:["pending","approved","rejected","partially_paid","paid"]},dueDate:text,createdAt:text,canDecide:boolean,canApprove:boolean,canReject:boolean,canRecord:boolean,availableToRecordPaise:amount,blockers:array("VendorPaymentBlocker")}),
 VendorPaymentWorkspace: object({summary:object({knownPaidPaise:nullableAmount,paidKnownOrderCount:amount,paidUnknownOrderCount:amount,balanceAfterKnownPaymentsPaise:{type:["integer","null"],minimum:Number.MIN_SAFE_INTEGER,maximum:Number.MAX_SAFE_INTEGER},incompleteOrderCount:amount,approvedTotalPaise:nullableAmount,paidPaise:nullableAmount,balancePaise:nullableAmount}),orders:array("VendorPaymentOrder"),requests:array("VendorPaymentRequest")}),
 VendorPaymentRequestsPage: object({items:array("VendorPaymentRequest")}),
 CreateVendorPaymentRequest: object({orderId:text,orderRevisionId:text,orderLineId:text,milestoneId:text,sourceDigest:text,amountPaise:{type:"integer",minimum:1},dueDate:{type:"string",format:"date"},idempotencyKey:text}),
 DecideVendorPaymentRequest: object({expectedVersion:{type:"integer",minimum:1},decision:{type:"string",enum:["approve","reject"]},reason:text,idempotencyKey:text},["expectedVersion","decision","idempotencyKey"])
};
export const VENDOR_PAYMENT_REQUEST_BODIES = {
 "POST /vendor/projects/:projectId/payment-requests": {required:true,content:{"application/json":{schema:ref("CreateVendorPaymentRequest")}}},
 "POST /finance/projects/:projectId/vendor-payment-requests/:requestId/decision": {required:true,content:{"application/json":{schema:ref("DecideVendorPaymentRequest")}}}
};
export const VENDOR_PAYMENT_REQUEST_RESPONSES = {
 "GET /vendor/payment-requests":"VendorPaymentWorkspace",
 "POST /vendor/projects/:projectId/payment-requests":"VendorPaymentRequest",
 "GET /finance/projects/:projectId/vendor-payment-requests":"VendorPaymentRequestsPage",
 "GET /procurement/projects/:projectId/vendor-payment-requests":"VendorPaymentRequestsPage",
 "POST /finance/projects/:projectId/vendor-payment-requests/:requestId/decision":"VendorPaymentRequest"
};
