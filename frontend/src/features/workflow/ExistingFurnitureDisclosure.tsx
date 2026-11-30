import type { ReactNode } from "react";

export function ExistingFurnitureDisclosure({ children }: { children: ReactNode }) {
  return <details className="ui-expansion-panel workflow-progress__stage-information">
    <summary className="ui-expansion-trigger">Existing furniture</summary>
    {children}
  </details>;
}
