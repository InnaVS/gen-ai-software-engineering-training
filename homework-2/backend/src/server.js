const { createApp } = require('./app');
const logger = require('./logger');

const PORT = Number(process.env.PORT) || 3000;

createApp().listen(PORT, () => {
  logger.info(`Support ticket API listening on http://localhost:${PORT}`);
});
