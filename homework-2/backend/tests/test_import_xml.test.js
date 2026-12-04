/** XML import: nested tags/metadata, partial failures and malformed documents. */
const request = require('supertest');
const { parseXml } = require('../src/services/parsers');
const { freshApp, fixturePath } = require('./helpers');

let app;
beforeEach(() => {
  app = freshApp();
});

test('imports all 30 sample XML tickets', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('sample_tickets.xml'));
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ format: 'xml', total: 30, successful: 30, failed: 0 });
});

test('maps nested <tags> and <metadata>, empty elements and a single <ticket>', () => {
  const xml = '<?xml version="1.0"?><tickets><ticket>'
    + '<customer_id>C1</customer_id><customer_email>a@example.com</customer_email>'
    + '<customer_name>Ann &amp; Co</customer_name><subject>Hi</subject>'
    + '<description>Long enough description</description><assigned_to/>'
    + '<tags><tag>vip</tag><tag>eu</tag></tags>'
    + '<metadata><source>email</source><browser/><device_type>tablet</device_type></metadata>'
    + '</ticket></tickets>';
  expect(parseXml(xml)).toEqual([{
    customer_id: 'C1', customer_email: 'a@example.com', customer_name: 'Ann & Co', subject: 'Hi',
    description: 'Long enough description', assigned_to: null, tags: ['vip', 'eu'],
    metadata: { source: 'email', device_type: 'tablet' },
  }]);
  expect(parseXml('<tickets></tickets>')).toEqual([]);
});

test('reports invalid XML records while importing valid ones', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('invalid_tickets.xml'));
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ total: 4, successful: 1, failed: 3 });
  expect(res.body.errors[1].errors.map((e) => e.field)).toEqual(['priority', 'metadata.device_type']);
  expect(res.body.errors[2].errors.map((e) => e.field)).toEqual(['customer_id', 'customer_name', 'description']);
});

test('malformed XML returns 400 with the parser location', async () => {
  const res = await request(app).post('/tickets/import').attach('file', fixturePath('malformed.xml'));
  expect(res.status).toBe(400);
  expect(res.body.error).toMatch(/^Malformed XML: .*\(line \d+\)$/);
});

test('wrong root element and raw XML bodies are handled', async () => {
  const wrongRoot = await request(app).post('/tickets/import').attach('file', fixturePath('wrong_root.xml'));
  expect(wrongRoot.status).toBe(400);
  expect(wrongRoot.body.error).toMatch(/root element must be <tickets>/);

  const raw = await request(app).post('/tickets/import').set('Content-Type', 'application/xml')
    .send('<tickets><ticket><customer_id>C9</customer_id><customer_email>x@example.com</customer_email>'
      + '<customer_name>X</customer_name><subject>Raw</subject><description>Sent as raw XML body</description>'
      + '</ticket></tickets>');
  expect(raw.status).toBe(201);
  expect(raw.body).toMatchObject({ format: 'xml', successful: 1 });
});
