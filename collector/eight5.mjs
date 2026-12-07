// Intentionally no live transport: robots.txt excludes /api/ and metadata reuse
// permission has not been verified. No environment variable can bypass this gate.
export const PERMISSION_REASON = 'Eight5 automated access and listing metadata reuse permission remain unverified.';
export async function collectEight5() {
  return { outcome: 'source-unavailable', complete: false, items: [], message: PERMISSION_REASON };
}
