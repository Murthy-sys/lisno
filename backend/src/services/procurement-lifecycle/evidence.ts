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
import { ApiError } from "../../middleware/errors.js";
import { assertDesignSignoffForProcurement, readDesignSignoff } from "../design-signoff.service.js";
const inputSchema=z.object({entityId:lcId,purpose:z.enum(["payment","inspection","handover","material_verification"])}).strict();
const dto=(row:LifecycleRow):LifecycleEvidence=>({id:String(row._id??row.id),entityId:row.entityId,purpose:row.purpose,name:row.originalFilename,mimeType:row.mimeType,kind:row.kind});
export async function assertLifecycleEvidence(projectId:string,entityId:string,ids:readonly string[],session:ClientSession,purpose?:LifecycleEvidence["purpose"]):Promise<LifecycleRow[]>{
  if(ids.length>12||new Set(ids).size!==ids.length)lcConflict("Choose at most twelve distinct files.");
  const filter={projectId,entityId,_id:{$in:ids},...(purpose?{purpose}:{})};
  const rows=await ProcurementLifecycleEvidenceModel.find(filter).session(session).lean();
  if(rows.length!==ids.length)lcConflict("Evidence must belong to this project, record, and purpose.");
  if(ids.length)await ProcurementLifecycleEvidenceModel.updateMany(filter,{$inc:{referenceEpoch:1}},{session});
  return rows;
}
export function createLifecycleEvidenceService(storage:FileStorage){
  const evidence=createWorkflowEvidenceStorage(storage);
  async function cleanup(reference:string){try{if(!await ProcurementLifecycleEvidenceModel.exists({storageReference:reference}))await storage.delete(reference);await ProcurementLifecycleEvidenceCleanupModel.deleteOne({_id:reference});}catch{await ProcurementLifecycleEvidenceCleanupModel.updateOne({_id:reference},{$setOnInsert:{createdAt:new Date()},$inc:{attempts:1}},{upsert:true});}}
  async function authorize(actor:PublicUser,projectId:string,purpose:string,session:ClientSession,mutation:boolean,checkId?:string){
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
        for(const row of rows)if(row.purpose!==input.purpose)lcConflict("Evidence purpose changed.");
        return hashes.every(hash=>byHash.has(hash))?hashes.map(hash=>dto(byHash.get(hash)!)):null;
      };
      const prior=await lcTransaction(async session=>{
        await authorize(actor,projectId,input.purpose,session,true,checkId);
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
          await authorize(actor,projectId,input.purpose,session,true,checkId);
          const existing=await replay(session);if(existing)return existing;
          await assertDesignSignoffForProcurement(projectId,session);
          const result:LifecycleEvidence[]=[];
          for(const file of saved){const existing=await ProcurementLifecycleEvidenceModel.findOne({projectId,entityId:input.entityId,uploaderId:actor.id,sha256:file.sha256}).session(session).lean();
            if(existing){if(existing.purpose!==input.purpose)lcConflict("Evidence purpose changed.");result.push(dto(existing));}
            else {const {id,...stored}=file;const [row]=await ProcurementLifecycleEvidenceModel.create([{...stored,_id:id,projectId,...input,uploaderId:actor.id,createdAt:new Date()}],{session});result.push(dto(row!.toObject()));}}
          return result;
        });
        for(const file of saved)await cleanup(file.storageReference);
        return {items:result};
      }catch(error){for(const file of saved)await cleanup(file.storageReference);throw error;}
    },
    async read(actor:PublicUser,projectId:string,id:string,checkId?:string){
      const row=await lcTransaction(async session=>{const record=await ProcurementLifecycleEvidenceModel.findOne({_id:id,projectId}).select("+storageReference +sha256").session(session).lean();if(!record || (checkId && record.entityId !== checkId))lcMissing();await authorize(actor,projectId,record.purpose,session,false,checkId);return record;});
      const stream=await evidence.openVerifiedMedia({...row,id:String(row._id)} as any);
      try{await lcTransaction(session=>authorize(actor,projectId,row.purpose,session,false,checkId));}catch(error){stream.destroy();throw error;}
      return {stream,mimeType:row.mimeType,filename:row.originalFilename};
    },
    async cleanupBatch(){const rows=await ProcurementLifecycleEvidenceCleanupModel.find({}).sort({attempts:1,createdAt:1,_id:1}).limit(20).lean();for(const row of rows)await cleanup(String(row._id));}
  };
}
