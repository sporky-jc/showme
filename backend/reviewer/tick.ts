// The scheduled job in index.ts runs every 5 minutes (TICK_MS), so the
// review line (keepLine) moves twice as often and sentences wait less for
// it. Everything else still runs every 10 minutes, on every other tick, as
// before the change:
// - the watch, so its log line (and the alerts on it) mean the same
// - the sense tagger
// - the hosted model: each ask counts against the daily allowance before
//   it's sent, even one lost to an outage, so asking twice as often would
//   use the allowance up faster
// - the old reviewer (reviewer/queue.ts)
// Which tick is which comes from the time the run was scheduled for, so a
// late or missed run doesn't shift the rest.

export const TICK_MS = 5 * 60 * 1000;

// True on the ticks at :00, :10, :20 and so on: the ones that do everything
export const isFullTick = (scheduleTime: string | undefined, now = new Date()) => {
  const at = scheduleTime ? Date.parse(scheduleTime) : NaN;
  const time = Number.isNaN(at) ? now.getTime() : at;
  return Math.round(time / TICK_MS) % 2 === 0;
};
