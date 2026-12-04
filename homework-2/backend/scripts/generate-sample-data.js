#!/usr/bin/env node
/**
 * Generates the sample import files in tests/fixtures/:
 *   sample_tickets.csv (50), sample_tickets.json (20), sample_tickets.xml (30)
 *
 * Output is deterministic (seeded PRNG), so re-running produces identical files.
 * Each template's text contains keywords for its intended category/priority,
 * which lets tests check auto-classification on imported data.
 *
 * Usage: node scripts/generate-sample-data.js
 */
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'tests', 'fixtures');

// Mulberry32: tiny seeded PRNG for reproducible output.
function prng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEMPLATES = [
  // account_access
  { category: 'account_access', priority: 'urgent', subject: "Can't access my account after password reset",
    description: "I can't access my account. The password reset email arrives, but login still fails with \"invalid credentials\"." },
  { category: 'account_access', priority: 'high', subject: '2FA codes not accepted',
    description: 'My 2FA verification code is rejected every time I try to sign in. This is blocking my work, please help asap.' },
  { category: 'account_access', priority: 'medium', subject: 'Locked out after several login attempts',
    description: 'I was locked out after entering the wrong password a few times. How long until I can log in again?' },
  { category: 'account_access', priority: 'urgent', subject: 'Possible security issue with my login',
    description: 'I got a login notification from another country. This looks like a security problem, please lock my account.' },
  // technical_issue
  { category: 'technical_issue', priority: 'urgent', subject: 'Production down - dashboard returns 500 error',
    description: 'Our production down since 9am: every dashboard page shows a 500 error and the API times out.' },
  { category: 'technical_issue', priority: 'high', subject: 'Mobile app crashes on startup',
    description: 'The app crashes immediately after the splash screen. This is important for our field team.' },
  { category: 'technical_issue', priority: 'medium', subject: 'Report export is very slow',
    description: 'Exporting the monthly report is slow and sometimes fails with a timeout error after a few minutes.' },
  { category: 'technical_issue', priority: 'low', subject: 'Minor glitch in notification panel',
    description: 'A minor issue: the notification panel freezes for a second when opened, then works fine.' },
  // billing_question
  { category: 'billing_question', priority: 'high', subject: 'Charged twice for subscription',
    description: 'I was charged twice for my subscription this month. Please refund the duplicate payment asap.' },
  { category: 'billing_question', priority: 'medium', subject: 'Need a copy of last invoice',
    description: 'Could you send me the invoice for October? I need the receipt for our accounting department.' },
  { category: 'billing_question', priority: 'medium', subject: 'Question about pricing for annual plan',
    description: 'What is the pricing difference between monthly and annual billing? Is there a discount for paying by credit card?' },
  { category: 'billing_question', priority: 'low', subject: 'Typo on invoice address',
    description: 'Just a cosmetic thing: there is a typo in the company name on my invoice. Not urgent at all.' },
  // feature_request
  { category: 'feature_request', priority: 'low', subject: 'Suggestion: dark mode',
    description: 'It would be nice to have a dark mode. Just a suggestion for a future enhancement.' },
  { category: 'feature_request', priority: 'medium', subject: 'Add support for CSV export of tickets',
    description: 'We would like an export feature for tickets in CSV format so we can build our own reports.' },
  { category: 'feature_request', priority: 'high', subject: 'Feature request: SSO with Okta',
    description: 'We need single sign-on via Okta as a feature. It is important for our compliance audit next month.' },
  { category: 'feature_request', priority: 'low', subject: 'Improvement idea for search filters',
    description: 'A small improvement: it would be great to save search filters. Minor, nice to have.' },
  // bug_report
  { category: 'bug_report', priority: 'high', subject: 'Bug: saved filters disappear after refresh',
    description: 'Steps to reproduce: 1) create a filter 2) save it 3) refresh the page. Expected behavior: filter is kept. Actual behavior: it is gone. Blocking our team.' },
  { category: 'bug_report', priority: 'medium', subject: 'Date picker shows wrong month',
    description: 'Steps to reproduce: open the date picker on the 31st. Expected result: current month. Actual result: next month is shown.' },
  { category: 'bug_report', priority: 'low', subject: 'Cosmetic bug in footer alignment',
    description: 'Minor cosmetic bug: the footer is misaligned on wide screens. Reproduce by resizing the window past 1600px.' },
  { category: 'bug_report', priority: 'urgent', subject: 'Critical regression in payment form',
    description: 'Critical regression since the last release. Steps to reproduce: submit the form twice. Expected: one order. Actual: two orders.' },
  // other
  { category: 'other', priority: 'medium', subject: 'General question about your company',
    description: 'Hello, do you have an office in Berlin where we could meet your team in person?' },
  { category: 'other', priority: 'medium', subject: 'Thank you for the help yesterday',
    description: 'Just wanted to say thank you to Maria for the quick answer to my question yesterday.' },
];

const FIRST = ['Anna', 'Ben', 'Carla', 'David', 'Elena', 'Farid', 'Grace', 'Hugo', 'Iris', 'Jonas',
  'Kira', 'Leo', 'Mia', 'Nikolai', 'Olga', 'Pavel', 'Quinn', 'Rosa', 'Sam', 'Tara'];
const LAST = ['Smith', 'Kowalski', 'Garcia', 'Ivanova', 'Müller', 'Chen', 'Okafor', 'Rossi', 'Novak', 'Haddad'];
const DOMAINS = ['example.com', 'mail.test', 'company.org', 'acme.io'];
const STATUSES = ['new', 'new', 'new', 'in_progress', 'waiting_customer', 'resolved', 'closed'];
const SOURCES = ['web_form', 'email', 'api', 'chat', 'phone'];
const BROWSERS = ['Chrome 131', 'Firefox 133', 'Safari 18', 'Edge 131'];
const DEVICES = ['desktop', 'mobile', 'tablet'];
const AGENTS = [null, null, 'agent.alice', 'agent.bob', 'agent.chen'];
const TAG_POOL = ['vip', 'enterprise', 'trial', 'mobile', 'web', 'eu', 'us', 'follow-up'];

function generate(count, seed) {
  const rand = prng(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  return Array.from({ length: count }, (_, i) => {
    const tpl = TEMPLATES[i % TEMPLATES.length];
    const first = pick(FIRST);
    const last = pick(LAST);
    const source = pick(SOURCES);
    const tags = [...new Set([tpl.category.split('_')[0], pick(TAG_POOL), pick(TAG_POOL)])].slice(0, 1 + Math.floor(rand() * 3));
    return {
      customer_id: `CUST-${String(1000 + Math.floor(rand() * 9000))}`,
      customer_email: `${first}.${last}`.toLowerCase().replace('ü', 'ue') + `@${pick(DOMAINS)}`,
      customer_name: `${first} ${last}`,
      subject: tpl.subject,
      description: tpl.description,
      category: tpl.category,
      priority: tpl.priority,
      status: pick(STATUSES),
      assigned_to: pick(AGENTS),
      tags,
      metadata: {
        source,
        browser: source === 'phone' ? null : pick(BROWSERS),
        device_type: pick(DEVICES),
      },
    };
  });
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(tickets) {
  const header = ['customer_id', 'customer_email', 'customer_name', 'subject', 'description', 'category',
    'priority', 'status', 'assigned_to', 'tags', 'source', 'browser', 'device_type'];
  const rows = tickets.map((t) => [t.customer_id, t.customer_email, t.customer_name, t.subject, t.description,
    t.category, t.priority, t.status, t.assigned_to, t.tags.join(';'), t.metadata.source, t.metadata.browser,
    t.metadata.device_type].map(csvCell).join(','));
  return `${header.join(',')}\n${rows.join('\n')}\n`;
}

function xmlEscape(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toXml(tickets) {
  const el = (name, value, indent) => (value === null || value === undefined
    ? `${indent}<${name}/>` : `${indent}<${name}>${xmlEscape(value)}</${name}>`);
  const body = tickets.map((t) => [
    '  <ticket>',
    ...['customer_id', 'customer_email', 'customer_name', 'subject', 'description', 'category', 'priority',
      'status', 'assigned_to'].map((f) => el(f, t[f], '    ')),
    '    <tags>',
    ...t.tags.map((tag) => el('tag', tag, '      ')),
    '    </tags>',
    '    <metadata>',
    ...['source', 'browser', 'device_type'].map((f) => el(f, t.metadata[f], '      ')),
    '    </metadata>',
    '  </ticket>',
  ].join('\n')).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<tickets>\n${body}\n</tickets>\n`;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const write = (name, content) => {
    fs.writeFileSync(path.join(OUT_DIR, name), content);
    console.log(`wrote tests/fixtures/${name}`);
  };
  write('sample_tickets.csv', toCsv(generate(50, 1)));
  write('sample_tickets.json', `${JSON.stringify(generate(20, 2), null, 2)}\n`);
  write('sample_tickets.xml', toXml(generate(30, 3)));
}

if (require.main === module) main();

module.exports = { generate, toCsv, toXml, TEMPLATES };
