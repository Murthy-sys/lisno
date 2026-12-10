import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";

import { createPortal } from "react-dom";

import { milestoneTitles, type MilestoneFeedback } from "./MilestoneArtwork";

import { MilestoneViewport } from "./MilestoneViewport";

import { ToastViewport, type SuccessToast } from "./ToastViewport";

export interface SuccessFeedback {
  title: string;
  message?: string;
  durationMs?: number;
}

export interface FeedbackApi {
  announce(message: string): void;
  success(input: SuccessFeedback): string;
  dismiss(id: string): void;
  milestone(input: MilestoneFeedback): string;
  clearMilestones(): void;
}

const DEFAULT_SUCCESS_DURATION_MS = 5_000;
const MAX_VISIBLE_TOASTS = 3;

const MilestoneSessionContext = createContext<{ epoch: number; current: { current: number } } | null>(null);

const FeedbackContext = createContext<FeedbackApi | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [announcement, setAnnouncement] = useState("");
  const [announcementKey, setAnnouncementKey] = useState<string | null>(null);
  const [toasts, setToasts] = useState<SuccessToast[]>([]);
  const toastsRef = useRef<SuccessToast[]>([]);
  const [milestones, setMilestones] = useState<SuccessToast[]>([]);
  const milestonesRef = useRef<SuccessToast[]>([]);
  const viewportRef = useRef<HTMLElement>(null);
  const announcementRef = useRef<HTMLParagraphElement>(null);
  const lastAnnouncementRef = useRef("");
  const lastMilestoneAnnouncement = useRef<string | null>(null);
  const nextIdRef = useRef(0);
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const sessionEpoch = useRef(0);
  const [epoch, setEpoch] = useState(0);
  const milestoneIds = useRef(new Map<string, string>());

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const restoreFocusIfOwned = useCallback((toast: SuccessToast) => {
    const activeElement = document.activeElement;
    if (!(activeElement instanceof HTMLElement)) return;
    const activeToast = activeElement.closest<HTMLElement>("[data-feedback-id]");
    if (activeToast?.dataset.feedbackId !== toast.id) return;

    if (toast.focusOrigin?.isConnected && !toast.focusOrigin.closest("[inert]")) {
      toast.focusOrigin.focus();
      return;
    }

    // The labelled, always-mounted viewport is the deterministic fallback
    // when the element that owned focus at creation no longer exists.
    const fallback = viewportRef.current?.closest("[inert]") ? announcementRef.current : viewportRef.current;
    fallback?.focus();
  }, []);

  const activateMilestone = useCallback((toast: SuccessToast) => {
    lastAnnouncementRef.current = toast.title;
    lastMilestoneAnnouncement.current = toast.title;
    setAnnouncement(toast.title);
    setAnnouncementKey(toast.id);
  }, []);

  const dismiss = useCallback((id: string) => {
    const milestoneIndex = milestonesRef.current.findIndex(item => item.id === id);
    if (milestoneIndex >= 0) {
      const toast = milestonesRef.current[milestoneIndex]!;
      restoreFocusIfOwned(toast);
      clearTimer(id);
      const next = milestonesRef.current.filter(item => item.id !== id);
      milestonesRef.current = next;
      setMilestones(next);
      if (milestoneIndex === 0 && next[0]) activateMilestone(next[0]);
      return;
    }
    const toast = toastsRef.current.find(item => item.id === id);
    if (toast) restoreFocusIfOwned(toast);
    clearTimer(id);
    const next = toastsRef.current.filter(item => item.id !== id);
    toastsRef.current = next;
    setToasts(next);
  }, [activateMilestone, clearTimer, restoreFocusIfOwned]);

  const announce = useCallback((message: string) => {
    lastMilestoneAnnouncement.current = null;
    if (!message) {
      lastAnnouncementRef.current = "";
      setAnnouncement("");
      setAnnouncementKey(null);
      return;
    }
    if (message === lastAnnouncementRef.current) return;
    lastAnnouncementRef.current = message;
    setAnnouncement(message);
    setAnnouncementKey(null);
  }, []);

  const success = useCallback(
    ({ title, message, durationMs }: SuccessFeedback) => {
      const id = `feedback-${++nextIdRef.current}`;
      const activeElement = document.activeElement;
      const focusOrigin =
        activeElement instanceof HTMLElement && activeElement !== document.body
          ? activeElement
          : null;
      const toast = { id, title, message, focusOrigin };
      const announcementText = message ? `${title} ${message}` : title;
      announce(announcementText);

      const [oldest, ...remaining] = toastsRef.current;
      const next =
        toastsRef.current.length < MAX_VISIBLE_TOASTS
          ? [...toastsRef.current, toast]
          : [...remaining, toast];
      if (toastsRef.current.length >= MAX_VISIBLE_TOASTS && oldest) {
        restoreFocusIfOwned(oldest);
        clearTimer(oldest.id);
      }
      toastsRef.current = next;
      setToasts(next);

      const timer = setTimeout(
        () => dismiss(id),
        durationMs ?? DEFAULT_SUCCESS_DURATION_MS
      );
      timersRef.current.set(id, timer);

      return id;
    },
    [announce, clearTimer, dismiss, restoreFocusIfOwned]
  );

  const milestone = useCallback((input: MilestoneFeedback) => {
    const key = JSON.stringify([input.kind, input.eventKey]);
    const existing = milestoneIds.current.get(key);
    if (existing) return existing;
    const id = `feedback-${++nextIdRef.current}`;
    const activeElement = document.activeElement;
    const toast: SuccessToast = { id, title: milestoneTitles[input.kind], milestoneKind: input.kind,
      focusOrigin: activeElement instanceof HTMLElement && activeElement !== document.body ? activeElement : null };
    const current = milestonesRef.current;
    const next = current.length < MAX_VISIBLE_TOASTS ? [...current, toast] : [...current.slice(0, 2), toast];
    milestonesRef.current = next;
    setMilestones(next);
    milestoneIds.current.set(key, id);
    if (milestoneIds.current.size > 512) milestoneIds.current.delete(milestoneIds.current.keys().next().value!);
    if (!current.length) activateMilestone(toast);
    return id;
  }, [activateMilestone]);

  const clearMilestones = useCallback(() => {
    // Clear the entire queue atomically; dismissing entries individually would
    // activate and announce a previous session's pending success.
    const active = milestonesRef.current[0];
    if (active) restoreFocusIfOwned(active);
    milestonesRef.current = [];
    setMilestones([]);
    milestoneIds.current.clear();
    sessionEpoch.current += 1;
    setEpoch(sessionEpoch.current);
    if (lastMilestoneAnnouncement.current === lastAnnouncementRef.current) announce("");
  }, [announce, clearTimer, restoreFocusIfOwned]);

  useEffect(
    () => () => {
      for (const timer of timersRef.current.values()) clearTimeout(timer);
      timersRef.current.clear();
      milestoneIds.current.clear();
    },
    []
  );

  const value = useMemo<FeedbackApi>(
    () => ({ announce, success, dismiss, milestone, clearMilestones }),
    [announce, dismiss, success, milestone, clearMilestones]
  );

  return (
    <FeedbackContext.Provider value={value}>
      <MilestoneSessionContext.Provider value={{ epoch, current: sessionEpoch }}>{children}</MilestoneSessionContext.Provider>
      {createPortal(<p
        ref={announcementRef}
        tabIndex={-1}
        data-ui-feedback-root="announcement"
        className="sr-only"
        role="status"
        aria-label="Application announcements"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement ? <span key={announcementKey ?? "ordinary"}>{announcement}</span> : null}
      </p>, document.body)}
      <ToastViewport ref={viewportRef} toasts={toasts} onDismiss={dismiss} />
      <MilestoneViewport toast={milestones[0] ?? null} onDismiss={dismiss} />
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackApi {
  const feedback = useContext(FeedbackContext);
  if (!feedback) {
    throw new Error("useFeedback must be used within a FeedbackProvider.");
  }
  return feedback;
}

const ignoreMilestone = (_input: MilestoneFeedback) => "";
/** Isolated feature renders may omit application feedback; the app always provides it. */
export function useMilestoneFeedback(): FeedbackApi["milestone"] {
  const milestone = useContext(FeedbackContext)?.milestone ?? ignoreMilestone;
  const session = useContext(MilestoneSessionContext);
  const capturedEpoch = session?.epoch;
  const current = session?.current;
  return useCallback((input: MilestoneFeedback) => {
    if (current && current.current !== capturedEpoch) return "";
    return milestone(input);
  }, [milestone, capturedEpoch, current]);
}
