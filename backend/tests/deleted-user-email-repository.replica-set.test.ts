import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { UserModel } from "../src/models/User.js";
import { UserInvitationModel } from "../src/models/UserInvitation.js";
import { EmailCoordinationModel } from "../src/models/EmailCoordination.js";
import { AuthorizationCoordinationModel } from "../src/models/AuthorizationCoordination.js";
import { deletedUserEmailKey } from "../src/repositories/deleted-user-email.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { RepositoryConflictError, type AppRepository, type UserInvitationRecord } from "../src/repositories/types.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const EMAIL = "former.staff@example.test";
const NOW = "2026-12-14T10:00:00.000Z";
const INVITATION_ID = "deleted-email-vendor-invitation";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet();
  await Promise.all([UserModel.syncIndexes(), UserInvitationModel.syncIndexes(), EmailCoordinationModel.syncIndexes(), AuthorizationCoordinationModel.syncIndexes()]);
  // Existing installations retain this legacy unique index alongside emailNormalized_1.
  await UserModel.collection.createIndex({ email: 1 }, { name: "email_1", unique: true });
}, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => { await replica.stop(); });

function invitation(overrides: Partial<UserInvitationRecord> = {}): UserInvitationRecord {
  return {
    id: INVITATION_ID, name: "New vendor", email: EMAIL, emailNormalized: EMAIL,
    role: "vendor", vendorId: "vendor-reused", mobile: "+919000000001",
    tokenHash: "a".repeat(64), tokenGeneration: 1, issuedAt: NOW,
    expiresAt: "2026-12-15T10:00:00.000Z", status: "pending",
    invitedById: "operator", tokenIssuedById: "operator", tokenIssuerVersion: 1,
    acceptedUserId: null, acceptedAt: null, revokedById: null, revokedAt: null,
    supersededByInvitationId: null, supersededAt: null, deliveryStatus: "sent",
    deliveryAttemptedAt: NOW, sentAt: NOW, deliveryFailureCode: null,
    version: 1, createdAt: NOW, updatedAt: NOW, ...overrides
  };
}
function command(overrides: Partial<Parameters<AppRepository["releaseDeletedUserEmailForVendorInvitation"]>[0]> = {}) {
  return { invitationId: INVITATION_ID, expectedInvitationVersion: 1, emailNormalized: EMAIL, releasedAt: NOW, ...overrides };
}
async function setup(repository: AppRepository, deleted = true, active = true, vendor = false) {
  const old = await repository.createUser({ id: "former-staff", name: "Historical staff", email: EMAIL,
    passwordHash: "old-password-hash", role: vendor ? "vendor" : "designer", ...(vendor ? { vendorId: "other-vendor" } : {}), active,
    managerId: "old-manager", authorizedClientIds: ["old-client"], createdAt: NOW, updatedAt: NOW });
  if (deleted) await repository.deleteUser(old.id, old.version, { deletedAt: NOW, deletedById: "operator" });
  await repository.createUserInvitation(invitation());
  return (await repository.findUserById(old.id))!;
}
async function createReplacement(transaction: AppRepository, suffix = "new") {
  return transaction.createUser({ id: `vendor-${suffix}`, name: "New vendor", email: EMAIL,
    passwordHash: "new-password-hash", role: "vendor", vendorId: "vendor-reused", active: true,
    managerId: null, authorizedClientIds: [], createdAt: NOW, updatedAt: NOW });
}

for (const [name, factory] of [["memory", () => createMemoryRepository()], ["Mongo", () => createMongoRepository()]] as const) {
  describe(`${name} deleted email reservation`, () => {
    it("releases only inside acceptance and preserves history while creating a fresh identity atomically", async () => {
      const repository = factory(); const old = await setup(repository);
      expect((await repository.findUserByEmail(EMAIL))?.id).toBe(old.id);
      await expect(repository.releaseDeletedUserEmailForVendorInvitation(command())).rejects.toBeInstanceOf(RepositoryConflictError);
      const replacement = await repository.runInTransaction(async tx => {
        await tx.coordinateClientEmail(EMAIL);
        expect(await tx.releaseDeletedUserEmailForVendorInvitation(command())).toEqual({ deletedUserId: old.id });
        return createReplacement(tx);
      });
      const archived = (await repository.findUserById(old.id))!;
      expect(archived).toMatchObject({ id: old.id, email: EMAIL, archivedEmail: EMAIL, archivedEmailNormalized: EMAIL, role: "designer",
        deletedAt: old.deletedAt, active: false, managerId: "old-manager", authorizedClientIds: ["old-client"],
        passwordHash: "old-password-hash", version: old.version + 1, sessionVersion: old.sessionVersion + 1,
        emailReleasedAt: NOW, emailReleasedForInvitationId: INVITATION_ID });
      expect(archived.emailNormalized).not.toContain("@");
      if (name === "Mongo") {
        const persisted = await UserModel.findById(old.id).lean();
        expect(persisted).toMatchObject({ email: archived.emailNormalized, archivedEmail: EMAIL, archivedEmailNormalized: EMAIL });
        const indexes = await UserModel.collection.indexes();
        expect(indexes).toEqual(expect.arrayContaining([expect.objectContaining({ name: "email_1", unique: true }), expect.objectContaining({ name: "emailNormalized_1", unique: true })]));
      }
      expect(replacement).toMatchObject({ role: "vendor", vendorId: "vendor-reused", managerId: null, authorizedClientIds: [], passwordHash: "new-password-hash" });
      expect(replacement.id).not.toBe(old.id);
      expect((await repository.findUserByEmail(EMAIL))?.id).toBe(replacement.id);
    });

    it("rolls back archival metadata and reservation if replacement creation fails", async () => {
      const repository = factory(); const old = await setup(repository);
      await expect(repository.runInTransaction(async tx => {
        await tx.coordinateClientEmail(EMAIL);
        await tx.releaseDeletedUserEmailForVendorInvitation(command());
        await createReplacement(tx);
        throw new Error("simulated acceptance failure");
      })).rejects.toThrow("simulated acceptance failure");
      expect(await repository.findUserById(old.id)).toEqual(old);
      expect((await repository.findUserByEmail(EMAIL))?.id).toBe(old.id);
      expect(await repository.findUserById("vendor-new")).toBeNull();
      if (name === "Mongo") {
        const persisted = await UserModel.findById(old.id).lean();
        expect(persisted).toMatchObject({ email: EMAIL, emailNormalized: EMAIL });
        expect(persisted?.archivedEmail).toBeUndefined();
        expect(persisted?.archivedEmailNormalized).toBeUndefined();
      }
    });

    it.each([[false, true, false], [false, false, false], [true, true, true]])("does not release ineligible identities: deleted=%s active=%s vendor=%s", async (deleted, active, vendor) => {
      const repository = factory(); const old = await setup(repository, deleted, active, vendor);
      await expect(repository.runInTransaction(tx => tx.releaseDeletedUserEmailForVendorInvitation(command()))).rejects.toBeInstanceOf(RepositoryConflictError);
      expect(await repository.findUserById(old.id)).toEqual(old);
    });

    it.each([{ expectedInvitationVersion: 2 }, { emailNormalized: "other@example.test" }, { releasedAt: "2026-12-16T10:00:00.000Z" }])("rejects stale or unrelated invitation context %j", async override => {
      const repository = factory(); const old = await setup(repository);
      await expect(repository.runInTransaction(tx => tx.releaseDeletedUserEmailForVendorInvitation(command(override)))).rejects.toBeInstanceOf(RepositoryConflictError);
      expect(await repository.findUserById(old.id)).toEqual(old);
    });

    it("allows only one competing replacement and retains uniqueness", async () => {
      const repository = factory(); const old = await setup(repository);
      const results = await Promise.allSettled(["first", "second"].map(suffix => repository.runInTransaction(async tx => {
        await tx.coordinateClientEmail(EMAIL);
        await tx.releaseDeletedUserEmailForVendorInvitation(command());
        return createReplacement(tx, suffix);
      })));
      expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
      expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
      expect((await repository.findUserByEmail(EMAIL))?.role).toBe("vendor");
      expect((await repository.findUserById(old.id))?.archivedEmailNormalized).toBe(EMAIL);
    });

    it("does not release at generic account creation or for a non-vendor invitation", async () => {
      const repository = factory(); const old = await setup(repository);
      await expect(createReplacement(repository)).rejects.toBeInstanceOf(RepositoryConflictError);
      await repository.createUserInvitation(invitation({ id: "non-vendor-invite", email: "other@example.test", emailNormalized: "other@example.test", role: "designer", vendorId: null, tokenHash: "b".repeat(64) }));
      await expect(repository.runInTransaction(tx => tx.releaseDeletedUserEmailForVendorInvitation(command({ invitationId: "non-vendor-invite", emailNormalized: "other@example.test" })))).rejects.toBeInstanceOf(RepositoryConflictError);
      expect(await repository.findUserById(old.id)).toEqual(old);
    });

    it("retains earlier archived identities with distinct case-sensitive IDs", async () => {
      const repository = factory();
      // A prior archival cycle must not collide with a later identity, even when IDs differ only in case.
      const priorId = "FORMER-STAFF";
      const earlier = await repository.createUser({ id: priorId, name: "Earlier historical identity",
        email: deletedUserEmailKey(priorId), passwordHash: "earlier-hash", role: "designer", active: false });
      await repository.deleteUser(earlier.id, earlier.version, { deletedAt: NOW, deletedById: "operator" });
      const before = await repository.findUserById(priorId);
      const old = await setup(repository);
      await repository.runInTransaction(async tx => {
        await tx.coordinateClientEmail(EMAIL);
        await tx.releaseDeletedUserEmailForVendorInvitation(command());
        await createReplacement(tx);
      });
      expect(await repository.findUserById(priorId)).toEqual(before);
      expect((await repository.findUserById(old.id))?.emailNormalized).not.toBe(before?.emailNormalized);
      expect((await repository.findUserByEmail(EMAIL))?.id).toBe("vendor-new");
    });

    it("shows historical inviter contact instead of the stored reservation key", async () => {
      const repository = factory();
      await repository.createUser({ id: "operator", name: "Operator", email: "operator@example.test", passwordHash: "operator-hash", role: "procurement", active: true });
      const old = await setup(repository);
      await repository.createUserInvitation(invitation({ id: "historical-invitation", email: "history@example.test", emailNormalized: "history@example.test", tokenHash: "c".repeat(64), invitedById: old.id, tokenIssuedById: old.id }));
      await repository.runInTransaction(async tx => {
        await tx.coordinateClientEmail(EMAIL);
        await tx.releaseDeletedUserEmailForVendorInvitation(command());
        await createReplacement(tx);
      });
      const page = await repository.pageUserInvitations({}, { offset: 0, limit: 20 }, NOW);
      expect(page.items.find(row => row.id === "historical-invitation")?.invitedBy).toMatchObject({ id: old.id, email: EMAIL });
    });

    it("returns null without changing records when there is no email claim", async () => {
      const repository = factory(); await repository.createUserInvitation(invitation());
      expect(await repository.runInTransaction(tx => tx.releaseDeletedUserEmailForVendorInvitation(command()))).toBeNull();
    });
  });
}
