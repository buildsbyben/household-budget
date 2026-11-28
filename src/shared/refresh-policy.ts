/** Active households stay responsive; unattended views and failures use fewer reads. */
export function refreshDelay(idleMs: number, failures = 0): number {
  const idleDelay = idleMs >= 300_000 ? 300_000 : idleMs >= 60_000 ? 60_000 : 15_000;
  const retryDelay = failures ? Math.min(300_000, 15_000 * 2 ** Math.min(failures, 5)) : 15_000;
  return Math.max(idleDelay, retryDelay);
}
