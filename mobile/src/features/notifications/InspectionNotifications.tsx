import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScrollView, Text, View } from "react-native";
import type { ProcurementNotification, ProcurementNotificationPage } from "../../../../shared/procurement/notifications";
import type { ProcurementInspectionPage } from "../../../../shared/procurement/inspections";
import type { AuthenticatedSession } from "../../contracts/session";
import { privateQueryKey } from "../../core/query/queryClient";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { Button, StateView } from "../../ui/primitives";
import { colors, fonts, spacing } from "../../ui/tokens";

const copy = { fontFamily: fonts.regular, fontSize: 14, color: colors.ink, lineHeight: 22 };
export function InspectionNotifications({ session }: { session: AuthenticatedSession }) {
  const context = useConfiguredRuntime();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<ProcurementNotification | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  const busy = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const query = useQuery({ queryKey: privateQueryKey({ environmentId: context.environment.environment.id, userId: session.user.id }, "notifications", "inspections", offset), queryFn: ({ signal }) => context.runtime.api.authenticated.get<ProcurementNotificationPage>(`/procurement-lifecycle/notifications?limit=20&offset=${offset}`, { signal }), enabled: !selected, retry: false, refetchInterval: selected ? false : 30_000 });
  const open = async (item: ProcurementNotification) => {
    if (busy.current) return;
    busy.current = true; setReading(true); setError("");
    try {
      await context.runtime.api.authenticated.post(`/procurement-lifecycle/notifications/${encodeURIComponent(item.id)}/read`, {});
      if (mounted.current) setSelected(item);
    } catch { if (mounted.current) setError("This notification could not be opened. Refresh to check current access."); }
    finally { busy.current = false; if (mounted.current) setReading(false); }
  };
  if (selected) return <InspectionNotificationDetail item={selected} session={session} onBack={() => { setSelected(null); void query.refetch(); }} />;
  return <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}><Text style={copy} accessibilityRole="header">Inspection notifications</Text>
    {query.isPending ? <StateView title="Loading inspection notifications" message="Checking your assigned inspections." /> : query.isError ? <StateView title="Inspection notifications unavailable" message="Refresh to check current access." actionLabel="Retry inspection notifications" onAction={() => void query.refetch()} /> : <>
      <Text style={copy}>{query.data.unreadCount} unread</Text>
      {query.data.items.filter(item => item.kind.startsWith("inspection_")).map(item => <View key={item.id} style={{ gap: spacing.sm, borderBottomWidth: 1, borderColor: colors.border, paddingBottom: spacing.md }}><Text style={copy}>{item.title}</Text><Text style={copy}>{item.projectName} · {item.message}</Text><Text style={copy}>{item.status} · {new Date(item.createdAt).toLocaleString()}</Text><Button label={`Open ${item.title}`} disabled={reading || query.isFetching} onPress={() => void open(item)} /></View>)}
      {!query.data.items.length ? <Text style={copy}>No inspection notifications.</Text> : null}
      <View style={{ flexDirection: "row", gap: spacing.sm }}><Button label="Newer inspection notifications" disabled={!offset || query.isFetching || reading} onPress={() => setOffset(value => Math.max(0, value - 20))} /><Button label="Older inspection notifications" disabled={offset + query.data.items.length >= query.data.total || query.isFetching || reading} onPress={() => setOffset(value => value + 20)} /></View>
    </>}{error ? <Text accessibilityRole="alert" style={copy}>{error}</Text> : null}<Button label="Refresh inspection notifications" disabled={reading} onPress={() => void query.refetch()} /></ScrollView>;
}
function InspectionNotificationDetail({ item, session, onBack }: { item: ProcurementNotification; session: AuthenticatedSession; onBack: () => void }) {
  const context = useConfiguredRuntime();
  // Only interpret the documented local inspector destination, never an arbitrary URL.
  const expected = `/projects/${encodeURIComponent(item.projectId)}/inspections?`;
  const params = new URLSearchParams(item.deepLink.startsWith(expected) ? item.deepLink.slice(expected.length) : "");
  const scopeId = params.get("inspectionScope");
  const query = useQuery({ queryKey: privateQueryKey({ environmentId: context.environment.environment.id, userId: session.user.id }, "notifications", "inspection-context", item.projectId, scopeId), queryFn: ({ signal }) => context.runtime.api.authenticated.get<ProcurementInspectionPage>(`/inspector/projects/${encodeURIComponent(item.projectId)}/procurement-lifecycle/inspections?scopeId=${encodeURIComponent(scopeId!)}`, { signal }), enabled: Boolean(scopeId), retry: false });
  return <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}><Button label="Back to inspection notifications" onPress={onBack} /><Text accessibilityRole="header" style={copy}>{item.title}</Text><Text style={copy}>{item.projectName} · {item.message}</Text>
    {!scopeId ? <Text style={copy}>Open this project in the web application to review the inspection.</Text> : query.isPending ? <Text style={copy}>Loading current inspection…</Text> : query.isError || query.data.scope?.id !== scopeId ? <StateView title="Inspection unavailable" message="The inspection may have changed or been reassigned. Refresh your notifications." tone="denied" /> : <><Text style={copy}>{query.data.scope.itemName} · {query.data.scope.roomName}</Text><Text style={copy}>{query.data.schedule?.state ?? "Not scheduled"}</Text>{query.data.schedule?.nextTask ? <Text style={copy}>Next inspection: {query.data.schedule.nextTask.dueDate}</Text> : null}<Text style={copy}>Record the inspection in the web application. Reading this notification does not complete the inspection.</Text></>}
  </ScrollView>;
}
