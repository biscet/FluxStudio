const API_BASE =
  typeof document === 'undefined' ? '' : document.querySelector('meta[name="studio-api-base"]')?.content || '';
async function api(path, options = {}, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const result = await fetch(API_BASE + path, { ...options, cache: 'no-store', signal: controller.signal });
    const body = await result.text();
    let data;
    try {
      data = body ? JSON.parse(body) : {};
    } catch {
      data = {};
    }
    if (!result.ok) {
      const error = new Error(data.error?.message || data.error || `HTTP ${result.status}`);
      error.status = result.status;
      error.detail = data;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
const post = (path, data, timeout) =>
  api(
    path,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) },
    timeout,
  );
export { api, post, API_BASE };
