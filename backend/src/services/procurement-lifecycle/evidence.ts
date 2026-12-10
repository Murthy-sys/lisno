import { ProcurementInspectionVisitModel } from "../../models/ProcurementInspectionVisit.js";
import { ProcurementFindingModel } from "../../models/ProcurementFinding.js";
import { ProcurementHandoverRevisionModel } from "../../models/ProcurementHandoverRevision.js";
import { ProcurementInspectionScheduleModel } from "../../models/ProcurementInspectionSchedule.js";
import type { ClientSession } from "mongoose";
import { createHash } from "node:crypto";
import { z } from "zod";
import { MATERIAL_VERIFICATION_ROLES } from "../../domain/material-verification.js";
import type { LifecycleEvidence } from "../../contracts/procurement-lifecycle.js";
import { lcConflict,lcMissing,lcNewId,lcParse,lcId } from "../../domain/procurement-lifecycle.js";
import { ProcurementLifecycleEvidenceModel,ProcurementLifecycleEvidenceCleanupModel } from "../../models/ProcurementLifecycleEvidence.js";
import type { ValidatedUpload } from "../../middleware/upload.js";
import type { ValidatedWorkflowMedia } from "../../middleware/workflow-evidence-upload.js";
import type { FileStorage } from "../../storage/storage.js";
import type { PublicUser } from "../auth.service.js";
import { createWorkflowEvidenceStorage } from "../workflow-evidence-storage.js";
import { requireLifecycleProject,type LifecycleRow } from "./access.js";
import { assertMaterialVerificationEvidenceScope } from "./material-verification-source.js";
import { lcTransaction } from "./transaction.js";
import { resolveLifecycleItemScope } from "./item-scope.js";
import { eligibleInspectionOwners, inspectionScheduleId } from "../procurement-inspection-schedule.service.js";
import { readInspectionObligation } from "../procurement-inspection-obligation.service.js";
import { ApiError } from "../../middleware/errors.js";
import { assertDesignSignoffForProcurement, readDesignSignoff } from "../design-signoff.service.js";
export interface InspectionEvidenceScope { scopeId?: string; scheduleId?: string; taskId?: string; entityId?: string; _id?: unknown; }
const inputSchema=z.object({scopeId:lcId.optional(),scheduleId:lcId.optional(),taskId:lcId.optional(),entityId:lcId,purpose:z.enum(["payment","inspection","handover","material_verification"])}).strict();
const dto=(row:LifecycleRow):LifecycleEvidence=>({id:String(row._id??row.id),entityId:row.entityId,purpose:row.purpose,name:row.originalFilename,mimeType:row.mimeType,kind:row.kind});
export async function assertLifecycleEvidence(projectId:string,entityId:string,ids:readonly string[],session:ClientSession,purpose?:LifecycleEvidence["purpose"],inspectionScope?:InspectionEvidenceScope):Promise<LifecycleRow[]>{
  if(ids.length>12||new Set(ids).size!==ids.length)lcConflict("Choose at most twelve distinct files.");
  const filter={projectId,entityId,_id:{$in:ids},...(purpose?{purpose}:{})};
  const rows=await ProcurementLifecycleEvidenceModel.find(filter).session(session).lean();
  if (inspectionScope && rows.some(row => row.scopeId !== inspectionScope.scopeId || inspectionScope.scheduleId && row.scheduleId !== inspectionScope.scheduleId || inspectionScope.taskId && row.taskId !== inspectionScope.taskId)) lcConflict("Evidence must belong to this Main Line inspection and task.");
  if(rows.length!==ids.length)lcConflict("Evidence must belong to this project, record, and purpose.");
  if(ids.length)await ProcurementLifecycleEvidenceModel.updateMany(filter,{$inc:{referenceEpoch:1}},{session});
  return rows;
}
/** Only immutable, committed links authorize archived proof; unattached previews still need current scope. */
async function hasCommittedScopeEvidence(projectId: string, purpose: string, evidence: InspectionEvidenceScope, session: ClientSession): Promise<boolean> {
  if (!evidence._id || !evidence.entityId || !evidence.scopeId) return false;
  const id = String(evidence._id);
  if (purpose === "inspection" && evidence.scheduleId) {
    return Boolean(await ProcurementInspectionVisitModel.exists({ projectId, _id: evidence.entityId,
      scopeId: evidence.scopeId, scheduleId: evidence.scheduleId,
      ...(evidence.taskId ? { "inspectionTask.id": evidence.taskId } : {}),
      $or: [{ evidenceIds: id }, { "findings.evidenceIds": id }]
    }).session(session));
  }
  if (purpose === "handover") {
    // Urgent findings use handover-purpose uploads, then commit an immutable finding link.
    if (await ProcurementFindingModel.exists({ projectId, "origin.entityId": evidence.entityId,
      "origin.kind": "urgent", evidenceIds: id }).session(session)) return true;
    const revisions = await ProcurementHandoverRevisionModel.find({ projectId, handoverId: evidence.entityId,
      "answers.evidenceIds": id }).select("checks answers sourceSnapshot scopeId").session(session).lean();
    return revisions.some(revision => revision.answers.some((answer: { checkId: string; evidenceIds: string[] }) => {
      if (!answer.evidenceIds.includes(id)) return false;
      const check = revision.checks.find((entry: { id: string }) => entry.id === answer.checkId);
      return check?.itemId && revision.sourceSnapshot?.items?.some((item: { id: string; scopeId?: string }) => item.id === check.itemId && item.scopeId === evidence.scopeId);
    }));
  }
  return false;
}

export function createLifecycleEvidenceService(storage:FileStorage){
  const evidence=createWorkflowEvidenceStorage(storage);
  async function cleanup(reference:string){try{if(!await ProcurementLifecycleEvidenceModel.exists({storageReference:reference}))await storage.delete(reference);await ProcurementLifecycleEvidenceCleanupModel.deleteOne({_id:reference});}catch{await ProcurementLifecycleEvidenceCleanupModel.updateOne({_id:reference},{$setOnInsert:{createdAt:new Date()},$inc:{attempts:1}},{upsert:true});}}
  async function authorize(actor:PublicUser,projectId:string,purpose:string,session:ClientSession,mutation:boolean,checkId?:string,inspectionScope?:InspectionEvidenceScope){
    if (inspectionScope?.scopeId || inspectionScope?.scheduleId || inspectionScope?.taskId) {
      if (!inspectionScope.scopeId || purpose === "payment" || purpose === "material_verification") lcMissing();
      if (!inspectionScope.scheduleId && !inspectionScope.taskId) {
        // Item-linked urgent findings and handover checks have no recurring inspection task.
        await requireLifecycleProject(actor, projectId, session, mutation, mutation ? ["procurement"] : ["procurement", "super_admin"]);
        if (mutation || !await hasCommittedScopeEvidence(projectId, purpose, inspectionScope, session)) {
          await resolveLifecycleItemScope(projectId, inspectionScope.scopeId, session);
        }
        return;
      }
      if (purpose !== "inspection" || !inspectionScope.scheduleId) lcMissing();
      await requireLifecycleProject(actor, projectId, session, mutation, mutation ? ["procurement", "site_manager", "designer"] : ["procurement", "super_admin", "site_manager", "designer"]);
      const schedule = await ProcurementInspectionScheduleModel.findOne({ _id: inspectionScope.scheduleId, projectId,
        scopeId: inspectionScope.scopeId, "scope.id": inspectionScope.scopeId, "scope.projectId": projectId }).session(session).lean();
      if (!schedule || inspectionScope.scheduleId !== inspectionScheduleId(projectId, schedule.scope) || ["site_manager", "designer"].includes(actor.role) && schedule.ownerId !== actor.id) lcMissing();
      if (["site_manager", "designer"].includes(actor.role) && !(await eligibleInspectionOwners(projectId, session)).some(owner => owner.id === actor.id)) lcMissing();
      if (mutation && (await readInspectionObligation(projectId, schedule.scope, session)).state === "completed") lcConflict("This Main Line has verified completion; inspection evidence is read-only.");
      if (mutation || !await hasCommittedScopeEvidence(projectId, purpose, inspectionScope, session)) {
        await resolveLifecycleItemScope(projectId, inspectionScope.scopeId, session);
      }
      if (mutation && (["site_manager", "designer"].includes(actor.role) || inspectionScope.taskId) && (!inspectionScope.taskId || schedule.nextTask?.id !== inspectionScope.taskId)) lcMissing();
      return;
    }
    if (actor.role === "designer" && purpose !== "material_verification") lcMissing();
    if (purpose === "material_verification") {
      if (!checkId) lcMissing();
      await requireLifecycleProject(actor, projectId, session, mutation, MATERIAL_VERIFICATION_ROLES);
      await assertMaterialVerificationEvidenceScope(actor, projectId, checkId, session, mutation);
      return;
    }
    if (checkId) lcMissing();
    if (actor.role === "site_manager") {
      if (purpose !== "inspection") lcMissing();
      await requireLifecycleProject(actor, projectId, session, mutation, ["site_manager"]);
      if (mutation && !await ProcurementInspectionScheduleModel.exists({ _id: projectId, ownerId: actor.id, nextTask: { $ne: null } }).session(session)) lcMissing();
      return;
    }
    await requireLifecycleProject(actor,projectId,session,mutation,purpose==="payment"?["procurement","finance_head","super_admin"]:mutation?["procurement"]:["procurement","super_admin","site_manager"],purpose==="payment");
  }
  return {
    async upload(actor:PublicUser,projectId:string,value:unknown,media:ValidatedWorkflowMedia[],document?:ValidatedUpload,signal?:AbortSignal,checkId?:string){
      if (checkId) value = { ...(value as Record<string, unknown>), entityId: checkId, purpose: "material_verification" };
      const input=lcParse(inputSchema,value);
      if(media.length+(document?1:0)<1||media.length+(document?1:0)>12)lcConflict("Choose between one and twelve evidence files.");
      const hashes=[...media.map(file=>file.sha256),...(document?[createHash("sha256").update(document.data).digest("hex")]:[])];
      const replay=async(session:ClientSession):Promise<LifecycleEvidence[]|null>=>{
        const rows=await ProcurementLifecycleEvidenceModel.find({projectId,entityId:input.entityId,uploaderId:actor.id,sha256:{$in:hashes}}).select("+sha256").session(session).lean();
        const byHash=new Map(rows.map(row=>[row.sha256,row]));
        for(const row of rows)if(row.purpose!==input.purpose || row.scopeId!==input.scopeId || row.scheduleId!==input.scheduleId || row.taskId!==input.taskId)lcConflict("Evidence scope changed.");
        return hashes.every(hash=>byHash.has(hash))?hashes.map(hash=>dto(byHash.get(hash)!)):null;
      };
      const prior=await lcTransaction(async session=>{
        await authorize(actor,projectId,input.purpose,session,true,checkId,input);
        const existing=await replay(session);if(existing)return existing;
        const signoff=await readDesignSignoff(projectId,session);
        if(!signoff.procurementAllowed)throw new ApiError(409,signoff.blockers[0]?.code??"DESIGN_SIGNOFF_REQUIRED",signoff.blockers.map(blocker=>blocker.message).join(" ")||"Awaiting designer signoff.");
        return null;
      });
      if(prior)return {items:prior};
      const saved:LifecycleRow[]=[];
      try{
        for(const file of media)saved.push(await evidence.saveMedia(file,signal));
        if(document)saved.push({...await evidence.saveProof(document),id:lcNewId("evidence"),kind:document.mimeType.startsWith("image/")?"image":"document"});
        const result=await lcTransaction(async session=>{
          await authorize(actor,projectId,input.purpose,session,true,checkId,input);
          const existing=await replay(session);if(existing)return existing;
          await assertDesignSignoffForProcurement(projectId,session);
          const result:LifecycleEvidence[]=[];
          for(const file of saved){const existing=await ProcurementLifecycleEvidenceModel.findOne({projectId,entityId:input.entityId,uploaderId:actor.id,sha256:file.sha256}).session(session).lean();
            if(existing){if(existing.purpose!==input.purpose || existing.scopeId!==input.scopeId || existing.scheduleId!==input.scheduleId || existing.taskId!==input.taskId)lcConflict("Evidence scope changed.");result.push(dto(existing));}
            else {const {id,...stored}=file;const [row]=await ProcurementLifecycleEvidenceModel.create([{...stored,_id:id,projectId,...input,uploaderId:actor.id,createdAt:new Date()}],{session});result.push(dto(row!.toObject()));}}
          return result;
        });
        for(const file of saved)await cleanup(file.storageReference);
        return {items:result};
      }catch(error){for(const file of saved)await cleanup(file.storageReference);throw error;}
    },
    async read(actor:PublicUser,projectId:string,id:string,checkId?:string){
      const row=await lcTransaction(async session=>{const record=await ProcurementLifecycleEvidenceModel.findOne({_id:id,projectId}).select("+storageReference +sha256").session(session).lean();if(!record || (checkId && record.entityId !== checkId))lcMissing();await authorize(actor,projectId,record.purpose,session,false,checkId,record);return record;});
      const stream=await evidence.openVerifiedMedia({...row,id:String(row._id)} as any);
      try{await lcTransaction(session=>authorize(actor,projectId,row.purpose,session,false,checkId,row));}catch(error){stream.destroy();throw error;}
      return {stream,mimeType:row.mimeType,filename:row.originalFilename};
    },
    async cleanupBatch(){const rows=await ProcurementLifecycleEvidenceCleanupModel.find({}).sort({attempts:1,createdAt:1,_id:1}).limit(20).lean();for(const row of rows)await cleanup(String(row._id));}
  };
}
