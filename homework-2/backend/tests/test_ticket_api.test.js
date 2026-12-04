/** API endpoint tests: CRUD, status codes, error format. */
const request = require('supertest');
const service = require('../src/services/ticketService');
const { freshApp, validTicket } = require('./helpers');

let app;
beforeEach(() => {
  app = freshApp();
});

const createTicket = (body = validTicket(), query = '') => request(app).post(`/tickets${query}`).send(body);

test('POST /tickets creates a ticket with server fields and defaults (201)', async () => {
  const res = await createTicket(validTicket({ tags: ['web'], metadata: { source: 'email', device_type: 'mobile' } }));
  expect(res.status).toBe(201);
  expect(res.body.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(res.body).toMatchObject({
    category: 'other', priority: 'medium', status: 'new', resolved_at: null, assigned_to: null,
    tags: ['web'], metadata: { source: 'email', device_type: 'mobile', browser: null }, classification: null,
  });
  expect(res.body.created_at).toBe(res.body.updated_at);
});

test('POST /tickets rejects invalid data with field-level details (400)', async () => {
  const res = await createTicket({ customer_email: 'nope', subject: 'x', description: 'short', priority: 'p0' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('Validation failed');
  const fields = res.body.details.map((d) => d.field);
  expect(fields).toEqual(expect.arrayContaining(['customer_id', 'customer_name', 'customer_email', 'description', 'priority']));
});

test('POST /tickets with malformed JSON returns 400', async () => {
  const res = await request(app).post('/tickets').set('Content-Type', 'application/json').send('{"broken":');
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: 'Request body is not valid JSON' });
});

test('POST /tickets?auto_classify=true classifies on creation', async () => {
  const res = await createTicket(validTicket({
    subject: 'Production down', description: 'Production down: every page shows an error since this morning.',
  }), '?auto_classify=true');
  expect(res.status).toBe(201);
  expect(res.body.priority).toBe('urgent');
  expect(res.body.category).toBe('technical_issue');
  expect(res.body.classification).toMatchObject({ overridden: false, priority: 'urgent' });
  expect(res.body).not.toHaveProperty('auto_classify');
});

test('GET /tickets lists tickets and supports filters', async () => {
  await createTicket(validTicket({ status: 'in_progress', assigned_to: 'agent.bob' }));
  await createTicket(validTicket({ customer_id: 'CUST-2' }));
  const all = await request(app).get('/tickets');
  expect(all.status).toBe(200);
  expect(all.body).toHaveLength(2);
  const filtered = await request(app).get('/tickets?status=in_progress&assigned_to=agent.bob');
  expect(filtered.body).toHaveLength(1);
  const searched = await request(app).get('/tickets?search=JANE.DOE');
  expect(searched.body).toHaveLength(2);
  const none = await request(app).get('/tickets?search=no-such-text');
  expect(none.body).toEqual([]);
});

test('GET /tickets/:id returns a ticket, 404 for unknown id', async () => {
  const { body: created } = await createTicket();
  const found = await request(app).get(`/tickets/${created.id}`);
  expect(found.status).toBe(200);
  expect(found.body).toEqual(created);
  const missing = await request(app).get('/tickets/does-not-exist');
  expect(missing.status).toBe(404);
  expect(missing.body.error).toMatch(/not found/);
});

test('PUT /tickets/:id updates fields and manages resolved_at', async () => {
  const { body: created } = await createTicket();
  const resolved = await request(app).put(`/tickets/${created.id}`)
    .send({ status: 'resolved', assigned_to: 'agent.alice', id: 'hacked', metadata: { browser: 'Firefox' } });
  expect(resolved.status).toBe(200);
  expect(resolved.body.id).toBe(created.id);
  expect(resolved.body.resolved_at).not.toBeNull();
  expect(resolved.body.metadata).toMatchObject({ source: 'api', browser: 'Firefox' });

  const closed = await request(app).put(`/tickets/${created.id}`).send({ status: 'closed' });
  expect(closed.body.resolved_at).toBe(resolved.body.resolved_at);

  const reopened = await request(app).put(`/tickets/${created.id}`).send({ status: 'in_progress', assigned_to: '  ' });
  expect(reopened.body.resolved_at).toBeNull();
  expect(reopened.body.assigned_to).toBeNull(); // blank assignee = unassigned, same as on create
});

test('PUT /tickets/:id rejects invalid updates (400) and unknown ids (404)', async () => {
  const { body: created } = await createTicket();
  const bad = await request(app).put(`/tickets/${created.id}`).send({ status: 'done', subject: '' });
  expect(bad.status).toBe(400);
  expect(bad.body.details.map((d) => d.field)).toEqual(expect.arrayContaining(['status', 'subject']));
  const notObject = await request(app).put(`/tickets/${created.id}`).send([1, 2]);
  expect(notObject.status).toBe(400);
  const missing = await request(app).put('/tickets/unknown').send({ status: 'closed' });
  expect(missing.status).toBe(404);
});

test('DELETE /tickets/:id returns 204, then 404', async () => {
  const { body: created } = await createTicket();
  const del = await request(app).delete(`/tickets/${created.id}`);
  expect(del.status).toBe(204);
  expect(del.text).toBe('');
  expect((await request(app).get(`/tickets/${created.id}`)).status).toBe(404);
  expect((await request(app).delete(`/tickets/${created.id}`)).status).toBe(404);
});

test('POST /tickets/:id/auto-classify returns the classification result', async () => {
  const { body: created } = await createTicket(validTicket({
    subject: 'Refund please', description: 'I was charged twice, please refund the payment asap.',
  }));
  const res = await request(app).post(`/tickets/${created.id}/auto-classify`);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ ticket_id: created.id, category: 'billing_question', priority: 'high' });
  expect(res.body.confidence).toBeGreaterThan(0);
  expect(res.body.confidence).toBeLessThanOrEqual(1);
  expect(typeof res.body.reasoning).toBe('string');
  expect(res.body.keywords_found).toEqual(expect.arrayContaining(['refund', 'asap']));
  expect((await request(app).post('/tickets/unknown/auto-classify')).status).toBe(404);
});

test('health, unknown routes, oversized bodies and unexpected errors use the JSON error format', async () => {
  expect((await request(app).get('/health')).body).toEqual({ status: 'ok' });

  const unknown = await request(app).get('/nope');
  expect(unknown.status).toBe(404);
  expect(unknown.body.error).toBe('Route GET /nope not found');

  const huge = await request(app).post('/tickets').set('Content-Type', 'application/json')
    .send(JSON.stringify({ description: 'x'.repeat(6 * 1024 * 1024) }));
  expect(huge.status).toBe(413);

  const spy = jest.spyOn(service, 'list').mockImplementation(() => { throw new Error('boom'); });
  const crash = await request(app).get('/tickets');
  spy.mockRestore();
  expect(crash.status).toBe(500);
  expect(crash.body).toEqual({ error: 'Internal server error' });
});
