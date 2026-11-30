import { useEffect, useId, useState, type ReactNode } from "react";

const phases = {
  Estimation: {
    key: "estimation",
    subtitle: "Review your quotation and pricing",
    icon: <><rect x="4.5" y="2.5" width="15" height="19" rx="1.5" /><path d="M5 9h14M9.5 9.5v11M14.5 9.5v11M5 13h14M5 17h9" /></>
  },
  "Design flow": {
    key: "design",
    subtitle: "Review designs and material selections",
    icon: <><rect x="9" y="3" width="6" height="5" rx="1" /><path d="M12 8v4M5 16v-4h14v4" /><rect x="2.5" y="16" width="5" height="5" rx="1" /><rect x="16.5" y="16" width="5" height="5" rx="1" /></>
  },
  Execution: {
    key: "execution",
    subtitle: "Follow work progress and delivery",
    icon: <><path d="M8 15c1-6 6-11 13-12 0 7-5 13-11 14l-2-2ZM8.5 11l-4 1-2 4 5-1m6 1-1 4-4 2 1-5M5 18l-2 3" /><circle cx="16" cy="8" r="1.5" /></>
  }
} as const;

/** Keep the children mounted when collapsed so in-progress reviews retain their inputs. */
export function ClientProjectPhasePanel({ title, enabled, initiallyOpen = false, revealKey, children }: {
  title: keyof typeof phases;
  enabled: boolean;
  initiallyOpen?: boolean;
  revealKey?: string;
  children: ReactNode;
}) {
  const id = useId();
  const phase = phases[title];
  const [chosenOpen, setChosenOpen] = useState<boolean | null>(null);
  useEffect(() => { if (revealKey) setChosenOpen(true); }, [revealKey]);
  const open = chosenOpen ?? initiallyOpen;

  return (
    <section
      className={enabled ? "ui-expansion-panel client-project-phase" : "client-project-phase--pending"}
      data-phase={phase.key}
      aria-labelledby={enabled ? `${id}-title` : undefined}
    >
      <h2 hidden={!enabled}>
        <button
          className="ui-expansion-trigger"
          type="button"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-description`}
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={() => setChosenOpen(!open)}
        >
          <span className="client-phase-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false">
              {phase.icon}
            </svg>
          </span>
          <span className="client-phase-copy">
            <span className="client-phase-title" id={`${id}-title`}>{title}</span>
            <span className="client-phase-subtitle" id={`${id}-description`}>{phase.subtitle}</span>
          </span>
        </button>
      </h2>
      <div id={`${id}-content`} hidden={enabled && !open}>{children}</div>
    </section>
  );
}
