import { ApiError } from "../middleware/errors.js";

export const SUPER_ADMIN_SEATS = [1, 2, 3] as const;
export interface SuperAdminSeatUsage { active: number; reserved: number; limit: 3 }
export interface SuperAdminSeatLedger { occupied: (number | null)[]; reserved: number }

export function seatUsage(ledger: SuperAdminSeatLedger): SuperAdminSeatUsage {
  return { active: ledger.occupied.length, reserved: ledger.reserved, limit: SUPER_ADMIN_SEATS.length };
}

export function availableSuperAdminSeat(ledger: SuperAdminSeatLedger): number {
  const slot = SUPER_ADMIN_SEATS.find(seat => !ledger.occupied.includes(seat));
  if (!slot || ledger.occupied.length + ledger.reserved >= SUPER_ADMIN_SEATS.length) {
    throw new ApiError(409, "SUPER_ADMIN_CAPACITY_REACHED", "All three Super Admin seats are active or reserved.");
  }
  return slot;
}

export function requireRemainingSuperAdmin(active: number) {
  if (active <= 1) throw new ApiError(409, "LAST_SUPER_ADMIN_REQUIRED", "At least one active Super Admin is required.");
}
