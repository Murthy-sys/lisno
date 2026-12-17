import { lazy, Suspense } from "react";
import { AppProviders } from "./app/providers";
import { AppRouter } from "./app/router";

const SharedPresentation = lazy(() => import("./features/case-studies/SharedPresentation").then(module => ({ default: module.SharedPresentation })));

function App({ shareToken }: { shareToken?: string }) {
  if (shareToken !== undefined) {
    return <Suspense fallback={<p role="status">Loading project examples…</p>}><SharedPresentation token={shareToken} /></Suspense>;
  }
  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
}

export default App;
