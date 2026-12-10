import { useCallback, useLayoutEffect, useRef, useState } from "react";

export type MilestoneKind = "estimate_approved" | "client_kickoff_completed" | "client_signoff_completed" | "payment_receipt_verified";
export interface MilestoneFeedback { kind: MilestoneKind; eventKey: string }
export const milestoneTitles: Record<MilestoneKind, string> = {
  estimate_approved: "Estimate approved",
  client_kickoff_completed: "Client kick off completed",
  client_signoff_completed: "Client sign-off completed",
  payment_receipt_verified: "Payment receipt verified"
};

const PLAYBACK_MS = 1650;
const LOAD_TIMEOUT_MS = 3000;
const STATIC_MS = 2000;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
type Phase = "loading" | "playing" | "static" | "finished";

/** One mounted event owns its complete loading, playback and success sequence. */
export function MilestoneArtwork({ kind, onComplete }: { kind: MilestoneKind; onComplete: () => void }) {
  const [phase, setPhase] = useState<Phase>(() => typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION).matches ? "static" : "loading");
  const phaseRef = useRef(phase);
  const alive = useRef(false);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const finish = useCallback(() => {
    if (!alive.current || phaseRef.current !== "static") return;
    phaseRef.current = "finished";
    timer.current = null;
    complete.current();
  }, []);
  const showStatic = useCallback(() => {
    if (!alive.current || phaseRef.current === "static" || phaseRef.current === "finished") return;
    clearTimer();
    phaseRef.current = "static";
    setPhase("static");
    timer.current = setTimeout(finish, STATIC_MS);
  }, [clearTimer, finish]);
  const loaded = () => {
    if (!alive.current || phaseRef.current !== "loading") return;
    clearTimer();
    phaseRef.current = "playing";
    setPhase("playing");
    timer.current = setTimeout(showStatic, PLAYBACK_MS);
  };
  useLayoutEffect(() => {
    alive.current = true;
    const query = typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_MOTION) : null;
    const changed = () => { if (query?.matches) showStatic(); };
    if (phaseRef.current === "static") timer.current = setTimeout(finish, STATIC_MS);
    else {
      timer.current = setTimeout(showStatic, phaseRef.current === "playing" ? PLAYBACK_MS : LOAD_TIMEOUT_MS);
      changed();
    }
    query?.addEventListener("change", changed);
    return () => {
      alive.current = false;
      query?.removeEventListener("change", changed);
      clearTimer();
    };
  }, [clearTimer, finish, showStatic]);
  const stopped = phase === "static" || phase === "finished";
  return <div className={`milestone-art milestone-art--${kind}${stopped ? " milestone-art--static" : ""}`} aria-hidden="true">
    {!stopped ? <img className="milestone-art__gif" src={`${import.meta.env.BASE_URL}media/milestone-congratulations.gif`} alt="" width="144" height="144"
      onLoad={loaded} onError={showStatic} /> : null}
    <MilestoneSuccessTick />
  </div>;
}

export function MilestoneSuccessTick() {
  return <svg className="milestone-success-tick" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
    <circle cx="16" cy="16" r="14" /><path d="m9 16 5 5 9-10" />
  </svg>;
}
