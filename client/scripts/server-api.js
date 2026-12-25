let onSignedOut = () => {};
export const whenSignedOut = (action) => { onSignedOut = action; };

/** Calls the server. Throws an error with a readable message, and `status` and `data` when the server answered. */
export async function api(method, path, body, options = {}) {
  const reading = method === 'GET';
  let response;
  try {
    response = await fetch(`/api/${path}`, { method, headers: reading ? {} : { 'content-type': 'application/json' }, body: reading ? undefined : JSON.stringify(body || {}), ...options });
  } catch { throw Object.assign(new Error('Can’t reach the server. Check that it is running.'), { offline: true }); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) onSignedOut();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: response.status, data });
  return data;
}
