/**
 * Ticket business logic: create, update (with manual classification override),
 * auto-classify and bulk import. Routes stay thin and call into here.
 */
const store = require('../store');
const logger = require('../logger');
const { validateTicket, buildTicket, applyUpdate } = require('../models/ticket');
const { classify } = require('./classifier');
const { parseFile } = require('./parsers');

class ValidationError extends Error {
  constructor(details) {
    super('Validation failed');
    this.name = 'ValidationError';
    this.status = 400;
    this.details = details;
  }
}

class NotFoundError extends Error {
  constructor(id) {
    super(`Ticket ${id} not found`);
    this.name = 'NotFoundError';
    this.status = 404;
  }
}

/** Run the classifier on a ticket, store the result and log the decision. */
function applyClassification(ticket, trigger) {
  const result = classify(ticket);
  const previous = { category: ticket.category, priority: ticket.priority };

  ticket.category = result.category;
  ticket.priority = result.priority;
  ticket.classification = {
    ...result,
    classified_at: new Date().toISOString(),
    overridden: false,
    overridden_fields: [],
  };
  ticket.updated_at = ticket.classification.classified_at;

  store.logDecision({
    ticket_id: ticket.id,
    action: 'auto_classify',
    trigger,
    previous,
    category: result.category,
    priority: result.priority,
    confidence: result.confidence,
    keywords_found: result.keywords_found,
  });
  logger.info(`classify ticket=${ticket.id} trigger=${trigger} category=${result.category} `
    + `priority=${result.priority} confidence=${result.confidence}`);
  return result;
}

function create(input, { autoClassify = false, source = 'api' } = {}) {
  const errors = validateTicket(input);
  if (errors.length) throw new ValidationError(errors);

  const ticket = buildTicket(input, { source });
  if (autoClassify) applyClassification(ticket, 'on_create');
  return store.save(ticket);
}

function get(id) {
  const ticket = store.getById(id);
  if (!ticket) throw new NotFoundError(id);
  return ticket;
}

function list(query) {
  return store.filter(query);
}

/**
 * Update a ticket. Changing category or priority on a classified ticket counts
 * as a manual override: it is flagged on the ticket and logged.
 */
function update(id, input) {
  const existing = get(id);
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError([{ field: 'body', message: 'Ticket must be a JSON object' }]);
  }

  const updated = applyUpdate(existing, input);
  const errors = validateTicket(updated);
  if (errors.length) throw new ValidationError(errors);

  // Compare the merged (trimmed) values, so " high " vs "high" is not an override.
  const changed = ['category', 'priority'].filter((f) => updated[f] !== existing[f]);
  if (existing.classification && changed.length) {
    updated.classification = {
      ...existing.classification,
      overridden: true,
      overridden_fields: [...new Set([...existing.classification.overridden_fields, ...changed])],
    };
    store.logDecision({
      ticket_id: id,
      action: 'manual_override',
      fields: changed,
      previous: Object.fromEntries(changed.map((f) => [f, existing[f]])),
      new: Object.fromEntries(changed.map((f) => [f, updated[f]])),
    });
    logger.info(`override ticket=${id} fields=${changed.join(',')}`);
  }

  return store.save(updated);
}

function remove(id) {
  get(id);
  store.remove(id);
}

function autoClassify(id) {
  const ticket = get(id);
  const result = applyClassification(ticket, 'manual_request');
  store.save(ticket);
  return { ticket_id: id, ...result };
}

/**
 * Bulk import: parse the file, then validate and save each record on its own.
 * One bad record never blocks the rest; failures are reported with their index.
 */
function importFile(text, format, { autoClassify = false } = {}) {
  const records = parseFile(text, format);
  const summary = { format, total: records.length, successful: 0, failed: 0, errors: [], created_ids: [] };

  records.forEach((record, index) => {
    try {
      const ticket = create(record, { autoClassify });
      summary.successful += 1;
      summary.created_ids.push(ticket.id);
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      summary.failed += 1;
      summary.errors.push({ record: index + 1, errors: err.details });
    }
  });

  logger.info(`import format=${format} total=${summary.total} ok=${summary.successful} failed=${summary.failed}`);
  return summary;
}

module.exports = {
  ValidationError,
  NotFoundError,
  create,
  get,
  list,
  update,
  remove,
  autoClassify,
  importFile,
  getLog: store.getLog,
};
