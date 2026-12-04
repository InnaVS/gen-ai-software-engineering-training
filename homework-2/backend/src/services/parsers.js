/**
 * File parsers for bulk import. Each parser turns raw file text into an array
 * of plain ticket records; validation happens later, per record.
 *
 * A file that cannot be parsed at all throws ImportFormatError (-> HTTP 400).
 */
const { parse: parseCsvSync } = require('csv-parse/sync');
const { XMLParser, XMLValidator } = require('fast-xml-parser');

class ImportFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ImportFormatError';
    this.status = 400;
  }
}

const SUPPORTED_FORMATS = ['csv', 'json', 'xml'];

/** Empty strings from CSV/XML cells mean "not provided". */
function blankToUndefined(value) {
  if (value === undefined || value === null) return undefined;
  const s = String(value).trim();
  return s === '' ? undefined : s;
}

function splitTags(value) {
  const s = blankToUndefined(value);
  if (!s) return [];
  return s.split(/[;|,]/).map((t) => t.trim()).filter(Boolean);
}

/**
 * Normalize a flat record (CSV row or XML <ticket>) into the ticket shape.
 * Metadata may come flat (source, browser, device_type / metadata_*) or nested.
 */
function normalizeRecord(raw) {
  const meta = raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {};
  const metadata = {
    source: blankToUndefined(meta.source ?? raw.metadata_source ?? raw.source),
    browser: blankToUndefined(meta.browser ?? raw.metadata_browser ?? raw.browser),
    device_type: blankToUndefined(meta.device_type ?? raw.metadata_device_type ?? raw.device_type),
  };
  for (const key of Object.keys(metadata)) {
    if (metadata[key] === undefined) delete metadata[key];
  }

  let tags = raw.tags;
  if (tags && typeof tags === 'object' && !Array.isArray(tags)) tags = tags.tag; // XML <tags><tag/></tags>
  tags = Array.isArray(tags) ? tags.map(String).map((t) => t.trim()).filter(Boolean) : splitTags(tags);

  const record = {
    customer_id: blankToUndefined(raw.customer_id),
    customer_email: blankToUndefined(raw.customer_email),
    customer_name: blankToUndefined(raw.customer_name),
    subject: blankToUndefined(raw.subject),
    description: blankToUndefined(raw.description),
    category: blankToUndefined(raw.category),
    priority: blankToUndefined(raw.priority),
    status: blankToUndefined(raw.status),
    assigned_to: blankToUndefined(raw.assigned_to) ?? null,
    tags,
    metadata,
  };
  for (const key of Object.keys(record)) {
    if (record[key] === undefined) delete record[key];
  }
  return record;
}

/**
 * Lighter normalization for JSON records: keeps value types (so wrong types
 * are still reported by validation) but accepts the same conveniences as
 * CSV/XML: flat source/browser/device_type (or metadata_*) keys and tags as a
 * "a;b" string. Non-object entries are passed through for validation to reject.
 */
function normalizeJsonRecord(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const { source, browser, device_type: deviceType, metadata_source: mSource,
    metadata_browser: mBrowser, metadata_device_type: mDeviceType, ...rest } = raw;
  const record = { ...rest };

  const flat = { source: source ?? mSource, browser: browser ?? mBrowser, device_type: deviceType ?? mDeviceType };
  const hasFlat = Object.values(flat).some((v) => v !== undefined);
  if (hasFlat && (raw.metadata === undefined || raw.metadata === null || typeof raw.metadata === 'object')) {
    const nested = raw.metadata && !Array.isArray(raw.metadata) ? raw.metadata : {};
    const merged = { ...nested };
    for (const [key, value] of Object.entries(flat)) {
      if (value !== undefined && merged[key] === undefined) merged[key] = value;
    }
    record.metadata = merged;
  }
  if (typeof raw.tags === 'string') record.tags = splitTags(raw.tags);
  return record;
}

function parseCsv(text) {
  let rows;
  try {
    rows = parseCsvSync(text, {
      columns: (header) => header.map((h) => h.trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch (err) {
    throw new ImportFormatError(`Malformed CSV: ${err.message}`);
  }
  return rows.map(normalizeRecord);
}

function parseJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new ImportFormatError(`Malformed JSON: ${err.message}`);
  }
  if (data && !Array.isArray(data) && Array.isArray(data.tickets)) data = data.tickets;
  if (!Array.isArray(data)) {
    throw new ImportFormatError('JSON must be an array of tickets or an object with a "tickets" array');
  }
  return data.map(normalizeJsonRecord);
}

function parseXml(text) {
  const valid = XMLValidator.validate(text);
  if (valid !== true) {
    throw new ImportFormatError(`Malformed XML: ${valid.err.msg} (line ${valid.err.line})`);
  }
  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
    isArray: (name, jpath) => jpath === 'tickets.ticket' || name === 'tag',
  });
  const doc = parser.parse(text);
  if (!Object.prototype.hasOwnProperty.call(doc, 'tickets')) {
    throw new ImportFormatError('XML root element must be <tickets> containing <ticket> elements');
  }
  // An empty <tickets></tickets> parses to '' rather than an object.
  return (doc.tickets?.ticket || []).map(normalizeRecord);
}

/** Work out the format from an explicit hint, the file name or the MIME type. */
function detectFormat({ format, filename = '', mimetype = '' } = {}) {
  if (format) {
    const f = String(format).toLowerCase();
    if (!SUPPORTED_FORMATS.includes(f)) {
      throw new ImportFormatError(`Unsupported format "${format}". Use one of: ${SUPPORTED_FORMATS.join(', ')}`);
    }
    return f;
  }
  const ext = filename.toLowerCase().split('.').pop();
  if (SUPPORTED_FORMATS.includes(ext)) return ext;
  if (/csv/.test(mimetype)) return 'csv';
  if (/json/.test(mimetype)) return 'json';
  if (/xml/.test(mimetype)) return 'xml';
  throw new ImportFormatError('Cannot determine file format: use a .csv, .json or .xml file or pass ?format=');
}

function parseFile(text, format) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new ImportFormatError('Uploaded file is empty');
  }
  if (format === 'csv') return parseCsv(text);
  if (format === 'json') return parseJson(text);
  return parseXml(text);
}

module.exports = {
  ImportFormatError,
  SUPPORTED_FORMATS,
  normalizeRecord,
  normalizeJsonRecord,
  parseCsv,
  parseJson,
  parseXml,
  detectFormat,
  parseFile,
};
