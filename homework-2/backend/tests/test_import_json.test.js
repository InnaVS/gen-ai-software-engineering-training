/** JSON import: arrays, wrapped objects, partial failures and malformed files. */
const request = require('supertest');
const { parseJson } = require('../src/services/parsers');
const { freshApp, fixturePath, readFixture, validTicket } = require('./helpers');

let app;
beforeEach(() => {
  app = freshApp();
});

test('imports all 20 sample JSON tickets with tags and metadata intact', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('sample_tickets.json'));
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ format: 'json', total: 20, successful: 20, failed: 0 });
  const source = JSON.parse(readFixture('sample_tickets.json'))[0];
  const stored = (await request(app).get(`/tickets/${res.body.created_ids[0]}`)).body;
  expect(stored.tags).toEqual(source.tags);
  expect(stored.metadata).toEqual(source.metadata);
});

test('accepts an object with a "tickets" array and normalizes flat metadata and string tags', () => {
  expect(parseJson(JSON.stringify({ tickets: [validTicket()] }))).toEqual([validTicket()]);

  const [record] = parseJson(JSON.stringify([validTicket({
    source: 'email', metadata_browser: 'Firefox', device_type: 'mobile', tags: 'vip; eu|beta',
  })]));
  expect(record.metadata).toEqual({ source: 'email', browser: 'Firefox', device_type: 'mobile' });
  expect(record.tags).toEqual(['vip', 'eu', 'beta']);
  expect(record).not.toHaveProperty('source');

  // Nested metadata wins over flat keys; wrong types are kept for validation to report.
  const [nested] = parseJson(JSON.stringify([validTicket({ source: 'chat', metadata: { source: 'phone' }, tags: 7 })]));
  expect(nested.metadata).toEqual({ source: 'phone' });
  expect(nested.tags).toBe(7);
});

test('reports invalid JSON records, including non-object entries', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('invalid_tickets.json'));
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ total: 5, successful: 1, failed: 4 });
  const byRecord = Object.fromEntries(res.body.errors.map((e) => [e.record, e.errors.map((x) => x.field)]));
  expect(byRecord[2]).toEqual(['customer_email']);
  expect(byRecord[3]).toEqual(['tags', 'metadata.source', 'metadata.device_type']);
  expect(byRecord[5]).toEqual(['body']);
});

test('malformed JSON and non-array JSON return 400', async () => {
  const malformed = await request(app).post('/tickets/import').attach('file', fixturePath('malformed.json'));
  expect(malformed.status).toBe(400);
  expect(malformed.body.error).toMatch(/^Malformed JSON/);
  const notArray = await request(app).post('/tickets/import').attach('file', fixturePath('not_array.json'));
  expect(notArray.status).toBe(400);
  expect(notArray.body.error).toMatch(/must be an array/);
});

test('accepts a raw application/json body, and fails with 400 when every record is invalid', async () => {
  const ok = await request(app).post('/tickets/import?auto_classify=1').send([validTicket(), validTicket()]);
  expect(ok.status).toBe(201);
  expect(ok.body.successful).toBe(2);
  const stored = (await request(app).get('/tickets')).body;
  expect(stored.every((t) => t.classification !== null)).toBe(true);

  const allBad = await request(app).post('/tickets/import').send([{ subject: 'x' }]);
  expect(allBad.status).toBe(400);
  expect(allBad.body).toMatchObject({ total: 1, successful: 0, failed: 1 });
});
