/** Auto-classification: categories, priority rules, confidence, override and logging. */
const request = require('supertest');
const { classify } = require('../src/services/classifier');
const { freshApp, validTicket } = require('./helpers');

const cls = (subject, description = '') => classify({ subject, description });

test('account_access: login, password and 2FA problems', () => {
  expect(cls('Cannot log in', 'Password reset link expired').category).toBe('account_access');
  expect(cls('2FA code rejected', 'My verification code never works').category).toBe('account_access');
});

test('billing_question: payments, invoices and refunds', () => {
  expect(cls('Refund request', 'I was charged twice for my subscription, please refund').category).toBe('billing_question');
  expect(cls('Invoice', 'Need an invoice for last payment').category).toBe('billing_question');
});

test('feature_request: enhancements and suggestions', () => {
  expect(cls('Enhancement idea', 'It would be nice to add support for dark mode').category).toBe('feature_request');
});

test('bug_report wins over technical_issue when reproduction steps are given', () => {
  const r = cls('Crash on save', 'Steps to reproduce: click save. Expected behavior: saved. Actual behavior: error.');
  expect(r.category).toBe('bug_report');
  expect(cls('App crashes', 'The app crashes with an error on startup').category).toBe('technical_issue');
});

test('no keywords: category "other", priority "medium", low confidence', () => {
  const r = cls('Hello', 'Do you have an office in Berlin?');
  expect(r).toMatchObject({ category: 'other', priority: 'medium', confidence: 0.4, keywords_found: [] });
  expect(r.reasoning).toMatch(/defaulted to "other".*defaulted to "medium"/);
});

test('priority rules: urgent, high and low keywords', () => {
  for (const text of ["I can't access anything", 'critical failure', 'production down', 'security hole']) {
    expect(cls(text).priority).toBe('urgent');
  }
  for (const text of ['important client', 'this is blocking us', 'please fix asap']) {
    expect(cls(text).priority).toBe('high');
  }
  for (const text of ['minor thing', 'cosmetic issue', 'a suggestion']) {
    expect(cls(text).priority).toBe('low');
  }
  expect(cls('critical but minor').priority).toBe('urgent'); // most severe rule wins
});

test('whole-word matching and negation are respected', () => {
  expect(cls('debugging tips', 'any advice on debugging').category).toBe('other');
  expect(cls('Question', 'This is not urgent at all').priority).toBe('medium');
  expect(cls('Question', 'There is no security issue here').priority).toBe('medium');
  // A phrase is counted once: "steps to reproduce" does not also count as "reproduce"...
  expect(cls('Bug', 'Steps to reproduce: open the page').keywords_found).toEqual(['steps to reproduce', 'bug']);
  // ...but a separate occurrence still does.
  expect(cls('Steps to reproduce', 'I can reproduce it').keywords_found).toEqual(['steps to reproduce', 'reproduce']);
});

test('confidence is in 0..1 and grows with more matching keywords', () => {
  const one = cls('login', '');
  const many = cls('login password 2fa', 'locked out, critical, security');
  for (const r of [one, many]) {
    expect(r.confidence).toBeGreaterThan(0);
    expect(r.confidence).toBeLessThanOrEqual(1);
  }
  expect(many.confidence).toBeGreaterThan(one.confidence);
  expect(many.category_confidence).toBe(0.95);
  // 0.70 and 0.85 average to 0.775, which must round to 0.78 (not 0.77 from float error).
  const mixed = cls('Pricing question', 'just a minor typo');
  expect([mixed.category_confidence, mixed.priority_confidence, mixed.confidence]).toEqual([0.7, 0.85, 0.78]);
  expect(new Set(many.keywords_found).size).toBe(many.keywords_found.length);
});

test('auto-classify stores the result, manual override is flagged and re-classify resets it', async () => {
  const app = freshApp();
  const { body: t } = await request(app).post('/tickets').send(validTicket({
    subject: 'Invoice question', description: 'Where can I download my invoice? Not important.',
  }));
  await request(app).post(`/tickets/${t.id}/auto-classify`);
  const classified = (await request(app).get(`/tickets/${t.id}`)).body;
  expect(classified.category).toBe('billing_question');
  expect(classified.classification).toMatchObject({ category: 'billing_question', overridden: false });

  // Same values with surrounding spaces are not an override.
  const same = (await request(app).put(`/tickets/${t.id}`).send({ priority: ' medium ', category: 'billing_question ' })).body;
  expect(same.classification.overridden).toBe(false);

  const overridden = (await request(app).put(`/tickets/${t.id}`).send({ priority: 'urgent', category: 'billing_question' })).body;
  expect(overridden.priority).toBe('urgent');
  expect(overridden.classification).toMatchObject({ overridden: true, overridden_fields: ['priority'] });

  const unchanged = (await request(app).put(`/tickets/${t.id}`).send({ status: 'in_progress' })).body;
  expect(unchanged.classification.overridden_fields).toEqual(['priority']);

  const again = await request(app).post(`/tickets/${t.id}/auto-classify`);
  expect(again.body.priority).toBe('medium');
  expect((await request(app).get(`/tickets/${t.id}`)).body.classification.overridden).toBe(false);
});

test('every decision is logged and retrievable per ticket and globally', async () => {
  const app = freshApp();
  const { body: a } = await request(app).post('/tickets?auto_classify=true').send(validTicket({ subject: 'Login broken' }));
  const { body: b } = await request(app).post('/tickets').send(validTicket());
  await request(app).put(`/tickets/${a.id}`).send({ category: 'other' });
  await request(app).post(`/tickets/${b.id}/auto-classify`);

  const logA = (await request(app).get(`/tickets/${a.id}/classification-log`)).body;
  expect(logA.map((e) => e.action)).toEqual(['auto_classify', 'manual_override']);
  expect(logA[0]).toMatchObject({ trigger: 'on_create', category: 'account_access', timestamp: expect.any(String) });
  expect(logA[1]).toMatchObject({ fields: ['category'], previous: { category: 'account_access' }, new: { category: 'other' } });

  const all = (await request(app).get('/classification-log')).body;
  expect(all).toHaveLength(3);
  expect(all[2]).toMatchObject({ ticket_id: b.id, trigger: 'manual_request' });
  expect((await request(app).get('/tickets/unknown/classification-log')).status).toBe(404);
});
