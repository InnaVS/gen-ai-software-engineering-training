/** Express app factory (no listen) so tests can drive it with Supertest. */
const express = require('express');
const cors = require('cors');
const ticketsRouter = require('./routes/tickets');
const service = require('./services/ticketService');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/classification-log', (req, res) => res.json(service.getLog()));
  app.use('/tickets', ticketsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
