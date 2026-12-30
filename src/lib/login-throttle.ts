// Progressive delay after failed sign-in attempts in this browser tab.
// This slows down casual guessing and double-submits; it is NOT the security boundary —
// that is Supabase Auth's server-side rate limiting and CAPTCHA (see docs/SECURITY.md).
// It never locks an account: the wait is short, per browser, and resets on success.
const KEY = "fa.auth.attempts";
const WINDOW_MS = 15 * 60 * 1000;
const MAX_DELAY_MS = 30_000;

type State = { failures: number; lastFailureAt: number };

function read(): State {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return { failures: 0, lastFailureAt: 0 };
    const parsed = JSON.parse(raw) as Partial<State>;
    const state = { failures: Number(parsed.failures) || 0, lastFailureAt: Number(parsed.lastFailureAt) || 0 };
    return Date.now() - state.lastFailureAt > WINDOW_MS ? { failures: 0, lastFailureAt: 0 } : state;
  } catch {
    return { failures: 0, lastFailureAt: 0 };
  }
}

/** Delay for a given number of consecutive failures: 0, 0, 2s, 4s, 8s … capped at 30s. */
export function delayForFailures(failures: number): number {
  if (failures < 2) return 0;
  return Math.min(MAX_DELAY_MS, 1000 * 2 ** (failures - 1));
}

/** Milliseconds the visitor still has to wait before the next attempt. */
export function remainingDelayMs(now = Date.now()): number {
  const state = read();
  return Math.max(0, state.lastFailureAt + delayForFailures(state.failures) - now);
}

export function recordFailure() {
  const state = read();
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ failures: state.failures + 1, lastFailureAt: Date.now() }));
  } catch {
    // storage unavailable: nothing to do
  }
}

export function recordSuccess() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
