import { useProcurementNotifications } from "./ProcurementNotifications";
import { ProcurementNotificationInbox } from "./ProcurementNotificationInbox";
import { Bell, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Drawer } from "../../components/ui/Drawer";
import { IconButton } from "../../components/ui/IconButton";
import { useExecutionNotifications, executionNotificationPath } from "./ExecutionNotifications";
import { useExecutionConnection } from "../execution/ExecutionLiveProvider";
import type { ExecutionNotificationDto } from "../execution/executionApi";
import { BasketNotificationInbox, useBasketNotifications } from "./BasketNotifications";
import { useNotifications } from "./NotificationProvider";
import { notificationApi, notificationKeys, notificationPath, notificationTitle, type ProjectNotification } from "./notificationApi";

const timestamp = (value: string) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
const notificationAction = (item: ProjectNotification) => item.type === "estimate.change.requested"
  ? item.estimateChange?.actionable ? "Open approval task" : item.readAt ? "Read" : "Mark as read"
  : item.type === "material.signoff.updated" ? "Open handover checklist" : "Open message";

export function NotificationBell() {
  const notifications = useNotifications();
  const execution = useExecutionNotifications();
  const baskets = useBasketNotifications();
  const procurement = useProcurementNotifications();
  const [source, setSource] = useState<"execution" | "chat" | "baskets" | "procurement" | null>(null);
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const older = useQuery({
    queryKey: notificationKeys.page(notifications?.scope ?? "inactive", offset),
    queryFn: ({ signal }) => notificationApi.list(offset, signal),
    enabled: Boolean(notifications?.active && open && offset > 0),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  if (!notifications) return null;
  const page = offset ? older.data : notifications.page;
  const pending = offset ? older.isFetching && !page : notifications.loading;
  const error = offset ? older.isError : notifications.error;
  const unread = (notifications.page?.unreadCount ?? 0) + (execution?.unread ?? 0) + (baskets?.unread ?? 0) + (procurement?.unread ?? 0);
  const executionAvailable = Boolean(execution?.enabled && !execution.denied);
  const available = notifications.enabled && !notifications.denied;
  const basketsAvailable = Boolean(baskets?.enabled && !baskets.denied);
  const procurementAvailable = Boolean(procurement?.enabled && !procurement.denied);
  const sources = [procurementAvailable ? "procurement" : null, basketsAvailable ? "baskets" : null, executionAvailable ? "execution" : null, available ? "chat" : null].filter((value): value is "baskets" | "execution" | "chat" | "procurement" => value !== null);
  const selectedSource = source && sources.includes(source) ? source : sources[0];
  const select = async (item: ProjectNotification) => {
    const read = await notifications.read(item);
    const path = read && notificationPath(read);
    if (!path) return;
    setOpen(false);
    navigate(path);
  };

  return <>
    <IconButton ref={trigger} className="notification-bell" variant="quiet"
      label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? "notification-inbox" : undefined}
      icon={<><Bell size={21} aria-hidden="true" />{unread > 0 ? <span className="notification-bell__count" aria-hidden="true">{unread > 99 ? "99+" : unread}</span> : null}</>}
      onClick={() => { setOffset(0); procurement?.setOffset(0); procurement?.refresh(); execution?.setOffset(0); baskets?.setOffset(0); baskets?.refresh(); setSource(null); setOpen(true); }} />
    <Drawer id="notification-inbox" open={open} title="Notifications" variant="contextual" width="narrow"
      description={procurementAvailable ? "Inspections, project checks and work updates" : basketsAvailable ? "Basket requests and work updates" : executionAvailable ? available ? "Work updates and project mentions" : "Daily work updates and reminders" : "Project mentions and updates"} onClose={() => setOpen(false)} returnFocusRef={trigger} className="notification-inbox">
      {sources.length > 1 ? <div className="notification-sources" role="group" aria-label="Notification source">
        {procurementAvailable ? <button type="button" aria-pressed={selectedSource === "procurement"} onClick={() => { setSource("procurement"); procurement?.refresh(); }}>Project actions{procurement?.unread ? ` (${procurement.unread})` : ""}</button> : null}
        {basketsAvailable ? <button type="button" aria-pressed={selectedSource === "baskets"} onClick={() => { setSource("baskets"); baskets?.refresh(); }}>Basket requests{baskets?.unread ? ` (${baskets.unread})` : ""}</button> : null}
        {executionAvailable ? <button type="button" aria-pressed={selectedSource === "execution"} onClick={() => setSource("execution")}>Execution{execution?.unread ? ` (${execution.unread})` : ""}</button> : null}
        {available ? <button type="button" aria-pressed={selectedSource === "chat"} onClick={() => setSource("chat")}>{notifications.page?.items.some(item => item.type === "estimate.change.requested") ? "Project updates" : "Project messages"}{notifications.page?.unreadCount ? ` (${notifications.page.unreadCount})` : ""}</button> : null}
      </div> : null}
      {selectedSource === "procurement" && procurementAvailable ? <ProcurementNotificationInbox onNavigate={path => { setOpen(false); navigate(path); }} /> : selectedSource === "baskets" && basketsAvailable ? <BasketNotificationInbox onNavigate={path => { setOpen(false); navigate(path); }} /> : selectedSource === "execution" && executionAvailable ? <ExecutionInbox onNavigate={path => { setOpen(false); navigate(path); }} /> : !available ? <p role="status" className="notification-state">Notifications are unavailable for your current access.</p> : <>
        {pending ? <p role="status" className="notification-state">Loading notifications…</p> : null}
        {!notifications.active ? <p role="status" className="notification-state">You’re offline. Updates will resume when you reconnect.</p> :
          notifications.connection === "reconnecting" ? <p role="status" className="notification-state">Reconnecting to live updates…</p> : null}
        {error ? <div role="alert" className="notification-state notification-state--error">{page ? "Notifications may be out of date. " : "Notifications could not be loaded. "}
          <button type="button" onClick={() => offset ? void older.refetch() : notifications.retry()}>Try again</button></div> : null}
        {notifications.readError ? <p role="alert" className="notification-state notification-state--error">{notifications.readError}</p> : null}
        {page && !page.items.length ? <div className="notification-empty"><Bell size={30} aria-hidden="true" /><p>{offset ? "No older notifications" : "You’re all caught up"}</p><span>{offset ? "Go back to see your recent notifications." : "Project mentions and estimate updates appear here."}</span></div> : null}
        <ul className="notification-list">
          {page?.items.map(item => <li key={item.id}>
            <button type="button" className={`notification-item${item.readAt ? "" : " notification-item--unread"}`}
              aria-label={`${notificationTitle(item)}${item.readAt ? "" : ", unread"}. ${notificationAction(item)}`}
              disabled={notifications.reading.has(item.id) || Boolean(item.readAt && !notificationPath(item))} aria-busy={notifications.reading.has(item.id) || undefined}
              onClick={() => void select(item)}>
              <span className="notification-item__indicator" aria-hidden="true">{item.readAt ? <Check size={15} /> : item.type === "estimate.change.requested" ? <Bell size={15} /> : "@"}</span>
              <span className="notification-item__body"><strong>{notificationTitle(item)}</strong><span className="notification-item__excerpt">{item.excerpt}</span><time dateTime={item.routing?.lastAlertAt ?? item.createdAt}>{timestamp(item.routing?.lastAlertAt ?? item.createdAt)}</time></span>
            </button>
          </li>)}
        </ul>
        {page && (offset > 0 || page.pagination.hasMore) ? <nav className="notification-pagination" aria-label="Notification pages">
          <button type="button" disabled={offset === 0 || pending} onClick={() => setOffset(value => Math.max(0, value - 20))}><ChevronLeft size={16} aria-hidden="true" />Newer</button>
          <span>Page {Math.floor(offset / 20) + 1}</span>
          <button type="button" disabled={!page.pagination.hasMore || pending} onClick={() => setOffset(value => value + 20)}>Older<ChevronRight size={16} aria-hidden="true" /></button>
        </nav> : null}
      </>}
    </Drawer>
  </>;
}

export function NotificationBanners() {
  const notifications = useNotifications();
  const navigate = useNavigate();
  const [attempted, setAttempted] = useState(false);
  const error = attempted ? notifications?.readError : null;
  if (!notifications || (!notifications.banners.length && !error)) return null;
  const select = async (item: ProjectNotification) => {
    setAttempted(true);
    const read = await notifications.read(item);
    if (!read) return;
    setAttempted(false);
    const path = notificationPath(read);
    if (path) navigate(path);
  };
  return <section className="notification-banners" aria-label="New notifications" aria-live="polite" aria-relevant="additions">
    {notifications.banners.map(item => <div className="notification-banner" key={item.id}>
      <button type="button" className="notification-banner__open" disabled={notifications.reading.has(item.id)} onClick={() => void select(item)}>
        <span className="notification-banner__icon" aria-hidden="true">{item.type === "estimate.change.requested" ? <Bell size={15} /> : "@"}</span>
        <span><strong>{notificationTitle(item)}</strong><span>{item.excerpt}</span><small>{notificationAction(item)}</small></span>
      </button>
      <IconButton label={`Dismiss notification from ${item.actor.name}`} variant="quiet" icon={<X size={18} aria-hidden="true" />} onClick={() => notifications.dismiss(item.id)} />
    </div>)}
    {error ? <div className="notification-banner"><p role="alert" className="notification-state notification-state--error">{error}</p><IconButton label="Dismiss notification error" variant="quiet" icon={<X size={18} aria-hidden="true" />} onClick={() => setAttempted(false)} /></div> : null}
  </section>;
}

function ExecutionInbox({ onNavigate }: { onNavigate: (path: string) => void }) {
  const execution = useExecutionNotifications();
  const connection = useExecutionConnection();
  if (!execution) return null;
  const { page, loading, offset } = execution;
  const select = async (item: ExecutionNotificationDto) => {
    if (await execution.read(item)) onNavigate(executionNotificationPath(item, execution.role));
  };
  return <>
    <p className="notification-state">Opening a notification marks it read. Work remains open until its required action is completed.</p>
    {loading ? <p role="status" className="notification-state">Loading notifications…</p> : null}
    {connection === "offline" ? <p role="status" className="notification-state">You’re offline. Updates will resume when you reconnect.</p> : connection === "polling" || connection === "connecting" ? <p role="status" className="notification-state">Reconnecting to live updates. Checking for updates every 15 seconds.</p> : null}
    {execution.error ? <div role="alert" className="notification-state notification-state--error">{page ? "Notifications may be out of date. " : "Notifications could not be loaded. "}<button type="button" onClick={execution.retry}>Try again</button></div> : null}
    {execution.readError ? <p role="alert" className="notification-state notification-state--error">{execution.readError}</p> : null}
    {page && !page.items.length ? <div className="notification-empty"><p>{offset ? "No older notifications" : "You’re all caught up"}</p><span>Daily work reminders and execution updates appear here.</span></div> : null}
    <ul className="notification-list">
      {page?.items.map(item => <li key={item.id}><button type="button" className={`notification-item${item.readAt ? "" : " notification-item--unread"}`}
        aria-label={`${item.title}${item.readAt ? "" : ", unread"}. Open work`} disabled={execution.reading === item.id} aria-busy={execution.reading === item.id || undefined} onClick={() => void select(item)}>
        <span className="notification-item__body"><strong>{item.title}</strong><span className="notification-item__excerpt">{item.projectName} · {item.assignmentIds.length} {item.assignmentIds.length === 1 ? "Main Line" : "Main Lines"}</span><time dateTime={item.createdAt}>{timestamp(item.createdAt)}</time></span>
      </button></li>)}
    </ul>
    {page && (offset > 0 || page.offset + page.items.length < page.total) ? <nav className="notification-pagination" aria-label="Execution notification pages">
      <button type="button" disabled={offset === 0 || loading} onClick={() => execution.setOffset(Math.max(0, offset - 20))}>Newer</button><span>Page {Math.floor(offset / 20) + 1}</span>
      <button type="button" disabled={offset + page.items.length >= page.total || loading} onClick={() => execution.setOffset(offset + 20)}>Older</button>
    </nav> : null}
  </>;
}
