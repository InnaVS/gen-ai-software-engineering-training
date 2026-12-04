/** Ticket model: validation rules, construction and updates. */
const { validateTicket, buildTicket, applyUpdate, pickWritable } = require('../src/models/ticket');
const { validTicket } = require('./helpers');

const fieldsOf = (errors) => errors.map((e) => e.field);

test('a complete valid ticket has no errors', () => {
  expect(validateTicket(validTicket({
    category: 'bug_report', priority: 'low', status: 'waiting_customer', assigned_to: 'agent.chen',
    tags: ['a', 'b'], metadata: { source: 'chat', browser: 'Safari', device_type: 'tablet' },
  }))).toEqual([]);
});

test('missing or blank required fields are reported once each', () => {
  const errors = validateTicket({ customer_email: '  ', subject: '' });
  expect(fieldsOf(errors).sort()).toEqual(
    ['customer_email', 'customer_id', 'customer_name', 'description', 'subject'].sort(),
  );
});

test('customer_email must be a valid address', () => {
  for (const email of ['plainaddress', 'a@b', '@example.com', 'a b@example.com', 'a@@example.com']) {
    expect(fieldsOf(validateTicket(validTicket({ customer_email: email })))).toEqual(['customer_email']);
  }
  expect(validateTicket(validTicket({ customer_email: 'first.last+tag@sub.example.co' }))).toEqual([]);
});

test('subject must be 1-200 characters', () => {
  expect(validateTicket(validTicket({ subject: 'x'.repeat(200) }))).toEqual([]);
  expect(fieldsOf(validateTicket(validTicket({ subject: 'x'.repeat(201) })))).toEqual(['subject']);
});

test('description must be 10-2000 characters', () => {
  expect(validateTicket(validTicket({ description: 'x'.repeat(10) }))).toEqual([]);
  expect(validateTicket(validTicket({ description: 'x'.repeat(2000) }))).toEqual([]);
  expect(fieldsOf(validateTicket(validTicket({ description: 'x'.repeat(9) })))).toEqual(['description']);
  expect(fieldsOf(validateTicket(validTicket({ description: 'x'.repeat(2001) })))).toEqual(['description']);
});

test('category, priority, status and metadata enums are enforced', () => {
  const errors = validateTicket(validTicket({
    category: 'hardware', priority: 'p1', status: 'open', metadata: { source: 'fax', device_type: 'watch' },
  }));
  expect(fieldsOf(errors)).toEqual(['category', 'priority', 'status', 'metadata.source', 'metadata.device_type']);
  expect(errors[0].message).toContain('account_access');
});

test('tags, assigned_to and metadata types are checked', () => {
  expect(fieldsOf(validateTicket(validTicket({ tags: 'one,two' })))).toEqual(['tags']);
  expect(fieldsOf(validateTicket(validTicket({ tags: ['ok', 3] })))).toEqual(['tags']);
  expect(fieldsOf(validateTicket(validTicket({ assigned_to: 42 })))).toEqual(['assigned_to']);
  expect(fieldsOf(validateTicket(validTicket({ metadata: 'web' })))).toEqual(['metadata']);
  expect(fieldsOf(validateTicket(validTicket({ metadata: { browser: 9 } })))).toEqual(['metadata.browser']);
  expect(validateTicket(validTicket({ assigned_to: null, metadata: null }))).toEqual([]);
  expect(validateTicket(null)).toEqual([{ field: 'body', message: 'Ticket must be a JSON object' }]);
  expect(validateTicket([])).toHaveLength(1);
});

test('buildTicket fills defaults, trims strings and ignores server-owned fields', () => {
  const input = validTicket({ subject: '  Padded subject  ', id: 'client-id', created_at: '2000-01-01', extra: 1 });
  expect(pickWritable(input)).not.toHaveProperty('extra');
  const ticket = buildTicket(input, { source: 'email' });
  expect(ticket.id).not.toBe('client-id');
  expect(ticket.subject).toBe('Padded subject');
  expect(ticket.created_at).not.toBe('2000-01-01');
  expect(ticket).toMatchObject({ category: 'other', priority: 'medium', status: 'new', tags: [], resolved_at: null });
  expect(ticket.metadata.source).toBe('email');
  const closed = buildTicket(validTicket({ status: 'closed' }));
  expect(closed.resolved_at).toBe(closed.created_at);
});

test('applyUpdate merges metadata and tracks resolved_at transitions', () => {
  const base = buildTicket(validTicket({ metadata: { source: 'chat', browser: 'Edge' } }));
  const resolved = applyUpdate(base, { status: 'resolved', metadata: { device_type: 'mobile' } });
  expect(resolved.metadata).toEqual({ source: 'chat', browser: 'Edge', device_type: 'mobile' });
  expect(resolved.resolved_at).toBe(resolved.updated_at);
  expect(applyUpdate(resolved, { status: 'closed' }).resolved_at).toBe(resolved.resolved_at);
  expect(applyUpdate(resolved, { status: 'new' }).resolved_at).toBeNull();
  expect(base.status).toBe('new'); // original object is not mutated
});
