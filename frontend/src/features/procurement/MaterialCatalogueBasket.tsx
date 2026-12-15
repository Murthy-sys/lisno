import { useState, type ReactNode } from "react";

export function MaterialCatalogueIcon({ kind = "stack" }: { kind?: "stack" | "edit" | "delete" | "plus" | "view" }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === "stack" ? <path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" />
      : kind === "edit" ? <><path d="m15 4 5 5M4 20l1-6L16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L10 19l-6 1ZM13 21h8" /></>
      : kind === "delete" ? <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" /></>
      : kind === "plus" ? <path d="M12 4v16M4 12h16" />
      : <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
  </svg>;
}

export function MaterialCatalogueBasket({ variant, name, panelId, imageUrl, countText, expanded, onToggle, actions, children }: {
  variant: "main" | "sub" | "direct";
  name: string;
  panelId: string;
  imageUrl?: string | null;
  countText: string;
  expanded: boolean;
  onToggle: () => void;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const Heading = variant === "main" ? "h2" : "h3";
  return <section className={`material-catalogue-basket material-catalogue-basket--${variant}`} data-expanded={expanded} aria-labelledby={`${panelId}-heading`}>
    <div className="material-catalogue-basket__header">
      <Heading id={`${panelId}-heading`}>
        <button type="button" className="material-catalogue-basket__toggle" aria-label={name} aria-expanded={expanded} aria-controls={panelId} onClick={onToggle}>
          <svg className="material-catalogue-basket__chevron" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={expanded ? "m5 9 7 7 7-7" : "m9 5 7 7-7 7"} /></svg>
          {variant === "main" ? <span className="material-catalogue-basket__photo" aria-hidden="true">
            {imageUrl && imageUrl !== failedImage ? <img src={imageUrl} width="88" height="76" alt="" loading="lazy" onError={() => setFailedImage(imageUrl)} /> : <MaterialCatalogueIcon />}
          </span> : <MaterialCatalogueIcon />}
          <span className="material-catalogue-basket__title">
            {variant === "main" && <span className="material-catalogue-basket__eyebrow">Main Basket</span>}
            <span>{variant === "sub" ? "Sub Basket — " : ""}{name}</span>
          </span>
        </button>
      </Heading>
      <span className="material-catalogue-basket__count" aria-live="polite">{variant === "main" && <MaterialCatalogueIcon />}{countText}</span>
      {actions && <div className="material-catalogue-basket__actions">{actions}</div>}
    </div>
    <div id={panelId} className="material-catalogue-basket__body" hidden={!expanded}>{children}</div>
  </section>;
}
