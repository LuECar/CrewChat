const { Pool } = require('pg');
const seed = require('./seed');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS channels (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(30) UNIQUE NOT NULL,
  description VARCHAR(200) NOT NULL DEFAULT '',
  type        VARCHAR(20) NOT NULL DEFAULT 'chat' CHECK (type IN ('chat', 'announcement')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS messages (
  id          BIGSERIAL PRIMARY KEY,
  channel_id  INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  author      VARCHAR(40) NOT NULL,
  body        VARCHAR(2000) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_channel_created_idx ON messages (channel_id, created_at DESC);
`;

const toChannel = (r) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  type: r.type,
  createdAt: r.created_at.toISOString(),
});

const toMessage = (r) => ({
  id: Number(r.id),
  channelId: r.channel_id,
  author: r.author,
  body: r.body,
  createdAt: r.created_at.toISOString(),
});

function createPostgresStore(connectionString) {
  const pool = new Pool({ connectionString, max: 10, idleTimeoutMillis: 30000 });

  return {
    kind: 'postgres',

    // Creates tables and default channels. Safe to run on every start (idempotent).
    async init() {
      await pool.query(SCHEMA);
      for (const c of seed) {
        await pool.query(
          'INSERT INTO channels (name, description, type) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING',
          [c.name, c.description, c.type],
        );
      }
    },

    async ping() {
      await pool.query('SELECT 1');
      return true;
    },

    async listChannels() {
      const { rows } = await pool.query('SELECT * FROM channels ORDER BY name');
      return rows.map(toChannel);
    },

    async getChannel(id) {
      const { rows } = await pool.query('SELECT * FROM channels WHERE id = $1', [id]);
      return rows[0] ? toChannel(rows[0]) : null;
    },

    async getChannelByName(name) {
      const { rows } = await pool.query('SELECT * FROM channels WHERE name = $1', [name]);
      return rows[0] ? toChannel(rows[0]) : null;
    },

    async createChannel({ name, description, type = 'chat' }) {
      const { rows } = await pool.query(
        'INSERT INTO channels (name, description, type) VALUES ($1, $2, $3) RETURNING *',
        [name, description, type],
      );
      return toChannel(rows[0]);
    },

    // Newest N messages, returned oldest-first for display.
    async listMessages(channelId, { limit = 50 } = {}) {
      const { rows } = await pool.query(
        `SELECT * FROM (
           SELECT * FROM messages WHERE channel_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2
         ) recent ORDER BY created_at ASC, id ASC`,
        [channelId, limit],
      );
      return rows.map(toMessage);
    },

    async addMessage({ channelId, author, body }) {
      const { rows } = await pool.query(
        'INSERT INTO messages (channel_id, author, body) VALUES ($1, $2, $3) RETURNING *',
        [channelId, author, body],
      );
      return toMessage(rows[0]);
    },

    async close() {
      await pool.end();
    },
  };
}

module.exports = { createPostgresStore };
