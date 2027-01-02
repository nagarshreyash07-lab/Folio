// When a stored copy may be opened. Pure, so it can be tested without a browser.
export type LicenceClock = { expiresAt: string; clockOffsetMs: number; lastSeenMs: number };
const ROLLBACK_ALLOWANCE_MS = 5 * 60_000;

export function checkLicence(licence: LicenceClock, deviceNowMs: number): 'ok' | 'expired' | 'clock' {
  const now = deviceNowMs + licence.clockOffsetMs;
  if (now < licence.lastSeenMs - ROLLBACK_ALLOWANCE_MS) return 'clock';
  return now < Date.parse(licence.expiresAt) ? 'ok' : 'expired';
}
