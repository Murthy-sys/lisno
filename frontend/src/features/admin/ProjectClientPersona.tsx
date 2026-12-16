import { useId, type ReactNode } from "react";

import {
  isProjectCalendarDate,
  PROJECT_CATEGORY_OPTIONS,
  PROJECT_LANGUAGE_OPTIONS
} from "../../../../shared/projects/projectInitiation";
import type { AdminProjectSummary } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { LeadFloorPlanViewButton } from "../leads/LeadSiteScopeSection";
import {
  capturedText, formatCalendarDate, formatCarpetArea, formatFileSize, leadBudgetLabel, leadTemperatureLabel, roomsInScopeLabel
} from "../leads/leadSiteScopePresentation";

const missing = "Not captured";
const calendarDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
});

function captured(value: string | null | undefined) {
  return typeof value === "string" && value.trim() ? value : missing;
}

function languageLabel(value: string | null | undefined) {
  return PROJECT_LANGUAGE_OPTIONS.find(option => option.value === value)?.label ?? missing;
}

function closureDate(value: string | null | undefined): ReactNode {
  if (typeof value !== "string" || !isProjectCalendarDate(value)) return missing;
  return <time dateTime={value}>{calendarDate.format(new Date(`${value}T00:00:00.000Z`))}</time>;
}

export function ProjectClientPersona({ project }: { project: AdminProjectSummary }) {
  const headingId = useId();
  const { authorization } = useAuth();
  const possession = formatCalendarDate(project.possessionDate);
  const floorPlan = project.floorPlan ?? null;
  // The file is opened through the lead it belongs to, and only by a reader allowed to open it.
  const floorPlanLeadId = floorPlan && project.lead?.id && hasFrontendPermission(authorization, "estimation.lead_floor_plan.read")
    ? project.lead.id : null;
  const languages = Array.isArray(project.languagesKnown) && project.languagesKnown.length
    ? project.languagesKnown.map(languageLabel).join(", ") : missing;
  const fields: Array<[string, ReactNode]> = [
    ["Client name", captured(project.client.name)],
    ["Email", captured(project.client.email)],
    ["Mobile", captured(project.client.mobile)],
    ["Native place", captured(project.nativePlace)],
    ["Preferred language", languageLabel(project.preferredLanguage)],
    ["Languages known", languages],
    ["Purpose", PROJECT_CATEGORY_OPTIONS.find(option => option.value === project.category)?.label ?? missing],
    // The band when one was chosen; otherwise the text entered before bands existed.
    ["Budget", leadBudgetLabel({ budgetBand: project.budgetBand, tentativeBudget: project.tentativeBudget }) ?? missing],
    ["Tentative closure date", closureDate(project.closureTentativeDate)],
    ["Lead temperature", leadTemperatureLabel(project.leadTemperature) ?? missing],
    ["Site address", capturedText(project.siteAddress) ?? missing],
    ["Builder / project", capturedText(project.builder) ?? missing],
    ["Carpet area", formatCarpetArea(project.areaSqft) ?? missing],
    ["Possession / key date", possession && project.possessionDate ? <time dateTime={project.possessionDate}>{possession}</time> : missing],
    ["Rooms in scope", roomsInScopeLabel(project.roomsInScope) ?? missing],
    ["Decision makers", capturedText(project.decisionMakers) ?? missing],
    ["Referred by", capturedText(project.referredByName) ?? missing],
    ["Floor plan", floorPlan ? <>
      <span>{floorPlan.fileName}</span> <small>{formatFileSize(floorPlan.sizeBytes)}</small>
      {floorPlanLeadId ? <LeadFloorPlanViewButton leadId={floorPlanLeadId} floorPlan={floorPlan} /> : null}
    </> : missing]
  ];

  return <section className="admin-project-simple__section" aria-labelledby={headingId}>
    <h2 id={headingId}>Client persona</h2>
    <dl className="admin-project-simple__facts">
      {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </section>;
}
