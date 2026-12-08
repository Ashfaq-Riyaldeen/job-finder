import { validateFeed, validateStatus } from '../shared/feed.mjs';
import { validateLedger } from '../shared/feed-v3.mjs';
import { reconcileSources } from './multi-pipeline.mjs';

export function assertMultiPublication(previous, previousLedger, previousStatus, feed, ledger, status) {
  validateFeed(feed); validateStatus(status); validateLedger(ledger);
  if (feed.schemaVersion !== 3 || status.schemaVersion !== 3 || feed.updatedAt !== status.lastAttemptAt) throw new Error('Invalid publication snapshot');
  if (Object.values(status.streams).some(stream => stream.outcome === 'success')) return;
  const expected = reconcileSources(previous, previousLedger, {}, status.lastAttemptAt, previousStatus);
  if (JSON.stringify(feed.jobs) !== JSON.stringify(expected.feed.jobs) || feed.lastSuccessfulRefreshAt !== previous.lastSuccessfulRefreshAt || JSON.stringify(ledger) !== JSON.stringify(expected.ledger)) throw new Error('Failed collection may only apply deterministic retention');
}
