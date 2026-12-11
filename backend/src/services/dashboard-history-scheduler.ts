import type { AppRepository } from "../repositories/types.js";
export function createDashboardHeadlineHistoryScheduler(options: {
  repository: AppRepository;
  now: () => Date;
  onError?: () => void;
  intervalMs?: number;
}) {
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: Promise<void> | undefined;
  function runOnce(): Promise<void> {
    if (inFlight) return inFlight;
    inFlight = Promise.resolve().then(() => options.repository.collectDashboardHeadlineObservation(options.now().toISOString()))
      .catch(() => { options.onError?.(); })
      .finally(() => { inFlight = undefined; });
    return inFlight;
  }
  function schedule() {
    if (!running) return;
    const interval = Math.max(1, options.intervalMs ?? 3_600_000);
    const delay = interval - (options.now().getTime() % interval);
    timer = setTimeout(() => { void runOnce().finally(schedule); }, delay);
    timer.unref?.();
  }
  return {
    runOnce,
    async start() { if (running) return; running = true; await runOnce(); schedule(); },
    async stop() { running = false; if (timer) clearTimeout(timer); timer = undefined; await inFlight; }
  };
}
