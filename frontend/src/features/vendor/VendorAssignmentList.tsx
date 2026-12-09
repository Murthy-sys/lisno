import type { ReactNode } from "react";
import { ProjectId } from "../../components/projects/ProjectId";
import { Button } from "../../components/ui/Button";
import type { ExecutionWork } from "../execution/executionApi";
import { ExecutionPriorityDeadlineSummary } from "../execution/ExecutionPriorityDeadlineSummary";
import { executionDate, executionTime } from "../execution/executionPresentation";
import { currentVendorReport, vendorWorkflowPresentation } from "./vendorWorkflowPresentation";
import { VendorExecutionIcon } from "./VendorExecutionIcon";
import "./vendorWork.css";

interface VendorAssignmentListProps {
  items: ExecutionWork[];
  offset?: number;
  showProjectFacts?: boolean;
  onOpen: (assignmentId: string) => void;
}

function AssignmentCell({ label, name, children }: { label: string; name: string; children: ReactNode }) {
  return <td role="cell" className={`vendor-assignments__${name}`} data-label={label}>
    <span className="vendor-assignments__label" aria-hidden="true">{label}</span>
    <div className="vendor-assignments__value">{children}</div>
  </td>;
}

function VendorAssignmentRow({ work, number, showProjectFacts, onOpen }: { work: ExecutionWork; number: number; showProjectFacts?: boolean; onOpen: (assignmentId: string) => void }) {
  const workflow = vendorWorkflowPresentation(work);
  const report = currentVendorReport(work);
  const context = [work.itemName, work.orderNumber, work.roomName || work.vendorName, work.projectName, work.projectNumber].filter(Boolean).join(", ");
  const canReport = work.sourceAvailable && work.tracking === "tracked" && Boolean(work.schedule) && !work.hold && work.allowedActions.includes("report");
  const actionLabel = canReport ? "Update Work" : workflow.primaryAction?.label === "Acknowledge work" ? "Acknowledge Work" : workflow.primaryAction?.label ?? "View Work";
  const stageLabel = work.status === "site_verified" ? "Site Settled" : work.status === "assigned" && work.tracking === "tracked" ? "Awaiting Acknowledgement" : workflow.stageLabel;
  const isView = !canReport && !workflow.primaryAction;
  const dueDate = work.schedule?.finishDate ?? work.proposedSchedule?.finishDate;
  const holdReason = work.hold?.reason ?? (work.status === "blocked" ? report?.reason : null);

  return <tr role="row" className="vendor-assignments__row">
    <AssignmentCell label="#" name="number">{number}</AssignmentCell>
    <AssignmentCell label="Work (Main Line)" name="scope">
      <strong>{work.itemName}</strong>
      <small>{work.projectName}{work.roomName ? ` · ${work.roomName}` : ""}</small>
      <small><ProjectId projectNumber={work.projectNumber} /></small>
      {showProjectFacts ? <small>Order: {work.orderNumber}</small> : null}
    </AssignmentCell>
    <AssignmentCell label="Location / Scope" name="location"><span className="vendor-reference__location"><VendorExecutionIcon name="location" />{work.roomName || work.description || "Not specified"}</span></AssignmentCell>
    <AssignmentCell label="Execution Status" name="status">
      <span className="execution__status" data-status={work.status}><VendorExecutionIcon name={["site_verified", "client_approved"].includes(work.status) ? "check" : ["in_progress", "not_started"].includes(work.status) ? "clock" : "pending"} />{stageLabel}</span>
      {showProjectFacts ? <small>Reported progress: {work.progress}%</small> : null}
      {workflow.reviewLabel ? <small className="vendor-assignments__review">{workflow.reviewLabel}</small> : null}
      {holdReason ? <p className="vendor-assignments__note">Reason: {holdReason}</p> : null}
      {work.status === "blocked" && report?.nextAction ? <small>Next action: {report.nextAction}</small> : null}
    </AssignmentCell>
    <AssignmentCell label="Due Date" name="due">
      <span className="vendor-reference__date"><VendorExecutionIcon name="calendar" />{dueDate ? executionDate(dueDate) : "Not Confirmed"}</span>
      {!work.schedule && work.proposedSchedule ? <small className="vendor-reference__date-note">(Scheduled, not confirmed)</small> : null}
      <ExecutionPriorityDeadlineSummary deadline={work.priorityDeadline} />
      {work.flags.includes("overdue") ? <small className="vendor-assignments__notice">Work overdue</small> : null}
      {work.schedule && work.proposedSchedule ? <small>Proposed finish: {executionDate(work.proposedSchedule.finishDate)} · Awaiting confirmation</small> : null}
      {work.daily.dueAt ? <small className="vendor-assignments__deadline" data-state={work.daily.state}>{work.daily.state === "missing" ? "Update overdue" : "Update due"} {executionTime(work.daily.dueAt, work.timezone)} ({work.timezone})</small> : null}
      {work.hold ? <small>Hold review: {executionDate(work.hold.reviewDate)}</small> : null}
    </AssignmentCell>
    <AssignmentCell label="Action" name="open">
      <Button className={isView ? "vendor-reference__view" : "vendor-reference__primary"} size="compact" variant={isView ? "secondary" : "primary"} onClick={() => onOpen(work.id)} aria-label={`${actionLabel}: ${context}`}>{actionLabel}</Button>
    </AssignmentCell>
  </tr>;
}

export function VendorAssignmentList({ items, offset = 0, showProjectFacts = false, onOpen }: VendorAssignmentListProps) {
  return <div className="execution__table-wrap vendor-assignments" role="region" aria-label="Main Line assignments" tabIndex={0}>
    <table className="execution__table vendor-assignments__table" role="table" aria-label="Vendor assignments">
      <thead role="rowgroup"><tr role="row">
        <th scope="col" role="columnheader">#</th>
        <th scope="col" role="columnheader">Work (Main Line)</th>
        <th scope="col" role="columnheader">Location / Scope</th>
        <th scope="col" role="columnheader">Execution Status</th>
        <th scope="col" role="columnheader">Due Date</th>
        <th scope="col" role="columnheader">Action</th>
      </tr></thead>
      <tbody role="rowgroup">{items.map((work, index) => <VendorAssignmentRow key={work.id} work={work} number={offset + index + 1} showProjectFacts={showProjectFacts} onOpen={onOpen} />)}</tbody>
    </table>
  </div>;
}
