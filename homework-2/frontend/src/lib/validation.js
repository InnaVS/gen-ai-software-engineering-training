/**
 * Client-side ticket form validation. Rules mirror the backend so users get
 * instant feedback; the server still validates and its errors are mapped back
 * onto the same fields (see serverErrorsToFields).
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LIMITS = {
  subject: { min: 1, max: 200 },
  description: { min: 10, max: 2000 },
};

export const EMPTY_FORM = {
  customer_name: '',
  customer_email: '',
  customer_id: '',
  subject: '',
  description: '',
  category: 'other',
  priority: 'medium',
  status: 'new',
  assigned_to: '',
  tags: '',
  source: 'web_form',
  browser: '',
  device_type: '',
};

/** @returns {Record<string, string>} field -> message (empty object = valid) */
export function validateTicketForm(values) {
  const errors = {};
  const required = (field, label) => {
    if (!values[field].trim()) errors[field] = `${label} is required`;
  };

  required('customer_name', 'Customer name');
  required('customer_id', 'Customer ID');

  const email = values.customer_email.trim();
  if (!email) errors.customer_email = 'Email is required';
  else if (!EMAIL_RE.test(email)) errors.customer_email = 'Enter a valid email address, like name@example.com';

  const subject = values.subject.trim();
  if (!subject) errors.subject = 'Subject is required';
  else if (subject.length > LIMITS.subject.max) {
    errors.subject = `Keep the subject to ${LIMITS.subject.max} characters or fewer`;
  }

  const description = values.description.trim();
  if (!description) errors.description = 'Description is required';
  else if (description.length < LIMITS.description.min) {
    errors.description = `Add a bit more detail: at least ${LIMITS.description.min} characters`;
  } else if (description.length > LIMITS.description.max) {
    errors.description = `Keep the description to ${LIMITS.description.max} characters or fewer`;
  }

  return errors;
}

export function parseTags(text) {
  return [...new Set(text.split(',').map((t) => t.trim()).filter(Boolean))];
}

/** Form values -> API payload. Category/priority are left out when auto-classify decides them. */
export function toPayload(values, { includeClassification = true } = {}) {
  const payload = {
    customer_name: values.customer_name.trim(),
    customer_email: values.customer_email.trim(),
    customer_id: values.customer_id.trim(),
    subject: values.subject.trim(),
    description: values.description.trim(),
    status: values.status,
    assigned_to: values.assigned_to.trim() || null,
    tags: parseTags(values.tags),
    metadata: {
      source: values.source || undefined,
      browser: values.browser.trim() || null,
      device_type: values.device_type || null,
    },
  };
  if (includeClassification) {
    payload.category = values.category;
    payload.priority = values.priority;
  }
  return payload;
}

/** API ticket -> form values. */
export function fromTicket(ticket) {
  return {
    customer_name: ticket.customer_name ?? '',
    customer_email: ticket.customer_email ?? '',
    customer_id: ticket.customer_id ?? '',
    subject: ticket.subject ?? '',
    description: ticket.description ?? '',
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    assigned_to: ticket.assigned_to ?? '',
    tags: (ticket.tags || []).join(', '),
    source: ticket.metadata?.source ?? '',
    browser: ticket.metadata?.browser ?? '',
    device_type: ticket.metadata?.device_type ?? '',
  };
}

/** Server details [{field: 'metadata.source', message}] -> { source: message }. */
export function serverErrorsToFields(details = []) {
  return Object.fromEntries(details.map((d) => [d.field.replace(/^metadata\./, ''), d.message]));
}
