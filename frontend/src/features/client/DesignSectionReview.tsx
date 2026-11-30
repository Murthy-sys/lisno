import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Image, X } from "lucide-react";

import { ApiError } from "../../api/client";
import type { DesignSectionReviewData, DesignSectionReviewItem } from "../../api/types";
import { ProtectedImage } from "../../components/design/ProtectedImage";
import { SectionReviewCard } from "../../components/design/SectionReviewCard";
import { Dialog } from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Textarea } from "../../components/ui/Field";
import { clientKeys, decideDesignSection, getDesignSectionReview } from "./clientApi";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";
import "./clientWorkflow.css";

export function DesignSectionReview({ projectId, mode, hideWhenEmpty = false, collapsible = false }: { projectId: string; mode: "client" | "read-only"; hideWhenEmpty?: boolean; collapsible?: boolean }) {
  const queryClient = useQueryClient();
  const review = useQuery({
    queryKey: clientKeys.designSections(projectId),
    queryFn: () => getDesignSectionReview(projectId),
    enabled: Boolean(projectId)
  });
  const [choice, setChoice] = useState<{ section: DesignSectionReviewItem; decision: "approved" | "rejected" }>();
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState("");
  const [sourceImageUrl, setSourceImageUrl] = useState<string>();
  const [sourcePreviewOpen, setSourcePreviewOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>();
  const [announcement, setAnnouncement] = useState({ sequence: 0, message: "" });
  const [expanded, setExpanded] = useState(false);
  const reviewClassName = `design-review design-review--${mode === "client" ? "client" : "read-only"}`;
  const sections = review.data?.sections ?? [];
  const preferredSection =
    sections.find((section) => section.id === activeSectionId) ??
    sections.find((section) => section.revision.reviewStatus === "submitted") ??
    sections[0];
  const activeIndex = preferredSection
    ? sections.findIndex((section) => section.id === preferredSection.id)
    : -1;

  useEffect(() => {
    if (activeSectionId !== preferredSection?.id) setActiveSectionId(preferredSection?.id);
  }, [activeSectionId, preferredSection?.id]);

  const announce = (message: string) => {
    setAnnouncement((current) => ({
      sequence: current.sequence + 1,
      message
    }));
  };
  const showSection = (section: DesignSectionReviewItem | undefined) => {
    if (!section || mutation.isPending) return;
    setActiveSectionId(section.id);
    announce(`Now showing ${section.label}.`);
  };

  const mutation = useMutation({
    mutationFn: ({ section, decision, comment: value }: { section: DesignSectionReviewItem; decision: "approved" | "rejected"; comment?: string }) =>
      decideDesignSection(section.revision.id, section.revision.revisionNumber, decision, value),
    onMutate: ({ section }) => ({ decidedSectionId: section.id }),
    onSuccess: async (result, variables, context) => {
      void queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all });
      const queryKey = clientKeys.designSections(projectId);
      queryClient.setQueryData<DesignSectionReviewData>(queryKey, (current) => {
        if (!current) return current;
        return {
          ...current,
          progress: result.progress,
          sections: current.sections.map((section) =>
            section.id === context.decidedSectionId
              ? {
                  ...section,
                  revision: result.revision,
                  history: section.history.map((item) =>
                    item.id === result.revision.id ? result.revision : item
                  )
                }
              : section
          )
        };
      });
      try {
        await queryClient.refetchQueries(
          { queryKey, type: "active" },
          { throwOnError: true }
        );
      } catch {
        // The mutation response already made the affected cached revision authoritative.
      }
      const refreshed = queryClient.getQueryData<DesignSectionReviewData>(queryKey);
      const nextSubmittedSection = refreshed?.sections.find((section) =>
        section.id !== context.decidedSectionId && section.revision.reviewStatus === "submitted");
      const decidedSection = refreshed?.sections.find((section) =>
        section.id === context.decidedSectionId);
      const nextActiveSection =
        nextSubmittedSection ?? decidedSection ?? refreshed?.sections[0] ?? variables.section;
      setChoice(undefined);
      setComment("");
      setCommentError("");
      setActiveSectionId(nextActiveSection.id);
      if (nextSubmittedSection) {
        announce(`Review saved. Now showing ${nextSubmittedSection.label}, the next plan awaiting review.`);
      } else {
        announce(`Review saved. Review complete. Now showing ${nextActiveSection.label}.`);
      }
    }
  });

  if (review.isPending) return hideWhenEmpty ? null : <section className={reviewClassName}><h2>Design review</h2><p>Loading design sections…</p></section>;
  if (review.isError && !review.data) return hideWhenEmpty ? <div className="client-project-secondary-state" role="status"><p>Design reviews could not be loaded.</p><button className="secondary-button" type="button" disabled={review.isFetching} onClick={() => void review.refetch()}>Retry design reviews</button></div> : <section className={reviewClassName}><h2>Design review</h2><p role="alert">We couldn't load the design review.</p><button type="button" onClick={() => void review.refetch()}>Try again</button></section>;
  if (hideWhenEmpty && sections.length === 0) return null;

  const { progress } = review.data;
  const projectSource = sections.reduce<DesignSectionReviewItem | undefined>((current, section) => {
    if (!section.sourcePageUrl || (current && current.versionNumber >= section.versionNumber)) return current;
    return section;
  }, undefined);
  const submitRejection = () => {
    if (!choice) return;
    if (!comment.trim()) {
      setCommentError("Explain what the designer should modify.");
      return;
    }
    setCommentError("");
    mutation.mutate({ section: choice.section, decision: "rejected", comment: comment.trim() });
  };
  const content = (
    <section className={reviewClassName} aria-labelledby={`design-review-${projectId}`}>
      <header>
        <div><p className="eyebrow">{mode === "client" ? "Client decisions" : "Read-only inspection"}</p><h2 id={`design-review-${projectId}`}>Design review</h2></div>
        {projectSource ? <button
          type="button"
          className="design-review__source-trigger"
          aria-label="View source image"
          disabled={!sourceImageUrl}
          onClick={() => setSourcePreviewOpen(true)}
        >
          <ProtectedImage
            source={projectSource.sourcePageUrl}
            alt=""
            className="design-review__source-thumbnail"
            onSourceChange={setSourceImageUrl}
          />
          <span><Image aria-hidden="true" size={18} />View source image</span>
        </button> : null}
      </header>
      <div className="design-review__progress" role="group" aria-label={`${progress.approved} approved, ${progress.rejected} rejected, ${progress.awaitingReview} awaiting review, ${progress.total} total`}>
        <div className="design-review__stat design-review__stat--approved"><strong>{progress.approved}</strong><span>Approved</span></div>
        <div className="design-review__stat design-review__stat--rejected"><strong>{progress.rejected}</strong><span>Rejected</span></div>
        <div className="design-review__stat design-review__stat--awaiting"><strong>{progress.awaitingReview}</strong><span>Awaiting review</span></div>
        <div className="design-review__stat design-review__stat--total"><strong>{progress.total}</strong><span>Total</span></div>
      </div>
      <p className="design-review__announcement" role="status" aria-label="Design review updates" aria-live="polite">
        <span key={announcement.sequence}>{announcement.message}</span>
      </p>
      {sections.length > 0 && progress.awaitingReview === 0 ? (
        <section className="design-review__complete" aria-labelledby={`design-review-complete-${projectId}`}>
          <h3 id={`design-review-complete-${projectId}`}>Review complete</h3>
          <p>All current plans have a decision.</p>
        </section>
      ) : null}
      {sections.length === 0 ? (
        <section className="design-review__empty" aria-labelledby={`design-review-empty-${projectId}`}>
          <h3 id={`design-review-empty-${projectId}`}>No plans ready for review</h3>
          <p>No submitted design sections are awaiting review.</p>
        </section>
      ) : null}
      {preferredSection ? (
        <SectionReviewCard
          section={preferredSection}
          mode={mode}
          busy={mutation.isPending}
          position={activeIndex + 1}
          total={sections.length}
          previousLabel={activeIndex > 0 ? sections[activeIndex - 1]?.label : undefined}
          nextLabel={activeIndex < sections.length - 1 ? sections[activeIndex + 1]?.label : undefined}
          onPrevious={() => showSection(sections[activeIndex - 1])}
          onNext={() => showSection(sections[activeIndex + 1])}
          onApprove={() => { mutation.reset(); setChoice({ section: preferredSection, decision: "approved" }); }}
          onReject={() => { mutation.reset(); setComment(""); setCommentError(""); setChoice({ section: preferredSection, decision: "rejected" }); }}
        />
      ) : null}
      {choice?.decision === "approved" ? (
        <Dialog title={`Approve ${choice.section.label}?`} description="This section revision will be locked after approval." busy={mutation.isPending} onClose={() => setChoice(undefined)}>
          {mutation.isError ? <div className="ui-dialog__body"><p role="alert">{errorMessage(mutation.error)}</p></div> : null}
          <div className="modal__actions ui-dialog__actions">
            <button type="button" className="ui-button ui-button--primary" onClick={() => mutation.mutate({ section: choice.section, decision: "approved" })} disabled={mutation.isPending}>Confirm approval</button>
            <button type="button" className="secondary-button ui-button ui-button--secondary" onClick={() => setChoice(undefined)} disabled={mutation.isPending}>Cancel</button>
          </div>
        </Dialog>
      ) : null}
      {choice?.decision === "rejected" ? <RejectionDialog
        section={choice.section}
        comment={comment}
        error={commentError}
        requestError={mutation.isError ? errorMessage(mutation.error) : ""}
        busy={mutation.isPending}
        onComment={(value) => { setComment(value); if (value.trim()) setCommentError(""); }}
        onSubmit={submitRejection}
        onClose={() => setChoice(undefined)}
      /> : null}
      {sourcePreviewOpen && sourceImageUrl ? <Dialog title="Project source image" eyebrow="Project source" onClose={() => setSourcePreviewOpen(false)}>
        <div className="design-review__source-modal">
          <div className="ui-dialog__body">
            <img className="design-review__source-modal-image" src={sourceImageUrl} alt="Project source image" />
          </div>
          <div className="design-review__source-modal-actions ui-dialog__actions">
            <button type="button" className="button button--close ui-button ui-button--secondary" onClick={() => setSourcePreviewOpen(false)}>
              <X aria-hidden="true" size={18} />
              Close preview
            </button>
          </div>
        </div>
      </Dialog> : null}
    </section>
  );
  return collapsible ? <details className="ui-expansion-panel client-project-disclosure" onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary className="ui-expansion-trigger">Design review <span>{progress.awaitingReview ? `${progress.awaitingReview} awaiting review` : `${sections.length} reviewed ${sections.length === 1 ? "plan" : "plans"}`}</span></summary>
    {expanded ? content : null}
  </details> : content;
}

function RejectionDialog({ section, comment, error, requestError, busy, onComment, onSubmit, onClose }: {
  section: DesignSectionReviewItem; comment: string; error: string; requestError: string; busy: boolean;
  onComment: (value: string) => void; onSubmit: () => void; onClose: () => void;
}) {
  return <ContextPanel
    title={`Request changes for ${section.label}`}
    description="Tell the designer exactly what needs modification."
    metadata={<span>Revision {section.revision.revisionNumber}</span>}
    dirty={Boolean(comment)}
    busy={busy}
    onClose={onClose}
    footer={({ requestClose }) => <>
      <Button onClick={onSubmit} disabled={busy}>Send request</Button>
      <Button variant="destructive-outline" onClick={requestClose} disabled={busy}>Cancel</Button>
    </>}
  >
    <Field id={`reject-${section.id}`} label="Modification comment" hint={`${comment.length}/1000 characters`} error={error} required>
      {(controlProps) => <Textarea {...controlProps} data-dialog-initial-focus value={comment} onChange={(event) => onComment(event.target.value)} maxLength={1000} rows={6} disabled={busy} />}
    </Field>
    {requestError ? <p role="alert">{requestError}</p> : null}
  </ContextPanel>;
}

function errorMessage(error: Error) {
  return error instanceof ApiError ? error.message : "The decision could not be saved. Please try again.";
}
