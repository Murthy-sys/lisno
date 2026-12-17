import type { Role } from "../api/types";

const roleHomePaths: Record<Role, string> = {
  super_admin: "/admin/dashboard",
  admin: "/admin/projects",
  designer: "/designer",
  procurement: "/home",
  program_manager: "/access-denied",
  vendor: "/vendor",
  finance_head: "/home",
  site_manager: "/execution",
  worker_electrician: "/home",
  worker_plumber: "/home",
  worker_carpenter: "/home",
  worker_painter: "/home",
  worker_civil: "/home",
  worker_other: "/home",
  design_manager: "/manager",
  design_head: "/head",
  estimator_sales: "/estimator-sales",
  client: "/client"
};

export function roleHomePath(role: Role): string {
  return roleHomePaths[role];
}

const returnPathOrigin = "https://lisno.local";

function hasEncodedTraversal(pathname: string): boolean {
  if (/%(?![0-9a-f]{2})/i.test(pathname)) return true;

  let decoded = pathname;
  for (let depth = 0; depth < 8 && /%[0-9a-f]{2}/i.test(decoded); depth += 1) {
    decoded = decodeURIComponent(decoded);
  }

  if (/%[0-9a-f]{2}/i.test(decoded) || decoded.includes("\\")) return true;
  return decoded.split("/").some((segment) => segment === "." || segment === "..");
}

export function safeReturnPath(
  role: Role,
  candidate?: string | null
): string {
  const home = roleHomePath(role);
  if (
    !candidate ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\")
  ) {
    return home;
  }

  try {
    decodeURI(candidate);
    const rawPathname = candidate.split(/[?#]/u, 1)[0] ?? candidate;
    if (hasEncodedTraversal(rawPathname)) return home;

    const parsed = new URL(candidate, returnPathOrigin);
    const canReturnToProjectMessages = parsed.pathname === "/project-messages" ||
      /^\/projects\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}\/messages$/u.test(parsed.pathname);
    const canReturnToRoleHome =
      parsed.pathname === home || (role !== "site_manager" && parsed.pathname.startsWith(`${home}/`));
    const canReturnToExecution = ["super_admin", "site_manager", "procurement"].includes(role) &&
      (parsed.pathname === "/execution" || /^\/projects\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}\/execution$/u.test(parsed.pathname));
    const canReturnToPMEstimate = role === "site_manager" && /^\/projects\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}\/estimations$/u.test(parsed.pathname);
    const canReturnToProjectManager = role === "site_manager" && ["/home", "/project-manager/leaderboard", "/project-manager/bonus", "/work-order-approvals", "/access-requests/mine"].includes(parsed.pathname);
    const canReturnToClientResponses =
      (role === "admin" || role === "super_admin") &&
      (parsed.pathname === "/admin/client-responses" ||
        parsed.pathname.startsWith("/admin/client-responses/"));
    const canReturnToDesignApprovals =
      (role === "admin" || role === "super_admin") &&
      parsed.pathname === "/admin/design-approvals";
    const canReturnToSalesBenchmarks =
      (role === "admin" || role === "super_admin") &&
      parsed.pathname === "/admin/sales-benchmarks" ||
      (role === "super_admin" && ["/admin/sales-performance", "/admin/case-studies"].includes(parsed.pathname));
    const canReturnToSuperAdminProjects =
      role === "super_admin" &&
      (parsed.pathname === "/admin/projects" ||
        parsed.pathname.startsWith("/admin/projects/"));
    const canReturnToSuperAdminUsers =
      role === "super_admin" && parsed.pathname === "/admin/users";
    const canReturnToSuperAdminAccessRequests =
      role === "super_admin" && parsed.pathname === "/admin/access-requests";
    const canReturnToSuperAdminFinance =
      role === "super_admin" &&
      (parsed.pathname === "/finance" || parsed.pathname.startsWith("/finance/projects/"));
    const canReturnToKnowledgeConfiguration =
      role === "super_admin" &&
      (parsed.pathname === "/admin/configuration/estimation" ||
        parsed.pathname.startsWith("/admin/configuration/estimation/"));
    const canReturnToProcurement =
      ((role === "admin" || role === "super_admin") && parsed.pathname === "/admin/procurement") ||
      (role === "super_admin" && (/^\/admin\/procurement\/projects\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}\/lifecycle$/u.test(parsed.pathname) || parsed.pathname === "/admin/project-completion" || parsed.pathname === "/admin/procurement/material-configuration" || parsed.pathname === "/admin/procurement/vendors" || /^\/admin\/procurement\/vendors\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(parsed.pathname))) ||
      (role === "procurement" && (parsed.pathname === "/procurement" ||
        parsed.pathname === "/procurement/material-configuration" ||
        parsed.pathname === "/procurement/vendors" ||
        parsed.pathname === "/procurement/requests" ||
        /^\/procurement\/vendors\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(parsed.pathname) ||
        /^\/procurement\/projects\/[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(parsed.pathname)));
    if (
      parsed.origin !== returnPathOrigin ||
      hasEncodedTraversal(parsed.pathname) ||
      (!canReturnToRoleHome &&
        !canReturnToExecution &&
        !canReturnToProjectManager &&
        !canReturnToPMEstimate &&
        !canReturnToProjectMessages &&
        !canReturnToClientResponses &&
        !canReturnToDesignApprovals &&
        !canReturnToSalesBenchmarks &&
        !canReturnToSuperAdminProjects &&
        !canReturnToSuperAdminUsers &&
        !canReturnToSuperAdminAccessRequests &&
        !canReturnToSuperAdminFinance &&
        !canReturnToKnowledgeConfiguration &&
        !canReturnToProcurement)
    ) {
      return home;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return home;
  }
}
