/**
 * /tickets routes. Handlers only translate HTTP <-> service calls;
 * errors bubble up to the central error handler (Express 5 forwards async throws).
 */
const express = require('express');
const multer = require('multer');
const service = require('../services/ticketService');
const { detectFormat, ImportFormatError } = require('../services/parsers');

const router = express.Router();

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });
const rawText = express.text({ type: ['text/*', 'application/xml'], limit: MAX_UPLOAD_BYTES });

/** auto_classify can come as ?auto_classify=true, a JSON boolean or a form field. */
function wantsAutoClassify(req) {
  const value = req.query.auto_classify ?? req.body?.auto_classify;
  return value === true || value === 'true' || value === '1';
}

router.post('/', (req, res) => {
  const { auto_classify: _ignored, ...input } = req.body ?? {};
  const ticket = service.create(input, { autoClassify: wantsAutoClassify(req) });
  res.status(201).json(ticket);
});

/**
 * Bulk import. Preferred: multipart/form-data with a "file" field.
 * Also accepted: a raw text/csv, application/xml or application/json body.
 */
router.post('/import', upload.single('file'), rawText, (req, res) => {
  let text;
  let format;

  if (req.file) {
    text = req.file.buffer.toString('utf8');
    format = detectFormat({ format: req.query.format, filename: req.file.originalname, mimetype: req.file.mimetype });
  } else if (typeof req.body === 'string') {
    text = req.body;
    format = detectFormat({ format: req.query.format, mimetype: req.get('content-type') });
  } else if (req.is('application/json') && req.body !== undefined) {
    text = JSON.stringify(req.body);
    format = 'json';
  } else {
    throw new ImportFormatError('No file uploaded: send multipart/form-data with a "file" field');
  }

  const summary = service.importFile(text, format, { autoClassify: wantsAutoClassify(req) });
  // 201 when something was created, 400 when every record was rejected.
  const status = summary.successful > 0 ? 201 : 400;
  res.status(status).json(summary);
});

router.get('/', (req, res) => {
  res.json(service.list(req.query));
});

router.get('/:id', (req, res) => {
  res.json(service.get(req.params.id));
});

router.put('/:id', (req, res) => {
  res.json(service.update(req.params.id, req.body));
});

router.delete('/:id', (req, res) => {
  service.remove(req.params.id);
  res.status(204).end();
});

router.post('/:id/auto-classify', (req, res) => {
  res.json(service.autoClassify(req.params.id));
});

router.get('/:id/classification-log', (req, res) => {
  service.get(req.params.id);
  res.json(service.getLog(req.params.id));
});

module.exports = router;
