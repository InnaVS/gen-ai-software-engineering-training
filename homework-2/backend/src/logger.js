/** Minimal logger: timestamped lines to stdout, silenced under Jest unless LOG_LEVEL is set. */
const silent = process.env.NODE_ENV === 'test' && !process.env.LOG_LEVEL;

function info(message) {
  if (!silent) console.log(`[${new Date().toISOString()}] INFO  ${message}`);
}

function error(message) {
  if (!silent) console.error(`[${new Date().toISOString()}] ERROR ${message}`);
}

module.exports = { info, error };
