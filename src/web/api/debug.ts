import type {
  DebugFetchRequest,
  DebugFetchResponse,
} from '../../api/contracts/debug.js';

export async function runDebugFetch(
  payload: DebugFetchRequest,
): Promise<DebugFetchResponse> {
  const response = await fetch('/debug/fetch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || 'Debug fetch failed');
  }

  return result as DebugFetchResponse;
}