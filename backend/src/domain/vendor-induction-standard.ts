import type { VendorInductionAnswer, VendorInductionAnswerType, VendorInductionQuestion } from "../contracts/vendor-induction.js";
import { ApiError } from "../middleware/errors.js";

export const INDUCTION_BANKING_FIELD_IDS = new Set(["account_holder", "bank_name", "account_number", "confirm_account_number", "ifsc", "branch", "account_type", "bank_proof"]);
export const GENERAL_VENDOR_TEMPLATE = "general_vendor_v1" as const;
const sections = ["Basic Vendor Information", "Business Documents", "Banking Information", "Material & Service Capabilities", "Commercial Information", "Quality & Delivery", "Vendor Declarations"];
const option = (label: string) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/gu, "_").replace(/_$/u, ""), label });
export function generalVendorQuestions(): VendorInductionQuestion[] {
  const result: VendorInductionQuestion[] = [];
  const add = (section: number, key: string, prompt: string, type: VendorInductionAnswerType = "short_text", required = false, choices: string[] = [], condition?: [string, string[]]) => {
    result.push({ id: key, key, section: sections[section - 1]!, prompt, type, required, enabled: true,
      helpText: null, options: choices.map(option), unit: null, min: type === "number" ? 0 : null, max: null,
      showIf: condition ? { questionId: condition[0], optionIds: condition[1] } : null });
  };
  add(1,"company_name","Vendor / Company Name","short_text",true);
  add(1,"business_type","Vendor Type","single_choice",true,["Individual","Proprietorship","Partnership","Private Limited","Public Limited","LLP","Other"]);
  for (const [key,label,type,required] of [
    ["contact_name","Contact Person Name","short_text",true],["mobile","Primary Mobile Number","phone",true],["alternate_mobile","Alternate Mobile Number","phone",false],
    ["email","Email Address","email",true],["alternate_email","Alternate Email Address","email",false],["address","Business Address","paragraph",true],
    ["city","City","short_text",true],["state","State","short_text",true],["pin","PIN Code","short_text",true],["country","Country","short_text",true],
    ["years_in_business","Years in Business","number",false],["website","Website","url",false]
  ] as const) add(1,key,label,type,required);
  add(1,"vendor_category","Vendor Category","multi_choice",true,["Material Supplier","Contractor","Labour Provider","Service Provider","Equipment Supplier","Other"]);
  add(1,"other_category","Other category description","short_text",true,[],["vendor_category",["other"]]);
  add(2,"pan_card","PAN Card","file",true);
  add(2,"registration_proof","Business Registration Proof","file",true,[],["business_type",["proprietorship","partnership","private_limited","public_limited","llp","other"]]);
  add(2,"gst_registered","GST Registered?","yes_no",true);
  add(2,"gst_number","GST Number","short_text",true,[],["gst_registered",["yes"]]);
  add(2,"gst_certificate","GST Certificate","file",true,[],["gst_registered",["yes"]]);
  add(2,"address_proof","Business Address Proof","file",true);
  add(2,"company_certificate","Company Registration Certificate","file",true,[],["business_type",["private_limited","public_limited","llp"]]);
  add(2,"msme_available","MSME / Udyam Registration Available?","yes_no");
  add(2,"msme_certificate","MSME Certificate","file",true,[],["msme_available",["yes"]]);
  add(2,"supporting_documents","Other Supporting Documents","files");
  add(4,"materials","Materials Supplied","multi_text",true,[],["vendor_category",["material_supplier","equipment_supplier"]]);
  add(4,"services","Services Offered","multi_text",true,[],["vendor_category",["contractor","labour_provider","service_provider"]]);
  add(4,"brands","Supported Brands","multi_text");
  add(4,"custom_materials","Customized Materials Available?","yes_no");
  add(4,"installation","Installation Services Available?","yes_no");
  add(4,"transportation","Transportation Available?","yes_no");
  add(4,"moq","Minimum Order Quantity","number");
  add(4,"lead_time","Average Delivery Lead Time","number"); add(4,"lead_time_unit","Delivery lead time unit");
  add(4,"locations","Serviceable Locations","multi_text",true);
  add(4,"supply_capacity","Daily / Weekly Supply Capacity","number"); add(4,"supply_capacity_unit","Supply capacity unit / period");
  add(4,"portfolio","Product Catalogue / Portfolio","file");
  add(5,"quotation_submitted","Price Quotation Submitted?","yes_no",true);
  add(5,"rate_card","Rate Card / Price List","file",true,[],["quotation_submitted",["yes"]]);
  add(5,"payment_terms","Standard Payment Terms","single_choice",true,["Advance","Immediate","7 Days","15 Days","30 Days","Custom"]);
  add(5,"credit_available","Credit Facility Available?","yes_no");
  add(5,"credit_period","Credit Period (Days)","number",true,[],["credit_available",["yes"]]);
  add(5,"transport_charges","Transportation Charges","single_choice",true,["Included","Additional","Depends on Location or Order"]);
  add(5,"negotiable","Price Negotiable?","yes_no");
  add(5,"price_validity","Price Validity","date"); add(5,"minimum_order_value","Minimum Order Value (₹)","number"); add(5,"commercial_terms","Additional Commercial Terms","paragraph");
  add(6,"quality_certified","Quality Certifications Available?","single_choice",false,["Yes","No","N/A"]);
  add(6,"quality_certificates","Quality Certificates","files",true,[],["quality_certified",["yes"]]);
  add(6,"samples","Product Samples Available?","yes_no"); add(6,"inspection","Quality Inspection Supported?","yes_no");
  add(6,"replacement","Replacement for Damaged Materials?","yes_no",true); add(6,"returns","Return Policy Available?","yes_no");
  add(6,"warranty","Warranty Provided?","single_choice",false,["Yes","No","N/A"]);
  add(6,"warranty_details","Warranty Details","paragraph",true,[],["warranty",["yes"]]);
  add(6,"on_time","On-time Delivery Commitment?","yes_no",true);
  add(6,"delivery_capacity","Delivery Capacity","number"); add(6,"delivery_capacity_unit","Delivery capacity unit"); add(6,"quality_remarks","Additional Quality / Delivery Remarks","paragraph");
  for (const [key,prompt] of [["information_accurate","I confirm that the submitted business information is accurate."],["vendor_terms","I agree to applicable Lisno vendor terms and conditions."],["quality_commitment","I agree to follow project-specific quality requirements."],["delivery_commitment","I agree to comply with agreed delivery commitments."],["documents_commitment","I agree to provide supporting documents when requested."]]) add(7,key!,prompt!,"declaration",true);
  add(7,"legal_issues","Any legal or compliance issues to disclose?","yes_no",true);
  add(7,"declaration_remarks","Additional Declarations / Remarks","paragraph",true,[],["legal_issues",["yes"]]);
  return result;
}

export const INDUCTION_VERIFICATION_KEYS = ["business_identity","pan","gst","registration","address","banking","capabilities","commercial","quality_certificates","reference_check","physical_office"] as const;
export function validateGeneralVendorAnswers(answers: readonly VendorInductionAnswer[]): void {
  const values = new Map(answers.map(a => [a.questionId,a.value]));
  const fail = (field: string, message: string): never => { throw new ApiError(400,"VENDOR_INDUCTION_INVALID",message,{[field]:message}); };
  for (const [number,unit] of [["lead_time","lead_time_unit"],["supply_capacity","supply_capacity_unit"],["delivery_capacity","delivery_capacity_unit"]]) {
    if (values.has(number!) !== values.has(unit!)) fail(unit!,"Provide both the value and its unit.");
  }
}
export function validateInductionVerification(verification: Readonly<Record<string,string>> | undefined, answers: readonly VendorInductionAnswer[], decision: string, reason: string | null): Record<string,string> {
  const fail = (message: string): never => { throw new ApiError(400,"VENDOR_INDUCTION_VERIFICATION_REQUIRED",message); };
  if (!verification || Object.keys(verification).some(key => !INDUCTION_VERIFICATION_KEYS.includes(key as typeof INDUCTION_VERIFICATION_KEYS[number]))) fail("Complete the internal verification checklist.");
  const values = new Map(answers.map(a => [a.questionId,a.value]));
  const notApplicable = new Set<string>();
  if (values.get("gst_registered") !== true) notApplicable.add("gst");
  if (values.get("business_type") === "individual") notApplicable.add("registration");
  if (values.get("quality_certified") !== "yes") notApplicable.add("quality_certificates");
  for (const key of INDUCTION_VERIFICATION_KEYS) {
    const value = verification![key];
    if (["reference_check","physical_office"].includes(key)) { if (value && !["yes","no","not_applicable"].includes(value)) fail("Choose a valid internal verification answer."); continue; }
    if (!value || !["verified","rejected","requires_clarification",...(notApplicable.has(key) ? ["not_applicable"] : [])].includes(value)) fail(`Complete ${key.replaceAll("_"," ")} verification.`);
    if (decision === "approved" && !["verified","not_applicable"].includes(value)) fail("Resolve all verification checks before approving induction.");
    if (["rejected","requires_clarification"].includes(value) && !reason?.trim()) fail("Remarks are required for rejection or clarification.");
  }
  return { ...verification };
}

export function inductionVerificationQuestions(answers: readonly VendorInductionAnswer[]) {
  const values = new Map(answers.map(a => [a.questionId,a.value]));
  const labels: Record<typeof INDUCTION_VERIFICATION_KEYS[number],string> = {
    business_identity:"Business Identity Verified?",pan:"PAN Details Verified?",gst:"GST Details Verified?",registration:"Business Registration Verified?",address:"Address Proof Verified?",banking:"Banking Details Verified?",capabilities:"Vendor Capabilities Reviewed?",commercial:"Commercial Details Reviewed?",quality_certificates:"Quality Certificates Reviewed?",reference_check:"Reference Check Completed?",physical_office:"Physical Office / Warehouse Verified?"
  };
  return INDUCTION_VERIFICATION_KEYS.map(key => {
    const optional = key === "reference_check" || key === "physical_office";
    const na = key === "gst" && values.get("gst_registered") !== true || key === "registration" && values.get("business_type") === "individual" || key === "quality_certificates" && values.get("quality_certified") !== "yes";
    return {key,label:labels[key],required:!optional,options:optional ? ["yes","no","not_applicable"] : ["verified","rejected","requires_clarification",...(na ? ["not_applicable"] : [])]};
  });
}
