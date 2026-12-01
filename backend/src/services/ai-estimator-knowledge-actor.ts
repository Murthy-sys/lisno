import type { ClientSession } from "mongoose";

import type { Role } from "../domain/roles.js";
import { ApiError } from "../middleware/errors.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { UserModel } from "../models/User.js";
import type { PublicUser } from "./auth.service.js";

export interface AiEstimatorKnowledgeStoredActor {
  readonly id: string;
  readonly role: Role;
  readonly active: boolean;
}

export interface AiEstimatorKnowledgeAuthorizedActor {
  readonly id: string;
  readonly role: "super_admin";
}

export interface AiEstimatorKnowledgeVendorAuthorizedActor {
  readonly id: string;
  readonly role: "super_admin" | "procurement";
}

export interface AiEstimatorKnowledgeActorStore {
  coordinateAuthorizationMutation(session: ClientSession): Promise<void>;
  findActor(
    actorId: string,
    session?: ClientSession
  ): Promise<AiEstimatorKnowledgeStoredActor | null>;
}

export interface AiEstimatorKnowledgeActorGuard {
  requireReadActor(
    actor: PublicUser,
    session?: ClientSession
  ): Promise<AiEstimatorKnowledgeAuthorizedActor>;
  requireMutationActor(
    actor: PublicUser,
    session: ClientSession
  ): Promise<AiEstimatorKnowledgeAuthorizedActor>;
}

export interface AiEstimatorKnowledgeVendorActorGuard {
  requireReadActor(
    actor: PublicUser,
    session?: ClientSession
  ): Promise<AiEstimatorKnowledgeVendorAuthorizedActor>;
  requireMutationActor(
    actor: PublicUser,
    session: ClientSession
  ): Promise<AiEstimatorKnowledgeVendorAuthorizedActor>;
}

const mongoActorStore: AiEstimatorKnowledgeActorStore = {
  async coordinateAuthorizationMutation(session) {
    await AuthorizationCoordinationModel.updateOne(
      { _id: "authorization" },
      {
        $inc: { revision: 1 },
        $set: { updatedAt: new Date() }
      },
      { upsert: true, session }
    ).exec();
  },

  async findActor(actorId, session) {
    const query = UserModel.findOne({ _id: actorId, deletedAt: null })
      .select({ _id: 1, role: 1, active: 1 });
    if (session) query.session(session);
    const actor = await query.lean().exec();
    if (!actor) return null;
    return {
      id: String(actor._id),
      role: actor.role,
      active: actor.active
    };
  }
};

export function createAiEstimatorKnowledgeActorGuard(
  store: AiEstimatorKnowledgeActorStore = mongoActorStore
): AiEstimatorKnowledgeActorGuard {
  return {
    async requireReadActor(actor, session) {
      return requireActiveSuperAdmin(store, actor, session);
    },

    async requireMutationActor(actor, session) {
      await store.coordinateAuthorizationMutation(session);
      return requireActiveSuperAdmin(store, actor, session);
    }
  };
}

/** Authorizes only the shared vendor directory and its inline classifications. */
export function createAiEstimatorKnowledgeVendorActorGuard(
  store: AiEstimatorKnowledgeActorStore = mongoActorStore
): AiEstimatorKnowledgeVendorActorGuard {
  return {
    async requireReadActor(actor, session) {
      return requireActiveVendorActor(store, actor, session);
    },

    async requireMutationActor(actor, session) {
      await store.coordinateAuthorizationMutation(session);
      return requireActiveVendorActor(store, actor, session);
    }
  };
}

async function requireActiveVendorActor(
  store: AiEstimatorKnowledgeActorStore,
  actor: PublicUser,
  session?: ClientSession
): Promise<AiEstimatorKnowledgeVendorAuthorizedActor> {
  const storedActor = await store.findActor(actor.id, session);
  if (!storedActor || !storedActor.active || storedActor.id !== actor.id || storedActor.role !== actor.role) {
    throw new ApiError(401, "INVALID_TOKEN", "Authentication token is invalid.");
  }
  if (storedActor.role === "procurement") {
    return { id: storedActor.id, role: storedActor.role };
  }
  if (storedActor.role !== "super_admin") {
    throw new ApiError(403, "FORBIDDEN", "You are not authorized to perform this action.");
  }
  return { id: storedActor.id, role: storedActor.role };
}

async function requireActiveSuperAdmin(
  store: AiEstimatorKnowledgeActorStore,
  actor: PublicUser,
  session?: ClientSession
): Promise<AiEstimatorKnowledgeAuthorizedActor> {
  const storedActor = await store.findActor(actor.id, session);
  if (
    !storedActor ||
    !storedActor.active || storedActor.id !== actor.id ||
    storedActor.role !== actor.role
  ) {
    throw new ApiError(
      401,
      "INVALID_TOKEN",
      "Authentication token is invalid."
    );
  }
  if (storedActor.role !== "super_admin") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You are not authorized to perform this action."
    );
  }

  return { id: storedActor.id, role: storedActor.role };
}

export const aiEstimatorKnowledgeActorGuard =
  createAiEstimatorKnowledgeActorGuard();

export const aiEstimatorKnowledgeVendorActorGuard =
  createAiEstimatorKnowledgeVendorActorGuard();

/** Same role eligibility as the vendor directory, applied only by material-specific callers. */
export const aiEstimatorKnowledgeMaterialActorGuard =
  createAiEstimatorKnowledgeVendorActorGuard();
