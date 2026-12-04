import { Link } from "react-router-dom";
import type { DesignWorkflowStage } from "./projectWorkflowApi";
import "./spacePlanningCompletion.css";

const reviewLabels = {
  draft: "Prepare layouts for Client review",
  awaiting_designer_renders: "Create and submit renders",
  draft_renders: "Create and submit renders",
  awaiting_client_layout_review: "Awaiting Client layout review",
  awaiting_client_render_approval: "Awaiting Client render review",
  changes_requested: "Design changes requested",
  approved: "Render review complete"
};

export function SpacePlanningCompletion({ stage, reviewHref }: {
  stage: DesignWorkflowStage;
  reviewHref?: string;
}) {
  const source = stage.operational?.spacePlanning;
  if (!source || stage.type !== "space_planning_tentative_look_feel") return null;
  const status = source.reviewStatus;
  const label = status ? reviewLabels[status] : source.completedAt ? "Space planning completed" : "Design review status unavailable";
  return <div role="group" className="space-planning-completion" aria-label="Space planning completion">
    <div className="space-planning-completion__summary">
      <p role="status">
        <strong>{label}</strong>
        {source.completedAt && status ? <span>Space planning completed</span> : null}
      </p>
      {reviewHref && (status === "awaiting_client_render_approval" || status === "awaiting_client_layout_review")
        ? <Link className="space-planning-completion__review" to={reviewHref}>{status === "awaiting_client_layout_review" ? "Review layouts" : "Review renders"}</Link>
        : null}
    </div>
  </div>;
}
