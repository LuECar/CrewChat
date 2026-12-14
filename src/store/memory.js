const seed = require('./seed');

// In-memory store: used for local development without a database and for tests.
// Same interface as the Postgres store, so the app doesn't care which one it gets.
function createMemoryStore() {
  let channels = [];
  let messages = [];
  let nextChannelId = 1;
  let nextMessageId = 1;

  return {
    kind: 'memory',

    async init() {
      channels = [];
      messages = [];
      nextChannelId = 1;
      nextMessageId = 1;
      for (const c of seed) {
        channels.push({ id: nextChannelId++, ...c, createdAt: new Date().toISOString() });
      }
    },

    async ping() {
      return true;
    },

    async listChannels() {
      return [...channels].sort((a, b) => a.name.localeCompare(b.name));
    },

    async getChannel(id) {
      return channels.find((c) => c.id === id) || null;
    },

    async getChannelByName(name) {
      return channels.find((c) => c.name === name) || null;
    },

    async createChannel({ name, description, type = 'chat' }) {
      const channel = { id: nextChannelId++, name, description, type, createdAt: new Date().toISOString() };
      channels.push(channel);
      return channel;
    },

    async listMessages(channelId, { limit = 50 } = {}) {
      return messages.filter((m) => m.channelId === channelId).slice(-limit);
    },

    async addMessage({ channelId, author, body }) {
      const message = {
        id: nextMessageId++,
        channelId,
        author,
        body,
        createdAt: new Date().toISOString(),
      };
      messages.push(message);
      return message;
    },

    async close() {},
  };
}

module.exports = { createMemoryStore };
