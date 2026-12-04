/**
 * Thin fetch wrapper for the ticket API.
 * Every failure becomes an ApiError with a human-readable message, the HTTP
 * status (0 = network error) and the server's field-level details, if any.
 */
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, status, details = [], data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.data = data;
  }
}

async function request(path, { method = 'GET', query, body, form, signal } = {}) {
  const url = new URL(BASE + path, window.location.origin);
  Object.entries(query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  });

  const init = { method, signal, headers: { Accept: 'application/json' } };
  if (form) {
    init.body = form; // browser sets the multipart boundary
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Cannot reach the API server. Make sure the backend is running on port 3000.', 0);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.error || `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, data?.details || [], data);
  }
  return data;
}

export const api = {
  health: (signal) => request('/health', { signal }),
  listTickets: (filters, signal) => request('/tickets', { query: filters, signal }),
  getTicket: (id, signal) => request(`/tickets/${encodeURIComponent(id)}`, { signal }),
  createTicket: (ticket, { autoClassify = false } = {}) =>
    request('/tickets', { method: 'POST', body: ticket, query: { auto_classify: autoClassify ? 'true' : undefined } }),
  updateTicket: (id, changes) => request(`/tickets/${encodeURIComponent(id)}`, { method: 'PUT', body: changes }),
  deleteTicket: (id) => request(`/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  autoClassify: (id) => request(`/tickets/${encodeURIComponent(id)}/auto-classify`, { method: 'POST' }),
  classificationLog: (id, signal) => request(`/tickets/${encodeURIComponent(id)}/classification-log`, { signal }),

  /** Returns the import summary; a 400 where every record failed still carries a summary. */
  async importFile(file, { autoClassify = false } = {}) {
    const form = new FormData();
    form.append('file', file);
    try {
      return await request('/tickets/import', {
        method: 'POST', form, query: { auto_classify: autoClassify ? 'true' : undefined },
      });
    } catch (err) {
      if (err instanceof ApiError && err.data && typeof err.data.total === 'number') return err.data;
      throw err;
    }
  },
};
