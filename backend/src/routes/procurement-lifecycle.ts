import { listScheduledInspectionTasks } from "../services/procurement-inspection-tasks.service.js";
import { requireAssignedInspectionScope } from "../services/assigned-inspection-access.service.js";
import { lcTransaction } from "../services/procurement-lifecycle/transaction.js";
import type { createProcurementInspectionFollowupService } from "../services/procurement-inspection-followup.service.js";
import { Router, type Request, type RequestHandler } from "express";
import { pipeline } from "node:stream/promises";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { ApiError } from "../middleware/errors.js";
import { uploadWorkflowEvidence } from "../middleware/workflow-evidence-upload.js";
import type { AuthService } from "../services/auth.service.js";
import type { createProcurementLifecycleService } from "../services/procurement-lifecycle.service.js";
import type { createProcurementPaymentsService } from "../services/procurement-payments.service.js";
import type { createProcurementProgressService } from "../services/procurement-progress.service.js";
import type { createMaterialVerificationService } from "../services/procurement-material-verification.service.js";
import type { createProcurementInspectionsService } from "../services/procurement-inspections.service.js";
import type { createProcurementHandoverService } from "../services/procurement-handover.service.js";
import type { createProcurementFindingsService } from "../services/procurement-findings.service.js";
import type { createProcurementReadinessService } from "../services/procurement-readiness.service.js";
import type { createLifecycleEvidenceService } from "../services/procurement-lifecycle/evidence.js";
import type { PublicUser } from "../services/auth.service.js";
interface Notifications {
  list(actor:PublicUser,query:unknown):Promise<unknown>;
  read(actor:PublicUser,id:string):Promise<unknown>;
  health(actor:PublicUser):Promise<unknown>;
}
interface Services {
  lifecycle: ReturnType<typeof createProcurementLifecycleService>;
  payments: ReturnType<typeof createProcurementPaymentsService>;
  progress: ReturnType<typeof createProcurementProgressService>;
  inspections: ReturnType<typeof createProcurementInspectionsService>;
  inspectionFollowup?: ReturnType<typeof createProcurementInspectionFollowupService>;
  materialVerification: ReturnType<typeof createMaterialVerificationService>;
  handover: ReturnType<typeof createProcurementHandoverService>;
  findings: ReturnType<typeof createProcurementFindingsService>;
  readiness: ReturnType<typeof createProcurementReadinessService>;
  evidence: ReturnType<typeof createLifecycleEvidenceService>;
  notifications: Notifications;
}
function role(role:string):RequestHandler { return (req,_res,next)=>req.authenticatedUser?.role===role?next():next(new ApiError(403,"FORBIDDEN","This operation is not available to your role.")); }
function action(req:Request,allowed:readonly string[]) {
  if(!req.body || !allowed.includes(req.body.action)) throw new ApiError(400,"VALIDATION_ERROR","Choose an action supported by this endpoint.");
  return req.body;
}
export function createProcurementLifecycleRouter(auth:AuthService,services:Services,maxUploadBytes:number) {
  const router=Router(); const protect=authenticate(auth);
  const json=(work:(req:Request)=>Promise<unknown>):RequestHandler=>async(req,res,next)=>{try{res.set("Cache-Control","private, no-store").json({data:await work(req)});}catch(error){next(error);}};
  const inspector: RequestHandler = (req, _res, next) => ["site_manager", "designer"].includes(req.authenticatedUser?.role ?? "") ? next() : next(new ApiError(403, "FORBIDDEN", "Assigned inspector access is required."));
  const scopedInspector: RequestHandler = async (req, _res, next) => {
    try {
      const value = req.method === "GET" ? req.query.scopeId : req.body?.scopeId;
      if (typeof value !== "string") throw new ApiError(400, "VALIDATION_ERROR", "Choose a Main Line inspection.");
      await lcTransaction(session => requireAssignedInspectionScope(req.authenticatedUser!, String(req.params.projectId), value, session));
      next();
    } catch (error) { next(error); }
  };
  router.get("/inspector/inspection-tasks", protect, requireOperation("GET /inspector/inspection-tasks"), inspector, json(req => listScheduledInspectionTasks(req.authenticatedUser!)));
  router.get("/inspector/projects/:projectId/procurement-lifecycle", protect, requireOperation("GET /inspector/projects/:projectId/procurement-lifecycle"), inspector, json(req => services.lifecycle.assignedInspectionSummary(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/inspector/projects/:projectId/procurement-lifecycle/inspections", protect, requireOperation("GET /inspector/projects/:projectId/procurement-lifecycle/inspections"), inspector, scopedInspector, json(req => services.inspections.list(req.authenticatedUser!, String(req.params.projectId), req.query, true)));
  router.post("/inspector/projects/:projectId/procurement-lifecycle/inspections", protect, requireOperation("POST /inspector/projects/:projectId/procurement-lifecycle/inspections"), inspector, scopedInspector, json(req => services.inspections.record(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/inspector/projects/:projectId/procurement-lifecycle/evidence", protect, requireOperation("POST /inspector/projects/:projectId/procurement-lifecycle/evidence"), inspector,
    uploadWorkflowEvidence(maxUploadBytes, { allowedFields: ["entityId", "purpose", "scopeId", "scheduleId", "taskId"] }), scopedInspector,
    async(req,res,next)=>{const release=req.workflowEvidence?.hold();try{
      if(req.body?.purpose!=="inspection" || !req.body?.scheduleId || !req.body?.taskId) throw new ApiError(400,"VALIDATION_ERROR","Provide the current inspection task and schedule.");
      res.set("Cache-Control","private, no-store").status(201).json({data:await services.evidence.upload(req.authenticatedUser!,String(req.params.projectId),req.body,req.validatedWorkflowMedia??[],req.validatedUpload,req.workflowEvidence?.signal)});
    }catch(error){next(error);}finally{release?.();}});
  router.get("/inspector/projects/:projectId/procurement-lifecycle/evidence/:evidenceId", protect, requireOperation("GET /inspector/projects/:projectId/procurement-lifecycle/evidence/:evidenceId"), inspector,
    async(req,res,next)=>{try{const file=await services.evidence.read(req.authenticatedUser!,String(req.params.projectId),String(req.params.evidenceId));res.set({"Cache-Control":"private, no-store","Content-Type":file.mimeType,"X-Content-Type-Options":"nosniff","Content-Disposition":`attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`});await pipeline(file.stream,res);}catch(error){next(error);}});
  router.post("/procurement/projects/:projectId/lifecycle/inspection-schedule/remind", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspection-schedule/remind"), role("procurement"), json(req => { if (!services.inspectionFollowup) throw new ApiError(503, "INSPECTION_FOLLOWUP_UNAVAILABLE", "Inspection follow-up is unavailable."); return services.inspectionFollowup.command(req.authenticatedUser!, String(req.params.projectId), "remind", req.body); }));
  router.post("/procurement/projects/:projectId/lifecycle/inspection-schedule/escalate", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspection-schedule/escalate"), role("procurement"), json(req => { if (!services.inspectionFollowup) throw new ApiError(503, "INSPECTION_FOLLOWUP_UNAVAILABLE", "Inspection follow-up is unavailable."); return services.inspectionFollowup.command(req.authenticatedUser!, String(req.params.projectId), "escalate", req.body); }));
  router.post("/procurement/projects/:projectId/lifecycle/inspection-schedule/reassign", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspection-schedule/reassign"), role("procurement"), json(req => { if (!services.inspectionFollowup) throw new ApiError(503, "INSPECTION_FOLLOWUP_UNAVAILABLE", "Inspection follow-up is unavailable."); return services.inspectionFollowup.command(req.authenticatedUser!, String(req.params.projectId), "reassign", req.body); }));
  router.get("/pm/projects/:projectId/procurement-lifecycle", protect, requireOperation("GET /pm/projects/:projectId/procurement-lifecycle"), role("site_manager"), json(req=>services.lifecycle.inspectionSummary(req.authenticatedUser!, String(req.params.projectId))));
  router.get("/pm/projects/:projectId/procurement-lifecycle/inspections", protect, requireOperation("GET /pm/projects/:projectId/procurement-lifecycle/inspections"), role("site_manager"), json(req=>services.inspections.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.post("/pm/projects/:projectId/procurement-lifecycle/inspections", protect, requireOperation("POST /pm/projects/:projectId/procurement-lifecycle/inspections"), role("site_manager"), json(req=>services.inspections.record(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/pm/projects/:projectId/procurement-lifecycle/evidence", protect, requireOperation("POST /pm/projects/:projectId/procurement-lifecycle/evidence"), role("site_manager"), uploadWorkflowEvidence(maxUploadBytes, { allowedFields: ["entityId", "purpose", "scopeId", "scheduleId", "taskId"] }), async(req,res,next)=>{const release=req.workflowEvidence?.hold();try{res.set("Cache-Control","private, no-store").status(201).json({data:await services.evidence.upload(req.authenticatedUser!, String(req.params.projectId),req.body,req.validatedWorkflowMedia??[],req.validatedUpload,req.workflowEvidence?.signal)});}catch(error){next(error);}finally{release?.();}});
  router.get("/pm/projects/:projectId/procurement-lifecycle/evidence/:evidenceId", protect, requireOperation("GET /pm/projects/:projectId/procurement-lifecycle/evidence/:evidenceId"), role("site_manager"), async(req,res,next)=>{try{const file=await services.evidence.read(req.authenticatedUser!, String(req.params.projectId),String(req.params.evidenceId));res.set({"Cache-Control":"private, no-store","Content-Type":file.mimeType,"X-Content-Type-Options":"nosniff","Content-Disposition":`attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`});await pipeline(file.stream,res);}catch(error){next(error);}});
  router.get("/procurement/projects/:projectId/lifecycle", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle"), role("procurement"), json(req=>services.lifecycle.get(req.authenticatedUser!, String(req.params.projectId))));
  router.get("/procurement/projects/:projectId/lifecycle/reviews", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/reviews"), role("procurement"), json(req=>services.progress.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/procurement/projects/:projectId/lifecycle/reviews/:roundId", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/reviews/:roundId"), role("procurement"), json(req=>services.progress.get(req.authenticatedUser!, String(req.params.projectId), String(req.params.roundId), req.query)));
  router.get("/procurement/projects/:projectId/lifecycle/inspections", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/inspections"), role("procurement"), json(req=>services.inspections.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/procurement/projects/:projectId/lifecycle/handover", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/handover"), role("procurement"), json(req=>services.handover.get(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/procurement/projects/:projectId/lifecycle/readiness", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/readiness"), role("procurement"), json(req=>services.readiness.get(req.authenticatedUser!, String(req.params.projectId))));
  router.get("/admin/projects/:projectId/procurement-lifecycle", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle"), role("super_admin"), json(req=>services.lifecycle.get(req.authenticatedUser!, String(req.params.projectId))));
  router.get("/admin/projects/:projectId/procurement-lifecycle/reviews", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/reviews"), role("super_admin"), json(req=>services.progress.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/admin/projects/:projectId/procurement-lifecycle/reviews/:roundId", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/reviews/:roundId"), role("super_admin"), json(req=>services.progress.get(req.authenticatedUser!, String(req.params.projectId), String(req.params.roundId), req.query)));
  router.get("/admin/projects/:projectId/procurement-lifecycle/inspections", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/inspections"), role("super_admin"), json(req=>services.inspections.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/admin/projects/:projectId/procurement-lifecycle/handover", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/handover"), role("super_admin"), json(req=>services.handover.get(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/admin/projects/:projectId/procurement-lifecycle/readiness", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/readiness"), role("super_admin"), json(req=>services.readiness.get(req.authenticatedUser!, String(req.params.projectId))));
  router.post("/procurement/projects/:projectId/lifecycle/setup", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/setup"), role("procurement"), json(req=>services.lifecycle.setup(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/policy", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/policy"), role("procurement"), json(req=>services.lifecycle.policy(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/reviews/actions", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/reviews/actions"), role("procurement"), json(req=>services.progress.command(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/inspection-plan", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspection-plan"), role("procurement"), json(req=>services.inspections.plan(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/inspection-schedule", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspection-schedule"), role("procurement"), json(req=>services.inspections.configureSchedule(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/inspections", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspections"), role("procurement"), json(req=>services.inspections.record(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/inspections/:inspectionId/corrections", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/inspections/:inspectionId/corrections"), role("procurement"), json(req=>services.inspections.correct(req.authenticatedUser!, String(req.params.projectId), String(req.params.inspectionId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/findings", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/findings"), role("procurement"), json(req=>services.findings.report(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/handover/actions", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/handover/actions"), role("procurement"), json(req=>services.handover.command(req.authenticatedUser!, String(req.params.projectId), req.body)));
  router.post("/procurement/projects/:projectId/lifecycle/readiness/actions", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/readiness/actions"), role("procurement"), json(req=>services.readiness.command(req.authenticatedUser!, String(req.params.projectId), action(req,["submit","withdraw"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/correction-requests", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/correction-requests"), role("super_admin"), json(req=>services.readiness.command(req.authenticatedUser!, String(req.params.projectId), action(req,["request_correction"]))));
  router.get("/procurement/projects/:projectId/lifecycle/payments", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/payments"), role("procurement"), json(req=>services.payments.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/procurement/projects/:projectId/lifecycle/payments/history", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/payments/history"), role("procurement"), json(req=>services.payments.history(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.post("/procurement/projects/:projectId/lifecycle/payments", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/payments"), role("procurement"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["record"]))));
  router.post("/procurement/projects/:projectId/lifecycle/payment-dates", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/payment-dates"), role("procurement"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["propose_dates"]))));
  router.post("/procurement/projects/:projectId/lifecycle/evidence", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/evidence"), role("procurement"), uploadWorkflowEvidence(maxUploadBytes, { allowedFields: ["entityId", "purpose", "scopeId", "scheduleId", "taskId"] }), async(req,res,next)=>{const release=req.workflowEvidence?.hold();try{res.set("Cache-Control","private, no-store").status(201).json({data:await services.evidence.upload(req.authenticatedUser!, String(req.params.projectId),req.body,req.validatedWorkflowMedia??[],req.validatedUpload,req.workflowEvidence?.signal)});}catch(error){next(error);}finally{release?.();}});
  router.get("/procurement/projects/:projectId/lifecycle/evidence/:evidenceId", protect, requireOperation("GET /procurement/projects/:projectId/lifecycle/evidence/:evidenceId"), role("procurement"), async(req,res,next)=>{try{const file=await services.evidence.read(req.authenticatedUser!, String(req.params.projectId),String(req.params.evidenceId));res.set({"Cache-Control":"private, no-store","Content-Type":file.mimeType,"X-Content-Type-Options":"nosniff","Content-Disposition":`attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`});await pipeline(file.stream,res);}catch(error){next(error);}});
  router.get("/finance/projects/:projectId/procurement-lifecycle/payments", protect, requireOperation("GET /finance/projects/:projectId/procurement-lifecycle/payments"), role("finance_head"), json(req=>services.payments.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/finance/projects/:projectId/procurement-lifecycle/payments/history", protect, requireOperation("GET /finance/projects/:projectId/procurement-lifecycle/payments/history"), role("finance_head"), json(req=>services.payments.history(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.post("/finance/projects/:projectId/procurement-lifecycle/payments", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/payments"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["record"]))));
  router.post("/finance/projects/:projectId/procurement-lifecycle/payment-dates", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/payment-dates"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["confirm_dates"]))));
  router.post("/finance/projects/:projectId/procurement-lifecycle/evidence", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/evidence"), role("finance_head"), uploadWorkflowEvidence(maxUploadBytes, { allowedFields: ["entityId", "purpose"] }), async(req,res,next)=>{const release=req.workflowEvidence?.hold();try{res.set("Cache-Control","private, no-store").status(201).json({data:await services.evidence.upload(req.authenticatedUser!, String(req.params.projectId),req.body,req.validatedWorkflowMedia??[],req.validatedUpload,req.workflowEvidence?.signal)});}catch(error){next(error);}finally{release?.();}});
  router.get("/finance/projects/:projectId/procurement-lifecycle/evidence/:evidenceId", protect, requireOperation("GET /finance/projects/:projectId/procurement-lifecycle/evidence/:evidenceId"), role("finance_head"), async(req,res,next)=>{try{const file=await services.evidence.read(req.authenticatedUser!, String(req.params.projectId),String(req.params.evidenceId));res.set({"Cache-Control":"private, no-store","Content-Type":file.mimeType,"X-Content-Type-Options":"nosniff","Content-Disposition":`attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`});await pipeline(file.stream,res);}catch(error){next(error);}});
  router.post("/finance/projects/:projectId/procurement-lifecycle/payment-authorizations", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/payment-authorizations"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["authorize"]))));
  router.post("/finance/projects/:projectId/procurement-lifecycle/payment-reversals", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/payment-reversals"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["reverse"]))));
  router.post("/finance/projects/:projectId/procurement-lifecycle/payment-reconciliation", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/payment-reconciliation"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["reconcile"]))));
  router.post("/finance/projects/:projectId/procurement-lifecycle/retention", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/retention"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["approve_retention"]))));
  router.post("/finance/projects/:projectId/procurement-lifecycle/payment-corrections", protect, requireOperation("POST /finance/projects/:projectId/procurement-lifecycle/payment-corrections"), role("finance_head"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["resolve_correction"]))));
  router.get("/admin/projects/:projectId/procurement-lifecycle/payments", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/payments"), role("super_admin"), json(req=>services.payments.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.get("/admin/projects/:projectId/procurement-lifecycle/payments/history", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/payments/history"), role("super_admin"), json(req=>services.payments.history(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.post("/admin/projects/:projectId/procurement-lifecycle/payments", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/payments"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["record"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/payment-dates", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/payment-dates"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["confirm_dates"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/evidence", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/evidence"), role("super_admin"), uploadWorkflowEvidence(maxUploadBytes, { allowedFields: ["entityId", "purpose"] }), async(req,res,next)=>{const release=req.workflowEvidence?.hold();try{res.set("Cache-Control","private, no-store").status(201).json({data:await services.evidence.upload(req.authenticatedUser!, String(req.params.projectId),req.body,req.validatedWorkflowMedia??[],req.validatedUpload,req.workflowEvidence?.signal)});}catch(error){next(error);}finally{release?.();}});
  router.get("/admin/projects/:projectId/procurement-lifecycle/evidence/:evidenceId", protect, requireOperation("GET /admin/projects/:projectId/procurement-lifecycle/evidence/:evidenceId"), role("super_admin"), async(req,res,next)=>{try{const file=await services.evidence.read(req.authenticatedUser!, String(req.params.projectId),String(req.params.evidenceId));res.set({"Cache-Control":"private, no-store","Content-Type":file.mimeType,"X-Content-Type-Options":"nosniff","Content-Disposition":`attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`});await pipeline(file.stream,res);}catch(error){next(error);}});
  router.post("/admin/projects/:projectId/procurement-lifecycle/payment-authorizations", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/payment-authorizations"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["authorize"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/payment-reversals", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/payment-reversals"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["reverse"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/payment-reconciliation", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/payment-reconciliation"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["reconcile"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/retention", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/retention"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["acknowledge_retention"]))));
  router.post("/admin/projects/:projectId/procurement-lifecycle/payment-corrections", protect, requireOperation("POST /admin/projects/:projectId/procurement-lifecycle/payment-corrections"), role("super_admin"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["resolve_correction"]))));
  router.post("/procurement/projects/:projectId/lifecycle/payment-correction-requests", protect, requireOperation("POST /procurement/projects/:projectId/lifecycle/payment-correction-requests"), role("procurement"), json(req=>services.payments.command(req.authenticatedUser!, String(req.params.projectId), action(req,["request_correction"]))));
  const verificationPath = "/projects/:projectId/procurement-lifecycle/material-verifications";
  router.get(verificationPath, protect, requireOperation("GET /projects/:projectId/procurement-lifecycle/material-verifications"),
    json(req => services.materialVerification.list(req.authenticatedUser!, String(req.params.projectId), req.query)));
  router.post(`${verificationPath}/:checkId/results`, protect, requireOperation("POST /projects/:projectId/procurement-lifecycle/material-verifications/:checkId/results"),
    json(req => services.materialVerification.record(req.authenticatedUser!, String(req.params.projectId), String(req.params.checkId), req.body)));
  router.post(`${verificationPath}/:checkId/evidence`, protect, requireOperation("POST /projects/:projectId/procurement-lifecycle/material-verifications/:checkId/evidence"),
    async (req, _res, next) => {
      try {
        await services.materialVerification.authorizeEvidenceUpload(req.authenticatedUser!, String(req.params.projectId), String(req.params.checkId), req.query);
        next();
      } catch (error) { next(error); }
    },
    uploadWorkflowEvidence(maxUploadBytes, { allowedFields: [] }), async (req, res, next) => {
      const release = req.workflowEvidence?.hold();
      try {
        const result = await services.evidence.upload(req.authenticatedUser!, String(req.params.projectId), req.body,
          req.validatedWorkflowMedia ?? [], req.validatedUpload, req.workflowEvidence?.signal, String(req.params.checkId));
        res.set("Cache-Control", "private, no-store").status(201).json({ data: result });
      } catch (error) { next(error); }
      finally { release?.(); }
    });
  router.get(`${verificationPath}/:checkId/evidence/:evidenceId`, protect, requireOperation("GET /projects/:projectId/procurement-lifecycle/material-verifications/:checkId/evidence/:evidenceId"),
    async (req, res, next) => {
      try {
        await services.materialVerification.authorizeEvidenceRead(req.authenticatedUser!, String(req.params.projectId), String(req.params.checkId), req.query);
        const file = await services.evidence.read(req.authenticatedUser!, String(req.params.projectId), String(req.params.evidenceId), String(req.params.checkId));
        res.set({ "Cache-Control": "private, no-store", "Content-Type": file.mimeType, "X-Content-Type-Options": "nosniff",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}` });
        await pipeline(file.stream, res);
      } catch (error) { next(error); }
    });
  router.get("/procurement-lifecycle/notifications", protect, requireOperation("GET /procurement-lifecycle/notifications"), json(req=>services.notifications.list(req.authenticatedUser!,req.query)));
  router.post("/procurement-lifecycle/notifications/:notificationId/read", protect, requireOperation("POST /procurement-lifecycle/notifications/:notificationId/read"), json(req=>services.notifications.read(req.authenticatedUser!,String(req.params.notificationId))));
  router.get("/admin/procurement-lifecycle/health", protect, requireOperation("GET /admin/procurement-lifecycle/health"), json(req=>services.notifications.health(req.authenticatedUser!)));
  return router;
}
