import { useId, type ReactNode } from "react";

export function ExistingFurnitureDisclosure({ children, clientLayout = false, needsReview = false }: { children: ReactNode; clientLayout?: boolean; needsReview?: boolean }) {
  const id = useId();
  return <details className={`ui-expansion-panel workflow-progress__stage-information${clientLayout ? " existing-furniture-disclosure--client" : ""}`}>
    <summary className="ui-expansion-trigger" aria-labelledby={clientLayout ? `${id}-title` : undefined} aria-describedby={clientLayout ? `${id}-description` : undefined}>
      {clientLayout ? <>
        <span className="existing-furniture-disclosure__icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12V9a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M5 18l-1 2m15-2 1 2M5 12a2 2 0 0 0-3 2v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a2 2 0 0 0-4 0v1H6v-1a2 2 0 0 0-1-2Z" />
        </svg></span>
        <span><strong id={`${id}-title`}>Existing furniture</strong><span id={`${id}-description`}>{needsReview ? "Review existing furniture for your revised estimate" : "Tell us if you already have furniture in the space"}</span></span>
      </> : "Existing furniture"}
    </summary>
    {children}
  </details>;
}
