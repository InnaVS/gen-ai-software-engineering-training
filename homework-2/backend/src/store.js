/** In-memory ticket store and classification decision log (no database). */
const tickets = new Map();
const classificationLog = [];

function getAll() {
  return [...tickets.values()];
}

function getById(id) {
  return tickets.get(id) || null;
}

function save(ticket) {
  tickets.set(ticket.id, ticket);
  return ticket;
}

function remove(id) {
  return tickets.delete(id);
}

/** Exact-match filtering on any combination of the supported fields. */
const FILTER_FIELDS = ['category', 'priority', 'status', 'assigned_to', 'customer_id'];

function filter(query = {}) {
  const active = FILTER_FIELDS.filter((f) => query[f] !== undefined && query[f] !== '');
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
  return getAll().filter((t) => {
    if (!active.every((f) => t[f] === query[f])) return false;
    if (search) {
      const haystack = `${t.subject} ${t.description} ${t.customer_name} ${t.customer_email}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

function logDecision(entry) {
  classificationLog.push({ timestamp: new Date().toISOString(), ...entry });
}

function getLog(ticketId) {
  return ticketId ? classificationLog.filter((e) => e.ticket_id === ticketId) : [...classificationLog];
}

/** Test helper: wipe all state. */
function reset() {
  tickets.clear();
  classificationLog.length = 0;
}

module.exports = { getAll, getById, save, remove, filter, logDecision, getLog, reset, FILTER_FIELDS };
