import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect, useState, type ReactNode } from "react";

import { AuthProvider, useAuth } from "../auth/AuthProvider";
import { FeedbackProvider, useFeedback } from "../components/feedback/FeedbackProvider";
import { LoadingProvider } from "../components/ui/GlobalRequestLoader";

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false
          },
          mutations: { retry: false }
        }
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <LoadingProvider>
        <FeedbackProvider>
          <AuthProvider><MilestoneSessionBoundary />{children}</AuthProvider>
        </FeedbackProvider>
      </LoadingProvider>
    </QueryClientProvider>
  );
}

function MilestoneSessionBoundary() {
  const { user, reviewSession } = useAuth();
  const { clearMilestones } = useFeedback();
  useLayoutEffect(() => {
    clearMilestones();
  }, [user?.id, reviewSession?.id, clearMilestones]);
  return null;
}
