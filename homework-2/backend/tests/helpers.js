/** Shared test helpers: fixture access, a valid ticket factory and a fresh app. */
const fs = require('fs');
const path = require('path');
const { createApp } = require('../src/app');
const store = require('../src/store');

const FIXTURES = path.join(__dirname, 'fixtures');

const fixturePath = (name) => path.join(FIXTURES, name);
const readFixture = (name) => fs.readFileSync(fixturePath(name), 'utf8');

/** A minimal valid ticket payload; override any field per test. */
function validTicket(overrides = {}) {
  return {
    customer_id: 'CUST-1',
    customer_email: 'jane.doe@example.com',
    customer_name: 'Jane Doe',
    subject: 'Export button does nothing',
    description: 'When I click the export button nothing happens at all.',
    ...overrides,
  };
}

/** New app instance with an empty store. */
function freshApp() {
  store.reset();
  return createApp();
}

module.exports = { FIXTURES, fixturePath, readFixture, validTicket, freshApp, store };
