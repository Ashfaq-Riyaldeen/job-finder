import { probeRooster } from './rooster.mjs';
import { createRoosterTransport } from './rooster-transport.mjs';
import { readSourceStatus, statusArgument } from './source-status.mjs';
// Explicit diagnostic only: five public rows, no files, browser, or publishing.
const status=await readSourceStatus(statusArgument(process.argv.slice(2)));
const result = await probeRooster({request:createRoosterTransport({nextAllowedAt:status.streams?.['rooster/technology']?.nextAllowedAt})});
console.log(JSON.stringify(result));
if (!result.reachable) process.exitCode = 1;
