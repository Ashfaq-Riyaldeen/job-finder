import { it, expect } from 'vitest';
import { isRecentPosting, nextCalendarBoundary, eligibleLevels } from '../shared/eligibility.mjs';
import { classifyRole } from '../shared/roles.mjs';
it('excludes senior-only roles and retains non-senior opportunities in mixed titles',()=>{
  expect(eligibleLevels(classifyRole('Senior Software Engineer'))).toEqual([]);
  expect(eligibleLevels(classifyRole('Sr. Software Engineer'))).toEqual([]);
  expect(eligibleLevels(classifyRole('Software Engineer / Senior Software Engineer'))).toEqual(['regular']);
  expect(eligibleLevels(classifyRole('Associate / Senior Software Engineer'))).toEqual(['associate']);
});
const now = Date.parse('2026-12-07T16:00:00+05:30');
it('uses today and yesterday in Sri Lanka, not a rolling 24 hours', () => {
  expect(isRecentPosting('2026-12-06T00:00:00+05:30', now)).toBe(true);
  expect(isRecentPosting('2026-12-05T23:59:59.999+05:30', now)).toBe(false);
  expect(isRecentPosting('2026-12-07T16:00:00+05:30', now)).toBe(true);
  for (const value of [undefined,'invalid','2026-12-07T16:01:00+05:30']) expect(isRecentPosting(value,now)).toBe(false);
});
it('expires the older calendar date at midnight', () => {
  const boundary=nextCalendarBoundary(now);
  expect(new Date(boundary).toISOString()).toBe('2026-12-07T18:30:00.000Z');
  expect(isRecentPosting('2026-12-06T16:00:00+05:30', boundary)).toBe(false);
  expect(isRecentPosting('2026-12-07T16:00:00+05:30', boundary)).toBe(true);
});
