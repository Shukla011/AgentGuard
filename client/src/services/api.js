let token = sessionStorage.getItem('agentguard-token');

export function setToken(value) {
  token = value;
  if (value) sessionStorage.setItem('agentguard-token', value);
  else sessionStorage.removeItem('agentguard-token');
}
export const hasToken = () => Boolean(token);

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch((import.meta.env.VITE_API_URL ?? '') + '/api' + path, {
    method, body: body ? JSON.stringify(body) : undefined, headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = data.fields?.map(field => field.path.join('.') + ' — ' + field.message).join(' ');
    const error = new Error(details || data.message || 'Request failed (' + response.status + ').');
    error.status = response.status;
    throw error;
  }
  return data;
}
