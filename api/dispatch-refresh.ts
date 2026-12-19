import { handleSchedule } from '@vercel/schedules';
import { dispatchRefresh } from '../server/dispatch-refresh.mjs';

export const POST = handleSchedule(async metadata => {
  try {
    const result = await dispatchRefresh(metadata);
    console.log(JSON.stringify({event:'refresh-dispatched', ...result}));
  } catch {
    console.error('Refresh dispatch unavailable. Check the production credential and schedule window.');
    throw new Error('Refresh dispatch unavailable');
  }
});
