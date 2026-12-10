import { collectAllEight5 } from './eight5.mjs';
import { collectItpro } from './itpro.mjs';
import { collectTopjobs } from './topjobs.mjs';
import { SOURCE_GROUPS } from '../shared/categories.mjs';
import { ITPRO_CATEGORIES } from '../shared/sources.mjs';

export async function collectSources() {
  const results = await Promise.allSettled([collectAllEight5(), collectItpro({diagnostic:event=>console.log(`ITPro ${JSON.stringify(event)}`)}), collectTopjobs()]);
  const failed = () => ({ outcome: 'failed', complete: false, items: [] });
  const eight5 = results[0].status === 'fulfilled' ? results[0].value.categories : Object.fromEntries(Object.keys(SOURCE_GROUPS).map(key => [key, failed()]));
  const itpro = results[1].status === 'fulfilled' ? results[1].value : Object.fromEntries(ITPRO_CATEGORIES.map(key => [`itpro/${key}`, failed()]));
  const topjobs = results[2].status === 'fulfilled' ? results[2].value : { 'topjobs/software': failed() };
  return { streams: { ...Object.fromEntries(Object.entries(eight5).map(([key, value]) => [`eight5/${key}`, value])), ...itpro, ...topjobs } };
}
