/**
 * Performance benchmarks. Limits are generous (CI machines vary); measured
 * timings are printed at the end so they can be copied into TESTING_GUIDE.md.
 */
const request = require('supertest');
const service = require('../src/services/ticketService');
const { classify } = require('../src/services/classifier');
const { generate } = require('../scripts/generate-sample-data');
const { freshApp, fixturePath, validTicket } = require('./helpers');

const results = [];
async function measure(name, limitMs, fn) {
  const start = process.hrtime.bigint();
  await fn();
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  results.push({ benchmark: name, ms: Math.round(ms * 10) / 10, limit_ms: limitMs });
  expect(ms).toBeLessThan(limitMs);
}

let app;
beforeEach(() => {
  app = freshApp();
});

afterAll(() => {
  if (process.env.PRINT_BENCHMARKS) console.table(results);
});

test('classifies 1,000 tickets in under 500 ms', async () => {
  const tickets = generate(1000, 42);
  await measure('classify 1,000 tickets', 500, () => {
    tickets.forEach((t) => classify(t));
  });
});

test('creates 200 tickets via the API in under 3 s', async () => {
  await measure('200 sequential POST /tickets', 3000, async () => {
    for (let i = 0; i < 200; i += 1) {
      const res = await request(app).post('/tickets?auto_classify=true').send(validTicket({ customer_id: `P-${i}` }));
      expect(res.status).toBe(201);
    }
  });
});

test('imports the 50-row CSV with auto-classification in under 500 ms', async () => {
  await measure('import 50-row CSV + classify', 500, async () => {
    const res = await request(app).post('/tickets/import?auto_classify=true').attach('file', fixturePath('sample_tickets.csv'));
    expect(res.body.successful).toBe(50);
  });
});

test('filters 5,000 stored tickets in under 300 ms', async () => {
  generate(5000, 7).forEach((t) => service.create(t));
  await measure('GET /tickets filtered (5,000 stored)', 300, async () => {
    const res = await request(app).get('/tickets?category=bug_report&priority=high&status=new');
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
  });
});

test('serves 50 concurrent mixed requests in under 3 s', async () => {
  const { body: seed } = await request(app).post('/tickets').send(validTicket());
  await measure('50 concurrent mixed requests', 3000, async () => {
    const responses = await Promise.all(Array.from({ length: 50 }, (_, i) => {
      if (i % 3 === 0) return request(app).post('/tickets').send(validTicket({ customer_id: `C-${i}` }));
      if (i % 3 === 1) return request(app).get(`/tickets/${seed.id}`);
      return request(app).post(`/tickets/${seed.id}/auto-classify`);
    }));
    expect(responses.every((r) => r.status < 300)).toBe(true);
  });
});
