// Vercel entry point: every /api/* request is rewritten here (see vercel.json).
// Match times in the demo data are Indian local times, so run the function in IST.
process.env.TZ = 'Asia/Kolkata';
const handler = require('../server.js');

module.exports = (req, res) => {
  if (req.method === 'POST' || req.method === 'DELETE') {
    // Vercel buffers and parses JSON bodies itself; hand the parsed object to the shared handler.
    let b;
    try { b = req.body; } catch { b = {}; }
    req.parsedBody = typeof b === 'string' ? (() => { try { return JSON.parse(b); } catch { return {}; } })() : (b || {});
  }
  return handler(req, res);
};
