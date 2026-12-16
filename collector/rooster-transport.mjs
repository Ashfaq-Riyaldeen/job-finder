import { createPublicTransport, check as requireRooster } from './public-transport.mjs';
export { PublicSourceError as RoosterError, check as requireRooster, publicAddress, parsePublicJson as parseRoosterJson } from './public-transport.mjs';
export const ROOSTER_SEARCH = 'https://api.rooster.jobs/jobSearch/jobs/search';
export function roosterRequest(input, options) {
  requireRooster(input === ROOSTER_SEARCH, 'target');
  requireRooster(options && Object.keys(options).every(key => key === 'body'), 'headers');
  const body = options.body;
  requireRooster(body && Object.keys(body).sort().join(',') === 'filters,limit,page,query' &&
    Array.isArray(body.query) && body.query.length === 0 &&
    Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 50 &&
    Number.isInteger(body.page) && body.page >= 1 && body.page <= 25 &&
    body.filters && Object.keys(body.filters).join(',') === 'country' && body.filters.country === 'Sri Lanka', 'body');
  return JSON.stringify(body);
}
export function createRoosterTransport(options={}){return createPublicTransport({...options,buildRequest:(input,opts)=>({url:ROOSTER_SEARCH,method:'POST',payload:roosterRequest(input,opts),contentType:'application/json',type:'json',headers:{Origin:'https://rooster.jobs',Referer:'https://rooster.jobs/'}})});}
