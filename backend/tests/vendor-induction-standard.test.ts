import { describe, expect, it } from "vitest";
import type { VendorInductionAnswer } from "../src/contracts/vendor-induction.js";
import { generalVendorQuestions, validateGeneralVendorAnswers, validateInductionVerification, inductionVerificationQuestions } from "../src/domain/vendor-induction-standard.js";
import { questionVisible, validateVendorInductionAnswers, validateVendorInductionQuestions } from "../src/domain/vendor-induction.js";

import { validStandardAnswers } from "./vendor-induction-standard.fixture.js";

describe("standard vendor induction checklist",()=> {
 it("publishes six vendor sections without duplicate banking, validates complete answers and excludes internal verification",()=>{
  const questions=validateVendorInductionQuestions(generalVendorQuestions(),true);
  expect(new Set(questions.map(q=>q.section)).size).toBe(6);
  expect(questions.length).toBeGreaterThan(60);
  const answers=validateVendorInductionAnswers(questions,validStandardAnswers());
  expect(()=>validateGeneralVendorAnswers(answers)).not.toThrow();
  expect(()=>validateVendorInductionAnswers(questions,[...answers,{questionId:"business_identity",value:"verified"}])).toThrow();
 });
 it.each([
  ["gst_registered",true,"gst_number"],["msme_available",true,"msme_certificate"],["credit_available",true,"credit_period"],
  ["quotation_submitted",true,"rate_card"],["quality_certified","yes","quality_certificates"],["warranty","yes","warranty_details"],["legal_issues",true,"declaration_remarks"],
  ["business_type","private_limited","registration_proof"],["vendor_category",["contractor"],"services"]
 ])("requires applicable fields when %s changes",(key,value,dependent)=>{
   const answers=validStandardAnswers().filter(a=>a.questionId!==key && a.questionId!=="materials");
   answers.push({questionId:key as string,value:value as VendorInductionAnswer["value"]});
   expect(()=>validateVendorInductionAnswers(generalVendorQuestions(),answers)).toThrow();
   expect(questionVisible(generalVendorQuestions().find(q=>q.id===dependent)!,new Map(answers.map(a=>[a.questionId,a.value])))).toBe(true);
 });
 it("requires declarations and validates amount-unit pairs",()=>{
  const answers=validStandardAnswers();
  expect(()=>validateVendorInductionAnswers(generalVendorQuestions(),answers.map(a=>a.questionId==="vendor_terms"?{...a,value:false}:a))).toThrow();
  expect(answers.some(answer => ["account_number", "ifsc", "bank_proof"].includes(answer.questionId))).toBe(false);
  expect(()=>validateGeneralVendorAnswers([...answers,{questionId:"lead_time",value:3}])).toThrow();
 });
 it("requires structured verification, applicable checks and remarks",()=>{
  const answers=validStandardAnswers();
  const verification=Object.fromEntries(inductionVerificationQuestions(answers).filter(q=>q.required).map(q=>[q.key,q.options.includes("not_applicable")?"not_applicable":"verified"]));
  expect(()=>validateInductionVerification(verification,answers,"approved",null)).not.toThrow();
  expect(()=>validateInductionVerification(undefined,answers,"approved",null)).toThrow();
  expect(()=>validateInductionVerification({...verification,banking:"requires_clarification"},answers,"approved","Check account")).toThrow();
  expect(()=>validateInductionVerification({...verification,pan:"rejected"},answers,"rejected",null)).toThrow();
  expect(()=>validateInductionVerification({...verification,pan:"rejected"},answers,"rejected","Wrong PAN proof")).not.toThrow();
  expect(()=>validateInductionVerification({...verification,business_identity:"not_applicable"},answers,"approved",null)).toThrow();
 });
 it.each([["email","invalid"],["mobile","no phone"],["price_validity","2026-02-31"],["website","javascript:alert(1)"]])("validates typed field %s",(key,value)=>{
  expect(()=>validateVendorInductionAnswers(generalVendorQuestions(),[...validStandardAnswers().filter(a=>a.questionId!==key),{questionId:key,value}])).toThrow();
 });
});
