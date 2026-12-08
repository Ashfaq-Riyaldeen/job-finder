import { classifyRole } from './roles.mjs';
const DAY = 86400000;
const COLOMBO_OFFSET = 19800000;
export const VISIBLE_ROLE_LABELS = { associate: 'Associate', junior: 'Junior', graduate: 'Graduate', regular: 'Regular' };
/** @param {string[]} levels */
export function eligibleLevels(levels) {
  return levels.filter(level => Object.hasOwn(VISIBLE_ROLE_LABELS, level));
}
export function eligibleJobLevels(title, employmentType = '') {
  if (typeof title !== 'string') return [];
  return eligibleLevels(classifyRole(title.replace(/\bsr\.?(?=\s)/gi, 'Senior'), employmentType));
}
export function postingDate(value) {
  if (typeof value !== 'string') return null;
  if (/^\d{4}-\d\d-\d\d$/.test(value)) {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
  }
  if (!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value)) || !postingDate(value.slice(0,10))) return null;
  return new Date(Date.parse(value) + COLOMBO_OFFSET).toISOString().slice(0, 10);
}
export function isRecentPosting(value, now = Date.now()) {
  const date = postingDate(value);
  if (!date || (value.includes('T') && Date.parse(value) > now)) return false;
  const age = Math.floor((now + COLOMBO_OFFSET) / DAY) - Date.parse(`${date}T00:00:00Z`) / DAY;
  return age >= 0 && age < 7;
}
export function matchesPostingDay(value, filter = 'all', now = Date.now()) {
  if (!isRecentPosting(value, now)) return false;
  const age = Math.floor((now + COLOMBO_OFFSET) / DAY) - Date.parse(`${postingDate(value)}T00:00:00Z`) / DAY;
  return filter === 'all' || age === Number(filter);
}
export function recentDateOptions(now = Date.now()) {
  const today = Math.floor((now + COLOMBO_OFFSET) / DAY) * DAY;
  return Array.from({ length: 7 }, (_, age) => ({
    value: String(age),
    label: `${age === 0 ? 'Today' : age === 1 ? 'Yesterday' : `${age} days ago`} · ${new Intl.DateTimeFormat('en-LK', { timeZone: 'UTC', dateStyle: 'medium' }).format(today - age * DAY)}`,
  }));
}
export function nextCalendarBoundary(now = Date.now()) {
  return (Math.floor((now + COLOMBO_OFFSET) / DAY) + 1) * DAY - COLOMBO_OFFSET;
}
