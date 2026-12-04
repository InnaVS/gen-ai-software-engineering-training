/** End-to-end workflows across endpoints (Task 6). */
const request = require('supertest');
const { parseCsv } = require('../src/services/parsers');
const { freshApp, fixturePath, readFixture, validTicket } = require('./helpers');

let app;
beforeEach(() => {
  app = freshApp();
});

const importFixture = (name, query = '') => request(app).post(`/tickets/import${query}`).attach('file', fixturePath(name));

test('complete ticket lifecycle: create -> classify -> assign -> resolve -> close -> delete', async () => {
  const created = await request(app).post('/tickets').send(validTicket({
    subject: 'Payment failed', description: 'My credit card payment failed twice today, this is important.',
  }));
  expect(created.status).toBe(201);
  const id = created.body.id;

  const classified = await request(app).post(`/tickets/${id}/auto-classify`);
  expect(classified.body).toMatchObject({ category: 'billing_question', priority: 'high' });

  const assigned = await request(app).put(`/tickets/${id}`).send({ status: 'in_progress', assigned_to: 'agent.alice' });
  expect(assigned.body).toMatchObject({ status: 'in_progress', assigned_to: 'agent.alice', resolved_at: null });

  const waiting = await request(app).put(`/tickets/${id}`).send({ status: 'waiting_customer' });
  expect(waiting.body.status).toBe('waiting_customer');

  const resolved = await request(app).put(`/tickets/${id}`).send({ status: 'resolved' });
  expect(resolved.body.resolved_at).toEqual(expect.any(String));
  expect(new Date(resolved.body.updated_at) >= new Date(created.body.created_at)).toBe(true);

  const closed = await request(app).put(`/tickets/${id}`).send({ status: 'closed' });
  expect(closed.body.status).toBe('closed');
  expect(closed.body.classification.category).toBe('billing_question');

  expect((await request(app).delete(`/tickets/${id}`)).status).toBe(204);
  expect((await request(app).get(`/tickets/${id}`)).status).toBe(404);
});

test('bulk import with auto-classification matches the expected category and priority', async () => {
  const expected = parseCsv(readFixture('sample_tickets.csv'));
  const res = await importFixture('sample_tickets.csv', '?auto_classify=true');
  expect(res.body.successful).toBe(50);

  const tickets = await Promise.all(res.body.created_ids.map((id) => request(app).get(`/tickets/${id}`)));
  tickets.forEach(({ body: t }, i) => {
    expect(t.category).toBe(expected[i].category);
    expect(t.priority).toBe(expected[i].priority);
    expect(t.classification.confidence).toBeGreaterThan(0);
    expect(t.classification.confidence).toBeLessThanOrEqual(1);
    expect(t.classification.reasoning.length).toBeGreaterThan(0);
  });

  const log = (await request(app).get('/classification-log')).body;
  expect(log.filter((e) => e.trigger === 'on_create')).toHaveLength(50);
});

test('handles 25 concurrent creates and mixed concurrent reads/updates', async () => {
  const creates = await Promise.all(Array.from({ length: 25 }, (_, i) => request(app)
    .post('/tickets?auto_classify=true').send(validTicket({ customer_id: `CUST-${i}` }))));
  expect(creates.every((r) => r.status === 201)).toBe(true);
  const ids = creates.map((r) => r.body.id);
  expect(new Set(ids).size).toBe(25);

  const mixed = await Promise.all(ids.flatMap((id, i) => [
    request(app).get(`/tickets/${id}`),
    request(app).put(`/tickets/${id}`).send({ status: 'in_progress', assigned_to: `agent.${i % 3}` }),
    request(app).get('/tickets?status=new'),
  ]));
  expect(mixed.every((r) => r.status === 200)).toBe(true);

  const list = (await request(app).get('/tickets')).body;
  expect(list).toHaveLength(25);
  expect(list.every((t) => t.status === 'in_progress')).toBe(true);
});

test('combined filtering by category and priority (and status)', async () => {
  await importFixture('sample_tickets.csv', '?auto_classify=true');
  await importFixture('sample_tickets.json', '?auto_classify=true');
  await importFixture('sample_tickets.xml', '?auto_classify=true');
  const all = (await request(app).get('/tickets')).body;
  expect(all).toHaveLength(100);

  const combos = [['account_access', 'urgent'], ['bug_report', 'high'], ['feature_request', 'low'], ['other', 'medium']];
  for (const [category, priority] of combos) {
    const res = await request(app).get(`/tickets?category=${category}&priority=${priority}`);
    const expected = all.filter((t) => t.category === category && t.priority === priority);
    expect(res.body.map((t) => t.id).sort()).toEqual(expected.map((t) => t.id).sort());
    expect(res.body.length).toBeGreaterThan(0);
  }

  const triple = (await request(app).get('/tickets?category=billing_question&priority=medium&status=new')).body;
  expect(triple.every((t) => t.category === 'billing_question' && t.priority === 'medium' && t.status === 'new')).toBe(true);
  expect((await request(app).get('/tickets?category=other&priority=urgent')).body).toEqual([]);
});

test('multi-format import with invalid records keeps valid data and reports errors per file', async () => {
  const results = await Promise.all([
    importFixture('invalid_tickets.csv'), importFixture('invalid_tickets.json'), importFixture('invalid_tickets.xml'),
    importFixture('malformed.json'),
  ]);
  expect(results.map((r) => r.status)).toEqual([201, 201, 201, 400]);
  expect(results.slice(0, 3).map((r) => r.body.successful)).toEqual([1, 1, 1]);
  expect(results.slice(0, 3).reduce((n, r) => n + r.body.failed, 0)).toBe(12);

  const stored = (await request(app).get('/tickets')).body;
  expect(stored).toHaveLength(3);
  expect(stored.every((t) => t.customer_email === 'valid.user@example.com')).toBe(true);
});
