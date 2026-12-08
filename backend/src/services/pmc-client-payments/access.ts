import type { ClientSession } from "mongoose";
import { ApiError } from "../../middleware/errors.js";
import { UserModel } from "../../models/User.js";
import { ProjectModel } from "../../models/Project.js";
import { ProjectPurchaseOrderModel } from "../../models/ProjectPurchaseOrder.js";
import { AuthorizationCoordinationModel } from "../../models/AuthorizationCoordination.js";
import { requireLifecycleProject } from "../procurement-lifecycle/access.js";
import { requireExecutionActor } from "../vendor-execution-access.js";
import type { PublicUser } from "../auth.service.js";
export type PmcRow = Record<string, any>;
export const pmcMissing = () => new ApiError(404, "PMC_PAYMENT_NOT_FOUND", "This payment request is unavailable.");
export const pmcConflict = (message: string) => new ApiError(409, "PMC_PAYMENT_CONFLICT", message);
export async function requirePmcActor(actor: PublicUser, session: ClientSession, mutation = false) {
    if (mutation)
        await AuthorizationCoordinationModel.updateOne({ _id: "authorization" }, { $inc: { revision: 1 }, $set: { updatedAt: new Date() } }, { upsert: true, session });
    if (!["procurement", "client", "vendor", "super_admin", "finance_head"].includes(actor.role))
        throw pmcMissing();
    if (!await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null }).session(session))
        throw pmcMissing();
    if (actor.role === "vendor")
        await requireExecutionActor(actor, session, false);
}
export async function requirePmcProject(actor: PublicUser, projectId: string, session: ClientSession, mutation = false): Promise<PmcRow> {
    await requirePmcActor(actor, session, mutation);
    let project: PmcRow | null;
    if (["procurement", "super_admin", "finance_head"].includes(actor.role))
        project = await requireLifecycleProject(actor, projectId, session, mutation);
    else {
        project = await ProjectModel.findById(projectId).session(session).lean() as PmcRow | null;
        if (!project || actor.role === "client" && project.clientId !== actor.id)
            throw pmcMissing();
        if (actor.role === "vendor" && !await ProjectPurchaseOrderModel.exists({ projectId, vendorId: actor.vendorId, approvedRevisionId: { $type: "string" } }).session(session))
            throw pmcMissing();
        if (mutation) {
            const fenced = await ProjectModel.updateOne({ _id: projectId, clientId: project.clientId, status: project.status }, { $inc: { purchaseOrderApprovalEpoch: 1 } }, { session, timestamps: false });
            if (fenced.matchedCount !== 1)
                throw pmcConflict("The project changed. Refresh before continuing.");
        }
    }
    if (mutation && project.status === "completed")
        throw pmcConflict("This project is signed off. Payments are read-only.");
    return project;
}
export async function requirePmcRequest(actor: PublicUser, request: PmcRow | null, session: ClientSession, mutation = false) {
    if (!request)
        throw pmcMissing();
    const project = await requirePmcProject(actor, String(request.projectId), session, mutation);
    if (project.clientId !== request.clientId || actor.role === "client" && request.clientId !== actor.id || actor.role === "vendor" && request.vendorId !== actor.vendorId)
        throw pmcMissing();
    return project;
}
