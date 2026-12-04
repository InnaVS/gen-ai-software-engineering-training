/** CSV import: parsing, normalization, partial failures and malformed files. */
const request = require('supertest');
const { parseCsv } = require('../src/services/parsers');
const { freshApp, fixturePath, readFixture } = require('./helpers');

let app;
beforeEach(() => {
  app = freshApp();
});

test('parses the 50-row sample into normalized ticket records', () => {
  const records = parseCsv(readFixture('sample_tickets.csv'));
  expect(records).toHaveLength(50);
  const first = records[0];
  expect(Array.isArray(first.tags)).toBe(true);
  expect(first.metadata).toEqual(expect.objectContaining({ source: expect.any(String), device_type: expect.any(String) }));
  // Descriptions with quotes and commas survive CSV quoting.
  expect(records.some((r) => r.description.includes('"invalid credentials"'))).toBe(true);
});

test('normalizes headers, blank cells, BOM and tag separators', () => {
  const csv = '﻿Customer_ID , Customer_Email,customer_name,subject,description,assigned_to,tags,metadata_source\n'
    + 'C1,a@example.com,Ann,Hello,"Long enough, with comma",,a; b|c,chat\n';
  const [record] = parseCsv(csv);
  expect(record).toEqual({
    customer_id: 'C1', customer_email: 'a@example.com', customer_name: 'Ann', subject: 'Hello',
    description: 'Long enough, with comma', assigned_to: null, tags: ['a', 'b', 'c'], metadata: { source: 'chat' },
  });
});

test('POST /tickets/import imports every sample CSV row (201)', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('sample_tickets.csv'));
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ format: 'csv', total: 50, successful: 50, failed: 0, errors: [] });
  expect(res.body.created_ids).toHaveLength(50);
  expect((await request(app).get('/tickets')).body).toHaveLength(50);
});

test('reports invalid rows with their record number while importing valid ones', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('invalid_tickets.csv'));
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ total: 6, successful: 1, failed: 5 });
  expect(res.body.errors.map((e) => e.record)).toEqual([2, 3, 4, 5, 6]);
  const badEnums = res.body.errors.find((e) => e.record === 4).errors.map((e) => e.field);
  expect(badEnums).toEqual(['category', 'priority', 'status', 'metadata.source', 'metadata.device_type']);
});

test('malformed and empty CSV files return 400 with a clear message', async () => {
  const malformed = await request(app).post('/tickets/import').attach('file', fixturePath('malformed.csv'));
  expect(malformed.status).toBe(400);
  expect(malformed.body.error).toMatch(/^Malformed CSV: Quote Not Closed/);
  const empty = await request(app).post('/tickets/import').attach('file', fixturePath('empty.csv'));
  expect(empty.status).toBe(400);
  expect(empty.body.error).toBe('Uploaded file is empty');
  const headerOnly = await request(app).post('/tickets/import')
    .attach('file', Buffer.from('customer_id,customer_email\n'), 'header.csv');
  expect(headerOnly.status).toBe(400);
  expect(headerOnly.body).toMatchObject({ total: 0, successful: 0 });
});

test('format detection, raw CSV bodies and upload errors', async () => {
  const csv = readFixture('sample_tickets.csv');
  const raw = await request(app).post('/tickets/import').set('Content-Type', 'text/csv').send(csv);
  expect(raw.status).toBe(201);
  expect(raw.body.total).toBe(50);

  const byQuery = await request(app).post('/tickets/import?format=CSV').attach('file', Buffer.from(csv), 'data.txt');
  expect(byQuery.body.format).toBe('csv');
  const byMime = await request(app).post('/tickets/import')
    .attach('file', Buffer.from(csv), { filename: 'upload', contentType: 'text/csv' });
  expect(byMime.body.format).toBe('csv');

  const unknown = await request(app).post('/tickets/import').attach('file', Buffer.from('x'), 'notes.txt');
  expect(unknown.status).toBe(400);
  expect(unknown.body.error).toMatch(/Cannot determine file format/);
  const unsupported = await request(app).post('/tickets/import?format=yaml').attach('file', Buffer.from('x'), 'a.csv');
  expect(unsupported.body.error).toMatch(/Unsupported format "yaml"/);
  const noFile = await request(app).post('/tickets/import');
  expect(noFile.status).toBe(400);
  expect(noFile.body.error).toMatch(/No file uploaded/);
  const wrongField = await request(app).post('/tickets/import').attach('upload', Buffer.from(csv), 'a.csv');
  expect(wrongField.status).toBe(400);
  expect(wrongField.body.error).toMatch(/^Upload error/);
  const tooBig = await request(app).post('/tickets/import').attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'big.csv');
  expect(tooBig.status).toBe(413);
});
