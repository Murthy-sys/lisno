import type { VendorInductionAnswer } from "../src/contracts/vendor-induction.js";
import { generalVendorQuestions } from "../src/domain/vendor-induction-standard.js";
import { questionVisible } from "../src/domain/vendor-induction.js";
export function validStandardAnswers(): VendorInductionAnswer[] {
  const result: VendorInductionAnswer[] = [];
  for (const q of generalVendorQuestions()) {
    if (!questionVisible(q,new Map(result.map(a => [a.questionId,a.value]))) || !q.required) continue;
    let value: VendorInductionAnswer["value"] = "Synthetic value";
    if (q.type === "yes_no") value = false;
    if (q.type === "declaration") value = true;
    if (q.type === "single_choice") value = q.options[0]!.id;
    if (q.type === "multi_choice") value = [q.options[0]!.id];
    if (q.type === "multi_text") value = ["Synthetic material"];
    if (q.type === "file") value = "induction-file-00000000-0000-4000-8000-000000000001";
    if (q.type === "files") value = ["induction-file-00000000-0000-4000-8000-000000000001"];
    if (q.type === "email") value = "vendor@example.invalid";
    if (q.type === "phone") value = "9000000000";
    if (q.type === "secure_text") value = "000012345678";
    if (q.key === "ifsc") value = "DEMO0123456";
    result.push({questionId:q.id,value});
  }
  return result;
}
