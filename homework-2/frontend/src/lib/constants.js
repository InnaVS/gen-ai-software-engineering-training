/** Enum values mirror the backend model (backend/src/models/ticket.js). */
export const CATEGORIES = [
  { value: 'account_access', label: 'Account access' },
  { value: 'technical_issue', label: 'Technical issue' },
  { value: 'billing_question', label: 'Billing question' },
  { value: 'feature_request', label: 'Feature request' },
  { value: 'bug_report', label: 'Bug report' },
  { value: 'other', label: 'Other' },
];

export const PRIORITIES = [
  { value: 'urgent', label: 'Urgent' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'waiting_customer', label: 'Waiting on customer' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
];

export const SOURCES = [
  { value: 'web_form', label: 'Web form' },
  { value: 'email', label: 'Email' },
  { value: 'api', label: 'API' },
  { value: 'chat', label: 'Chat' },
  { value: 'phone', label: 'Phone' },
];

export const DEVICE_TYPES = [
  { value: 'desktop', label: 'Desktop' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'tablet', label: 'Tablet' },
];

export const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

export const OPEN_STATUSES = ['new', 'in_progress', 'waiting_customer'];

export function labelOf(options, value) {
  return options.find((o) => o.value === value)?.label ?? value ?? '—';
}
