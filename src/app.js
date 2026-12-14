const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const CHANNEL_NAME = /^[a-z0-9][a-z0-9-]{1,29}$/;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Constant-time comparison so the admin token can't be guessed by timing responses.
function isAdmin(req, adminToken) {
  const given = req.get('x-admin-token') || '';
  if (!adminToken || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(adminToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function cleanText(value, max, field) {
  if (typeof value !== 'string') throw httpError(400, `${field} is required`);
  const text = value.trim();
  if (!text) throw httpError(400, `${field} is required`);
  if (text.length > max) throw httpError(400, `${field} must be ${max} characters or fewer`);
  return text;
}

/**
 * Builds the Express app.
 * @param {object} deps
 * @param {object} deps.store       memory or Postgres store
 * @param {object} deps.summarizer  { name, summarize(channel, messages) }
 * @param {object} deps.config
 * @param {object} [deps.events]    { emit(room, event, payload) } for real-time broadcast
 */
function createApp({ store, summarizer, config, events = { emit() {} } }) {
  const app = express();
  const { limits } = config;

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));

  // Probes for Kubernetes.
  app.get('/healthz', (req, res) => res.json({ status: 'ok' }));
  app.get('/readyz', async (req, res) => {
    try {
      await store.ping();
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'not ready' });
    }
  });

  const api = express.Router();

  // Basic abuse protection: limit how fast one client can post or ask for summaries.
  const postLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });
  const summaryLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });

  // Resolve :id to a channel once for every route that uses it.
  api.param('id', async (req, res, next, raw) => {
    try {
      const id = Number(raw);
      if (!Number.isInteger(id) || id < 1) throw httpError(400, 'Invalid channel id');
      const channel = await store.getChannel(id);
      if (!channel) throw httpError(404, 'Channel not found');
      req.channel = channel;
      next();
    } catch (err) {
      next(err);
    }
  });

  api.get('/info', (req, res) => {
    res.json({
      name: 'CrewChat',
      version: config.appVersion,
      store: store.kind,
      realtime: config.redisUrl ? 'redis' : 'single-instance',
      summaryProvider: summarizer.name,
    });
  });

  api.get('/channels', async (req, res, next) => {
    try {
      res.json(await store.listChannels());
    } catch (err) {
      next(err);
    }
  });

  api.post('/channels', postLimiter, async (req, res, next) => {
    try {
      const name = cleanText(req.body?.name, limits.channelNameMax, 'name').toLowerCase();
      if (!CHANNEL_NAME.test(name)) {
        throw httpError(400, 'name must be 2-30 lowercase letters, numbers or dashes');
      }
      const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
      if (await store.getChannelByName(name)) throw httpError(409, `#${name} already exists`);

      const channel = await store.createChannel({ name, description, type: 'chat' });
      events.emit(null, 'channel:new', channel);
      res.status(201).json(channel);
    } catch (err) {
      if (err.code === '23505') return next(httpError(409, 'Channel already exists')); // Postgres unique violation
      next(err);
    }
  });

  api.get('/channels/:id/messages', async (req, res, next) => {
    try {
      const requested = Number(req.query.limit) || limits.messagesPerPage;
      const limit = Math.min(Math.max(requested, 1), 200);
      res.json(await store.listMessages(req.channel.id, { limit }));
    } catch (err) {
      next(err);
    }
  });

  api.post('/channels/:id/messages', postLimiter, async (req, res, next) => {
    try {
      const author = cleanText(req.body?.author, limits.authorMax, 'author');
      const body = cleanText(req.body?.body, limits.bodyMax, 'body');

      if (req.channel.type === 'announcement' && !isAdmin(req, config.adminToken)) {
        throw httpError(403, 'Only admins can post announcements');
      }

      const message = await store.addMessage({ channelId: req.channel.id, author, body });
      events.emit(`channel:${req.channel.id}`, 'message:new', message);
      res.status(201).json(message);
    } catch (err) {
      next(err);
    }
  });

  api.post('/channels/:id/summary', summaryLimiter, async (req, res, next) => {
    try {
      const messages = await store.listMessages(req.channel.id, { limit: limits.summaryMessages });
      const summary = await summarizer.summarize(req.channel, messages);
      res.json({ channelId: req.channel.id, provider: summarizer.name, messageCount: messages.length, summary });
    } catch (err) {
      if (!err.status) {
        console.error('summary failed:', err.message);
        return next(httpError(502, 'The summary service is unavailable right now'));
      }
      next(err);
    }
  });

  app.use('/api', api);
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Errors: clear messages for client mistakes, nothing internal leaked for server faults.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    const status = err.status || 500;
    if (status >= 500 && !err.status) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
  });

  return app;
}

module.exports = { createApp };
