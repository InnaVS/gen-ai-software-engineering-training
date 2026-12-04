/**
 * Ticket model: enums, validation and construction.
 *
 * validateTicket() returns a list of { field, message } errors (empty = valid),
 * so the same rules serve single-ticket requests and bulk import rows.
 */
const crypto = require('crypto');

const CATEGORIES = [
  'account_access',
  'technical_issue',
  'billing_question',
  'feature_request',
  'bug_report',
  'other',
];
const PRIORITIES = ['urgent', 'high', 'medium', 'low'];
const STATUSES = ['new', 'in_progress', 'waiting_customer', 'resolved', 'closed'];
const SOURCES = ['web_form', 'email', 'api', 'chat', 'phone'];
const DEVICE_TYPES = ['desktop', 'mobile', 'tablet'];

const REQUIRED_STRINGS = ['customer_id', 'customer_email', 'customer_name', 'subject', 'description'];

// Pragmatic email check: one @, no spaces, a dot in the domain part.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Fields a client may set; everything else (id, timestamps, classification) is server-owned. */
const WRITABLE_FIELDS = [
  ...REQUIRED_STRINGS,
  'category',
  'priority',
  'status',
  'assigned_to',
  'tags',
  'metadata',
];

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function checkEnum(errors, field, value, allowed) {
  if (value !== undefined && value !== null && !allowed.includes(value)) {
    errors.push({ field, message: `${field} must be one of: ${allowed.join(', ')}` });
  }
}

function checkLength(errors, field, value, min, max) {
  if (!isNonEmptyString(value)) return; // already reported as "required"
  const length = value.trim().length;
  if (length < min || length > max) {
    errors.push({ field, message: `${field} must be between ${min} and ${max} characters` });
  }
}

/**
 * Validate a complete ticket candidate (after defaults/merging).
 * @returns {{field: string, message: string}[]}
 */
function validateTicket(data) {
  const errors = [];

  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return [{ field: 'body', message: 'Ticket must be a JSON object' }];
  }

  for (const field of REQUIRED_STRINGS) {
    if (!isNonEmptyString(data[field])) {
      errors.push({ field, message: `${field} is required and must be a non-empty string` });
    }
  }

  if (isNonEmptyString(data.customer_email) && !EMAIL_RE.test(data.customer_email.trim())) {
    errors.push({ field: 'customer_email', message: 'customer_email must be a valid email address' });
  }
  checkLength(errors, 'subject', data.subject, 1, 200);
  checkLength(errors, 'description', data.description, 10, 2000);

  checkEnum(errors, 'category', data.category, CATEGORIES);
  checkEnum(errors, 'priority', data.priority, PRIORITIES);
  checkEnum(errors, 'status', data.status, STATUSES);

  if (data.assigned_to !== undefined && data.assigned_to !== null && typeof data.assigned_to !== 'string') {
    errors.push({ field: 'assigned_to', message: 'assigned_to must be a string or null' });
  }

  if (data.tags !== undefined && (!Array.isArray(data.tags) || data.tags.some((t) => typeof t !== 'string'))) {
    errors.push({ field: 'tags', message: 'tags must be an array of strings' });
  }

  if (data.metadata !== undefined && data.metadata !== null) {
    if (typeof data.metadata !== 'object' || Array.isArray(data.metadata)) {
      errors.push({ field: 'metadata', message: 'metadata must be an object' });
    } else {
      checkEnum(errors, 'metadata.source', data.metadata.source, SOURCES);
      checkEnum(errors, 'metadata.device_type', data.metadata.device_type, DEVICE_TYPES);
      if (data.metadata.browser !== undefined && data.metadata.browser !== null
        && typeof data.metadata.browser !== 'string') {
        errors.push({ field: 'metadata.browser', message: 'metadata.browser must be a string' });
      }
    }
  }

  return errors;
}

/** Keep only client-writable fields and trim strings. */
function pickWritable(input) {
  const out = {};
  for (const field of WRITABLE_FIELDS) {
    if (input[field] !== undefined) {
      out[field] = typeof input[field] === 'string' ? input[field].trim() : input[field];
    }
  }
  if (out.assigned_to === '') out.assigned_to = null; // blank assignee = unassigned
  return out;
}

/** Turn validated input into a full ticket with server-generated fields and defaults. */
function buildTicket(input, { source = 'api' } = {}) {
  const now = new Date().toISOString();
  const fields = pickWritable(input);
  return {
    id: crypto.randomUUID(),
    customer_id: fields.customer_id,
    customer_email: fields.customer_email,
    customer_name: fields.customer_name,
    subject: fields.subject,
    description: fields.description,
    category: fields.category || 'other',
    priority: fields.priority || 'medium',
    status: fields.status || 'new',
    created_at: now,
    updated_at: now,
    resolved_at: ['resolved', 'closed'].includes(fields.status) ? now : null,
    assigned_to: fields.assigned_to || null,
    tags: fields.tags || [],
    metadata: {
      source: source,
      browser: null,
      device_type: null,
      ...(fields.metadata || {}),
    },
    classification: null,
  };
}

/**
 * Merge an update into an existing ticket. Sets resolved_at when the status
 * moves into resolved/closed and clears it when the ticket is reopened.
 */
function applyUpdate(existing, input) {
  const fields = pickWritable(input);
  const updated = {
    ...existing,
    ...fields,
    metadata: { ...existing.metadata, ...(fields.metadata || {}) },
    updated_at: new Date().toISOString(),
  };

  const wasDone = ['resolved', 'closed'].includes(existing.status);
  const isDone = ['resolved', 'closed'].includes(updated.status);
  if (isDone && !wasDone) updated.resolved_at = updated.updated_at;
  if (!isDone) updated.resolved_at = null;

  return updated;
}

module.exports = {
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  SOURCES,
  DEVICE_TYPES,
  validateTicket,
  pickWritable,
  buildTicket,
  applyUpdate,
};
