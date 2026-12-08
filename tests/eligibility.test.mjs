import { it, expect } from 'vitest';
import { isRecentPosting, nextCalendarBoundary, eligibleLevels, eligibleJobLevels, postingDate, matchesPostingDay, recentDateOptions } from '../shared/eligibility.mjs';
import { classifyRole } from '../shared/roles.mjs';
it('excludes senior-only roles and retains non-senior opportunities in mixed titles',()=>{
  expect(eligibleLevels(classifyRole('Senior Software Engineer'))).toEqual([]);
  expect(eligibleLevels(classifyRole('Sr. Software Engineer'))).toEqual([]);
  expect(eligibleLevels(classifyRole('Software Engineer / Senior Software Engineer'))).toEqual(['regular']);
  expect(eligibleLevels(classifyRole('Associate / Senior Software Engineer'))).toEqual(['associate']);
});
const now = Date.parse('2026-12-07T16:00:00+05:30');
it('includes seven Sri Lankan calendar dates rather than rolling hours', () => {
  expect(isRecentPosting('2026-12-06T00:00:00+05:30', now)).toBe(true);
  expect(isRecentPosting('2026-12-01T00:00:00+05:30', now)).toBe(true);
  expect(isRecentPosting('2026-11-30T23:59:59.999+05:30', now)).toBe(false);
  expect(isRecentPosting('2026-12-07T16:00:00+05:30', now)).toBe(true);
  for (const value of [undefined,'invalid','2026-12-07T16:01:00+05:30']) expect(isRecentPosting(value,now)).toBe(false);
});
it('expires the older calendar date at midnight', () => {
  const boundary=nextCalendarBoundary(now);
  expect(new Date(boundary).toISOString()).toBe('2026-12-07T18:30:00.000Z');
  expect(isRecentPosting('2026-12-01T16:00:00+05:30', boundary)).toBe(false);
  expect(isRecentPosting('2026-12-07T16:00:00+05:30', boundary)).toBe(true);
});
it('supports date-only sources and separate days through month and year boundaries', () => {
  expect(postingDate('2026-12-06T20:00:00Z')).toBe('2026-12-07');
  for (const invalid of ['2026-02-30', '2026-02-30T10:00:00Z', '2026-12-07T10:00:00', 'invalid']) expect(postingDate(invalid)).toBe(null);
  expect(isRecentPosting('2026-12-08', now)).toBe(false);
  const options=recentDateOptions(now); expect(options).toHaveLength(7);
  for(let age=0;age<7;age++){
    const date=`2026-12-${String(7-age).padStart(2,'0')}`;
    expect(matchesPostingDay(date,String(age),now)).toBe(true);
    expect(matchesPostingDay(date,String((age+1)%7),now)).toBe(false);
  }
  const january=Date.parse('2027-01-02T05:00:00Z');
  expect(isRecentPosting('2026-12-27',january)).toBe(true);
  expect(isRecentPosting('2026-12-26',january)).toBe(false);
});

it('normalizes abbreviated seniority without changing legacy wire classification',()=>{expect(eligibleJobLevels('Sr. Full Stack Software Engineer')).toEqual([]);expect(eligibleJobLevels('Associate Software Engineer / Sr. Full Stack Software Engineer')).toEqual(['associate']);expect(classifyRole('Sr. Full Stack Software Engineer')).toEqual(['regular']);});
