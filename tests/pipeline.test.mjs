import { describe, it, expect } from 'vitest';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyFeed, validateFeed } from '../shared/feed.mjs';
import { reconcile, collectPages } from '../collector/pipeline.mjs';
import { refresh } from '../collector/refresh.mjs';
const collectEight5 = async () => ({ outcome: 'source-unavailable', complete: false, items: [] });

const first = '2026-12-01T01:47:00.000Z';
const second = '2026-12-02T01:47:00.000Z';
const item = { postedAt: first, title: 'Associate Software Engineer', company: 'Synthetic Test Company', listingUrl: 'https://eight5.lk/jobs/synthetic-only', description: 'Career path to Technical Lead', contact: 'not-published' };
const complete = items => ({ outcome: 'success', complete: true, items });
describe('complete refresh reconciliation', () => {
  it('deduplicates, whitelists minimal fields, and retains first seen', () => {
    const a = reconcile(emptyFeed(), {}, complete([item, item]), first);
    expect(a.feed.jobs).toHaveLength(1);
    expect(a.feed.jobs[0]).not.toHaveProperty('description');
    expect(a.feed.jobs[0]).not.toHaveProperty('contact');
    expect(a.feed.jobs[0].postedAt).toBe(first);
    const b = reconcile(a.feed, a.ledger, complete([{ ...item, company: 'Updated synthetic company' }]), second);
    expect(b.feed.jobs[0].firstSeenAt).toBe(first);
    expect(b.feed.lastSuccessfulRefreshAt).toBe(second);
    const removed = reconcile(b.feed, b.ledger, complete([]), second);
    expect(removed.feed.jobs).toEqual([]);
    expect(reconcile(removed.feed, removed.ledger, complete([item]), second).feed.jobs[0].firstSeenAt).toBe(first);
  });
  it('keeps source posting dates and eligible senior jobs', () => {
    const result = reconcile(emptyFeed(), {}, complete([{ ...item, title: 'Senior Software Engineer', postedAt: first }]), second);
    expect(result.feed.jobs[0]).toMatchObject({ postedAt: first, levels: ['senior'] });
  });
  it('rejects incomplete, malformed, conflicting, and unsafe records', () => {
    for (const result of [{ ...complete([item]), complete: false }, complete([{ ...item, postedAt: 'yesterday' }]), complete([item, { ...item, company: 'Conflicting' }]), complete([{ ...item, applyUrl: 'javascript:alert(1)' }]), complete([{ ...item, listingUrl: 'https://linkedin.com/jobs/1' }])]) {
      expect(() => reconcile(emptyFeed(), {}, result, first)).toThrow();
    }
  });
  it('follows only explicit complete pagination', async () => {
    const pages = { first: { items: [item], complete: false, next: 'second' }, second: { items: [], complete: true, next: null, total: 1 } };
    expect((await collectPages(async cursor => pages[cursor], 'first')).items).toHaveLength(1);
    await expect(collectPages(async () => ({ items: [item], complete: false, next: 'first' }), 'first')).rejects.toThrow();
    await expect(collectPages(async () => ({ items: [], complete: true, total: 2 }), 'first')).rejects.toThrow();
    await expect(collectPages(async () => ({ items: [item], complete: false }), 'first')).rejects.toThrow();
  });
});
describe('production gate and failed refresh', () => {
  it('supports unavailable source results', async () => expect(await collectEight5()).toMatchObject({ outcome: 'source-unavailable', complete: false, items: [] }));
  it('preserves last good bytes after errors and partial results', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'job-board-test-'));
    try {
      const good = await refresh({ directory, collect: async () => complete([item]), now: first });
      expect(good.outcome).toBe('success');
      const bytes = await readFile(join(directory, 'jobs.json'), 'utf8');
      const ledger = await readFile(join(directory, 'seen.json'), 'utf8');
      for (const collect of [async () => { throw new Error('private source text'); }, async () => ({ complete: false, items: [] }), collectEight5]) {
        const state = await refresh({ directory, collect, now: second });
        expect(state.outcome).not.toBe('success');
        expect(await readFile(join(directory, 'jobs.json'), 'utf8')).toBe(bytes);
        expect(await readFile(join(directory, 'seen.json'), 'utf8')).toBe(ledger);
        expect(JSON.stringify(state)).not.toContain('private source text');
      }
      await writeFile(join(directory, 'jobs.json'), 'broken');
      expect((await refresh({ directory, collect: async () => complete([]), now: second })).outcome).toBe('failed');
      expect(await readFile(join(directory, 'jobs.json'), 'utf8')).toBe('broken');
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  it('rejects invalid browser feeds', () => {
    expect(validateFeed(emptyFeed())).toEqual(emptyFeed());
    expect(() => validateFeed({ ...emptyFeed(), schemaVersion: 9 })).toThrow();
  });
});
