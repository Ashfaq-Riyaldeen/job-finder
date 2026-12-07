import { classifyRole } from './roles.mjs';
const DAY = 86400000;
const COLOMBO_OFFSET = 19800000;
export const VISIBLE_ROLE_LABELS = { associate: 'Associate', junior: 'Junior', graduate: 'Graduate', regular: 'Software Engineer' };
/** @param {string[]} levels */
export function eligibleLevels(levels) {
  return levels.filter(level => Object.hasOwn(VISIBLE_ROLE_LABELS, level));
}
export function eligibleJobLevels(title, employmentType = '') {
  if (typeof title !== 'string') return [];
  return eligibleLevels(classifyRole(title.replace(/\bsr\.?(?=\s)/gi, 'Senior'), employmentType));
}
export function isRecentPosting(value, now = Date.now()) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(value)) return false;
  const posted = Date.parse(value);
  if (!Number.isFinite(posted) || posted > now) return false;
  const today = Math.floor((now + COLOMBO_OFFSET) / DAY);
  const day = Math.floor((posted + COLOMBO_OFFSET) / DAY);
  return day === today || day === today - 1;
}
export function nextCalendarBoundary(now = Date.now()) {
  return (Math.floor((now + COLOMBO_OFFSET) / DAY) + 1) * DAY - COLOMBO_OFFSET;
}
