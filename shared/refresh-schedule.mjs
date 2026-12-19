const DAY = 86400000, OFFSET = 19800000;
export const REFRESH_LEAD_MS = 45 * 60000;
export const REFRESH_SCHEDULES = { 'refresh-morning': 9, 'refresh-afternoon': 16 };
const localDate = time => new Date(time + OFFSET).toISOString().slice(0, 10);
export const utcTimestamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const targetOn = (date, hour) => new Date(Date.parse(date + 'T00:00:00Z') + hour * 3600000 - OFFSET).toISOString();
export function validTarget(value) {
  return utcTimestamp(value) && [9, 16].some(hour => targetOn(localDate(Date.parse(value)), hour) === value);
}
export function targetForSchedule(name, scheduledAt, now = Date.now()) {
  const stamp = scheduledAt instanceof Date ? scheduledAt.toISOString() : scheduledAt;
  if (!Object.hasOwn(REFRESH_SCHEDULES, name) || !utcTimestamp(stamp)) throw new Error('Invalid schedule');
  const time = Date.parse(stamp), target = targetOn(localDate(time), REFRESH_SCHEDULES[name]);
  if (localDate(time) !== localDate(now) || time > now + 60000 || time < Date.parse(target) - REFRESH_LEAD_MS || time > Date.parse(target) + 2 * 3600000) throw new Error('Schedule outside collection window');
  return target;
}
export function validateRefreshRun(run, completedAt) {
  if (!run || Object.keys(run).some(key => !['trigger', 'targetAt', 'executionId', 'startedAt', 'completedAt', 'runId'].includes(key)) || !['manual', 'vercel'].includes(run.trigger)
    || !utcTimestamp(run.startedAt) || !utcTimestamp(run.completedAt) || Date.parse(run.startedAt) > Date.parse(run.completedAt)
    || run.completedAt !== completedAt || !/^\d{1,20}$/.test(run.runId || '')
    || (run.targetAt != null && (!validTarget(run.targetAt) || Date.parse(run.startedAt) < Date.parse(run.targetAt) - REFRESH_LEAD_MS))
    || (run.executionId != null && !/^[A-Za-z0-9_-]{1,120}$/.test(run.executionId))
    || (run.trigger === 'vercel' && (!run.targetAt || !run.executionId))) throw new Error('Invalid refresh metadata');
  return run;
}
export function latestDueTarget(now = Date.now()) {
  const local = new Date(now + OFFSET), hour = local.getUTCHours();
  return targetOn(localDate(hour < 9 ? now - DAY : now), hour >= 16 || hour < 9 ? 16 : 9);
}
export function refreshTiming(status, now = Date.now()) {
  const target = latestDueTarget(now), run = status?.refreshRun;
  const actual = Date.parse(status?.lastAttemptAt || '');
  const covered = run?.targetAt ? Date.parse(run.targetAt) >= Date.parse(target)
    : run && Date.parse(run.startedAt) >= Date.parse(target) - REFRESH_LEAD_MS;
  if (!covered) return { overdue: true, targetAt: target, message: 'Scheduled update overdue. Showing the last published data.' };
  if (status.outcome !== 'success') return { overdue: false, targetAt: target, message: 'Latest update completed with unavailable sources. Previous eligible results are retained.' };
  return { overdue: false, targetAt: target, message: actual > Date.parse(run.targetAt || target) ? 'Latest update was published after its target time.' : '' };
}
