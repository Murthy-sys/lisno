import type { ReactNode } from "react";

export type VendorExecutionIconName = "package" | "refresh" | "layers" | "clock" | "check" | "calendar" | "search" | "location" | "pending" | "chevron" | "payment" | "coins" | "person" | "building" | "eye";
const paths: Record<VendorExecutionIconName, ReactNode> = {
  package: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="M3 8v10l9 5 9-5V8M12 13v10M7.5 5.5l9 5M8 10.8l8-4.4" /></>,
  refresh: <><path d="M20 7V2m0 5h-5M4 17v5m0-5h5" /><path d="M20 7a9 9 0 0 0-15.4-2M4 17a9 9 0 0 0 15.4 2" /></>,
  layers: <><path d="m12 3 10 5-10 5L2 8l10-5ZM3 13l9 5 9-5M3 18l9 5 9-5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 6v6h4" /></>,
  check: <path d="m4 12 5 5L20 6" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 2v6M17 2v6M3 10h18" /></>,
  search: <><circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 6 6" /></>,
  location: <><path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  pending: <><path d="M12 3a9 9 0 0 1 0 18" /><path d="M7.5 4.2A9 9 0 0 0 3 12c0 2.3.9 4.4 2.3 6" strokeDasharray="2 3" /></>,
  payment: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M6 16h3M16 16h2" /></>,
  coins: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v12c0 4 16 4 16 0V5M4 11c0 4 16 4 16 0" /></>,
  person: <><circle cx="12" cy="7" r="4" /><path d="M4 22v-3a8 8 0 0 1 16 0v3" /></>,
  building: <><path d="M4 23V3h11v20M15 10h5v13M2 23h20M8 7h3M8 11h3M8 15h3M8 19h3" /></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  chevron: <path d="m5 9 7 7 7-7" />
};

/** Decorative icons follow the supplied vendor execution reference. */
export function VendorExecutionIcon({ name, className }: { name: VendorExecutionIconName; className?: string }) {
  return <svg className={["vendor-reference__icon", className].filter(Boolean).join(" ")} viewBox="0 0 24 26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
