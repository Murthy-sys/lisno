import bcrypt from "bcryptjs";
import { createAuthService, InvalidCredentialsError, InvalidTokenError } from "../src/services/auth.service.js";
import { createPasswordResetService } from "../src/services/password-reset.service.js";
import { describe, expect, it, vi } from "vitest";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createUserInvitationService } from "../src/services/user-invitation.service.js";
import { vendorInvitationCommandSchema, vendorOrderAccessCommandSchema } from "../src/routes/procurement-vendor-access.js";
import type { ProcurementVendorInvitationAuthority } from "../src/domain/user-invitations.js";
const NOW = new Date("2026-10-09T06:00:00Z");
const authority: ProcurementVendorInvitationAuthority = { kind: "procurement_vendor", sourceIntentId: "manual-one", vendorId: "v-one", emailNormalized: "vendor@example.test" };
const command = { commandId: "manual-request-one", resend: false, invitationId: null, expectedInvitationVersion: null };
function fixture() {
  const seed = structuredClone(demoSeedData); const original = seed.users.find(row => row.role === "super_admin")!;
  seed.users = [{ ...original, id: "issuer", email: "issuer@example.test", emailNormalized: "issuer@example.test", role: "procurement", accountKind: "standard", version: 1 }];
  seed.projects = []; seed.auditEvents = []; seed.userInvitations = []; seed.vendorInvitationTargets = [{ id: "v-one", status: "active" }];
  seed.procurementVendorInvitationSources = [{ sourceIntentId: "manual-one", vendorId: "v-one", actorId: "issuer", actorVersion: 1, name: "Vendor", email: "vendor@example.test", mobile: "+919000000000" }];
  const repository = createMemoryRepository(seed); const sends: any[] = []; let now = NOW;
  const mailer = { deliveryKind: "local_test" as const, sendInvitation: vi.fn(async (input: any) => { sends.push(input); }) };
  const service = createUserInvitationService({ repository, audit: createAuditService(repository), mailer, clock: () => now, passwordHasher: async () => "hash" });
  return { repository, sends, service, mailer, advance: () => { now = new Date(now.getTime() + 61_000); } };
}
describe("Procurement invitation source authority", () => {
  it("creates and accepts a vendor account before any issued work without impersonating Super Admin", async () => {
    const f = fixture(); const invitation = await f.service.createForProcurement(authority, command);
    expect(invitation.invitedBy.role).toBe("procurement"); expect(invitation.currentLinkAvailable).toBe(true);
    expect((await f.repository.pageUserInvitations({}, { limit: 10, offset: 0 }, NOW.toISOString())).items[0]?.currentLinkAvailable).toBe(true);
    await expect(f.service.accept({ rawToken: f.sends[0].rawToken, password: "StrongPassword!123" })).resolves.toEqual({ accepted: true });
    expect(await f.repository.findUserByEmail("vendor@example.test")).toMatchObject({ vendorId: "v-one", role: "vendor", active: true });
  });
  it("rechecks the active issuer at inspection and after password hashing", async () => {
    const f = fixture(); await f.service.createForProcurement(authority, command);
    const lookup = f.repository.findProcurementVendorInvitationSource;
    f.repository.findProcurementVendorInvitationSource = vi.fn(async () => null);
    await expect(f.service.inspect(f.sends[0].rawToken)).rejects.toMatchObject({ code: "INVITATION_UNAVAILABLE" });
    f.repository.findProcurementVendorInvitationSource = lookup;
    const accepting = createUserInvitationService({ repository: f.repository, audit: createAuditService(f.repository), mailer: f.mailer, clock: () => NOW, passwordHasher: async () => { await f.repository.updateUser("issuer", 1, { active: false, updatedAt: NOW.toISOString() }); return "hash"; } });
    await expect(accepting.accept({ rawToken: f.sends[0].rawToken, password: "StrongPassword!123" })).rejects.toMatchObject({ code: "INVITATION_UNAVAILABLE" });
    expect(await f.repository.findUserByEmail("vendor@example.test")).toBeNull();
  });
  it("explicit resend rotates exactly one token and rejects stale expectations", async () => {
    const f = fixture(); const first = await f.service.createForProcurement(authority, command); f.advance();
    const next = await f.service.createForProcurement(authority, { commandId: "manual-request-two", resend: true, invitationId: first.id, expectedInvitationVersion: first.version });
    expect(f.sends).toHaveLength(2); expect(next.id).toBe(first.id);
    expect((await f.repository.findUserInvitationById(next.id))?.generationReceipt).toMatchObject({ sourceIntentId: authority.sourceIntentId, commandId: "manual-request-two", tokenGeneration: 2 });
    await expect(f.service.createForProcurement(authority, { commandId: "manual-request-three", resend: true, invitationId: first.id, expectedInvitationVersion: first.version })).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    await expect(f.service.inspect(f.sends[0].rawToken)).rejects.toMatchObject({ code: "INVITATION_UNAVAILABLE" });
    await expect(f.service.inspect(f.sends[1].rawToken)).resolves.toMatchObject({ role: "vendor" });
  });
  it("disabled mail preflights without token, invitation or audit", async () => {
    const f = fixture(); const randomBytes = vi.fn();
    const service = createUserInvitationService({ repository: f.repository, audit: createAuditService(f.repository), mailer: { deliveryKind: "disabled" }, clock: () => NOW, randomBytes });
    await expect(service.createForProcurement(authority, command)).rejects.toMatchObject({ code: "INVITATION_DELIVERY_UNAVAILABLE" });
    expect(randomBytes).not.toHaveBeenCalled(); expect((await f.repository.pageAuditEvents({}, { limit: 10, offset: 0 })).total).toBe(0);
  });
  it("rejects recipient/role/source injection and unpaired version expectations", () => {
    const valid = { expectedVendorVersion: 1, invitationId: null, expectedInvitationVersion: null, idempotencyKey: "command-one" };
    expect(vendorInvitationCommandSchema.safeParse(valid).success).toBe(true);
    for (const field of ["email", "role", "authority", "vendorId"]) expect(vendorInvitationCommandSchema.safeParse({ ...valid, [field]: "injected" }).success).toBe(false);
    expect(vendorInvitationCommandSchema.safeParse({ ...valid, invitationId: "invitation" }).success).toBe(false);
    expect(vendorOrderAccessCommandSchema.safeParse({ ...valid, action: "send_invitation", expectedOrderVersion: 1, expectedOrderRevision: 1, expectedAccessVersion: null }).success).toBe(true);
  });
});


describe.each(["location", "languages"] as const)("Procurement invitation %s-only edits", profile => {
  const profileChange = (index: number) => profile === "location"
    ? { location: ["Bengaluru", "Chennai"][index]! }
    : { languagesKnown: index === 0 ? ["english" as const] : ["kannada" as const], preferredLanguage: "tamil" as const };
  it("preserves pending authority across location edits and still rejects a later account change", async () => {
    const f = fixture();
    const pending = await f.service.createForProcurement(authority, command);
    await f.repository.updateUser("issuer", 1, { ...profileChange(0), updatedAt: NOW.toISOString() });
    await f.repository.updateUser("issuer", 2, { ...profileChange(1), updatedAt: NOW.toISOString() });
    expect(await f.repository.findUserById("issuer")).toMatchObject({ version: 3, profileVersionOffset: 2 });
    await expect(f.service.inspect(f.sends[0].rawToken)).resolves.toMatchObject({ role: "vendor" });
    expect((await f.repository.pageUserInvitations({}, { limit: 10, offset: 0 }, NOW.toISOString())).items[0]?.currentLinkAvailable).toBe(true);
    f.advance();
    await f.service.createForProcurement(authority, { ...command, commandId: "location-resend", resend: true, invitationId: pending.id, expectedInvitationVersion: pending.version });
    await expect(f.service.inspect(f.sends[1].rawToken)).resolves.toMatchObject({ role: "vendor" });
    await f.repository.updateUser("issuer", 3, { active: false, updatedAt: NOW.toISOString() });
    await f.repository.updateUser("issuer", 4, { active: true, updatedAt: NOW.toISOString() });
    await expect(f.service.inspect(f.sends[1].rawToken)).rejects.toMatchObject({ code: "INVITATION_UNAVAILABLE" });
  });
});

describe("Deleted staff email reused by a vendor invitation", () => {
  async function oldStaff(f: ReturnType<typeof fixture>, deleted = true) {
    const user = await f.repository.createUser({ name: "Former Designer", email: authority.emailNormalized, role: "designer", passwordHash: "old-password-hash", active: false, managerId: "old-manager", authorizedClientIds: ["old-client"] });
    return deleted ? f.repository.deleteUser(user.id, user.version, { deletedAt: NOW.toISOString(), deletedById: "issuer" }) : user;
  }
  it("keeps the old identity until acceptance, then creates a separate vendor with no inherited authority", async () => {
    const f = fixture(); const old = await oldStaff(f);
    const first = await f.service.createForProcurement(authority, command);
    expect(first.currentLinkAvailable).toBe(true);
    expect(await f.repository.findUserByEmail(authority.emailNormalized)).toMatchObject({ id: old.id, deletedAt: old.deletedAt });
    f.advance();
    const resent = await f.service.createForProcurement(authority, { ...command, commandId: "reuse-resend", resend: true, invitationId: first.id, expectedInvitationVersion: first.version });
    expect(resent.currentLinkAvailable).toBe(true);
    await expect(f.service.inspect(f.sends[0].rawToken)).rejects.toMatchObject({ code: "INVITATION_UNAVAILABLE" });
    await expect(f.service.inspect(f.sends[1].rawToken)).resolves.toMatchObject({ role: "vendor" });
    await f.service.accept({ rawToken: f.sends[1].rawToken, password: "StrongPassword!123" });
    const current = await f.repository.findUserByEmail(authority.emailNormalized);
    expect(current).toMatchObject({ role: "vendor", vendorId: "v-one", active: true, managerId: null, authorizedClientIds: [], passwordHash: "hash" });
    expect(current!.id).not.toBe(old.id);
    const preserved = await f.repository.findUserById(old.id);
    expect(preserved).toMatchObject({ id: old.id, email: old.email, role: old.role, active: false, deletedAt: old.deletedAt, managerId: "old-manager", authorizedClientIds: ["old-client"], passwordHash: "old-password-hash", archivedEmailNormalized: authority.emailNormalized });
    expect(preserved!.sessionVersion).toBeGreaterThan(old.sessionVersion ?? 1);
    expect((await f.repository.pageAuditEvents({ entityId: current!.id }, { limit: 10, offset: 0 })).items.find(row => row.action === "user.invited_created")).toMatchObject({ actorId: current!.id, entityId: current!.id, newValues: { releasedDeletedUserId: old.id, userId: current!.id } });
    await expect(f.service.accept({ rawToken: f.sends[1].rawToken, password: "StrongPassword!123" })).rejects.toMatchObject({ code: "INVITATION_UNAVAILABLE" });
  });
  it("keeps inactive non-deleted accounts conflicting", async () => {
    const f = fixture(); const old = await oldStaff(f, false);
    await expect(f.service.createForProcurement(authority, command)).rejects.toMatchObject({ code: "ACCOUNT_EXISTS" });
    expect(await f.repository.findUserByEmail(authority.emailNormalized)).toMatchObject({ id: old.id });
    expect(f.sends).toHaveLength(0);
  });
  it("does not release the claim when mail is disabled or fails", async () => {
    const f = fixture(); const old = await oldStaff(f);
    const disabled = createUserInvitationService({ repository: f.repository, audit: createAuditService(f.repository), mailer: { deliveryKind: "disabled" }, clock: () => NOW });
    await expect(disabled.createForProcurement(authority, command)).rejects.toMatchObject({ code: "INVITATION_DELIVERY_UNAVAILABLE" });
    expect((await f.repository.pageUserInvitations({}, { limit: 10, offset: 0 }, NOW.toISOString())).total).toBe(0);
    f.mailer.sendInvitation.mockRejectedValueOnce(new Error("provider unavailable"));
    expect(await f.service.createForProcurement(authority, command)).toMatchObject({ deliveryStatus: "failed" });
    expect(await f.repository.findUserByEmail(authority.emailNormalized)).toMatchObject({ id: old.id, emailNormalized: authority.emailNormalized });
    expect((await f.repository.findUserById(old.id))?.archivedEmailNormalized).toBeUndefined();
  });
  it("rolls back the release and new identity when acceptance audit fails", async () => {
    const f = fixture(); const old = await oldStaff(f);
    await f.service.createForProcurement(authority, command);
    const audit = createAuditService(f.repository);
    const append = audit.append.bind(audit);
    audit.append = async (input, transaction) => { if (input.action === "user_invitation.accepted") throw new Error("forced acceptance failure"); return append(input, transaction); };
    const accepting = createUserInvitationService({ repository: f.repository, audit, mailer: f.mailer, clock: () => NOW, passwordHasher: async () => "hash" });
    await expect(accepting.accept({ rawToken: f.sends[0].rawToken, password: "StrongPassword!123" })).rejects.toThrow("forced acceptance failure");
    expect(await f.repository.findUserByEmail(authority.emailNormalized)).toMatchObject({ id: old.id, emailNormalized: authority.emailNormalized });
    expect((await f.repository.findUserById(old.id))?.archivedEmailNormalized).toBeUndefined();
    expect(await f.repository.findVendorBoundUsers("v-one")).toEqual([]);
    await f.service.accept({ rawToken: f.sends[0].rawToken, password: "StrongPassword!123" });
    expect(await f.repository.findUserByEmail(authority.emailNormalized)).toMatchObject({ role: "vendor" });
  });
  it("keeps the old password, session and reset token invalid after the new vendor accepts", async () => {
    const f = fixture(); const email = authority.emailNormalized;
    const oldPassword = "OldDesignerPassword!123"; const newPassword = "NewVendorPassword!123";
    const old = await f.repository.createUser({ name: "Old Designer", email, role: "designer", active: true, passwordHash: await bcrypt.hash(oldPassword, 4) });
    const auth = createAuthService(f.repository, { jwtSecret: "email-reuse-auth-test-secret-at-least-32-characters", jwtExpiresInSeconds: 900 });
    const context = { remoteAddress: "127.0.0.1" };
    const oldSession = await auth.login(email, oldPassword, context);
    const jobs: Array<() => Promise<void>> = []; let oldReset = "";
    const reset = createPasswordResetService({ repository: f.repository, audit: createAuditService(f.repository), clock: () => NOW,
      mailer: { deliveryKind: "local_test", sendResetLink: async input => { oldReset = input.rawToken; }, sendPasswordChanged: async () => undefined },
      dispatch: job => { jobs.push(job); }, passwordHasher: async password => bcrypt.hash(password, 4) });
    await reset.request(email); await jobs.shift()!();
    expect(oldReset).not.toBe("");
    await f.repository.deleteUser(old.id, old.version, { deletedAt: NOW.toISOString(), deletedById: "issuer" });
    await f.service.createForProcurement(authority, command);
    await expect(f.repository.createUser({ name: "Ordinary Signup", email, role: "client", passwordHash: "hash" })).rejects.toThrow();
    const accepting = createUserInvitationService({ repository: f.repository, audit: createAuditService(f.repository), mailer: f.mailer, clock: () => NOW, passwordHasher: password => bcrypt.hash(password, 4) });
    await accepting.accept({ rawToken: f.sends[0].rawToken, password: newPassword });
    await expect(auth.login(email, oldPassword, context)).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(auth.authenticate(oldSession.token, context)).rejects.toBeInstanceOf(InvalidTokenError);
    await expect(reset.inspect(oldReset)).rejects.toMatchObject({ code: "PASSWORD_RESET_UNAVAILABLE" });
    await expect(reset.complete({ rawToken: oldReset, password: "AnotherPassword!123" })).rejects.toMatchObject({ code: "PASSWORD_RESET_UNAVAILABLE" });
    const fresh = await auth.login(email, newPassword, context);
    expect(fresh.user).toMatchObject({ role: "vendor" });
    expect(fresh.user.id).not.toBe(old.id);
  });
  it("does not permit reuse for a non-vendor invitation", async () => {
    const f = fixture(); await oldStaff(f);
    const admin = await f.repository.createUser({ name: "Admin", email: "reuse-admin@example.test", passwordHash: "hash", role: "super_admin", active: true });
    await expect(f.service.create(admin, { name: "New Staff", email: authority.emailNormalized, role: "designer", mobile: "+919000000000" })).rejects.toMatchObject({ code: "ACCOUNT_EXISTS" });
    expect(f.sends).toHaveLength(0);
  });
});
