const { createApp } = require('../src/app');
const { createMemoryStore } = require('../src/store/memory');
const mock = require('../src/summarizer/mock');

const baseConfig = {
  appVersion: 'test',
  redisUrl: '',
  adminToken: 'test-admin-token',
  limits: { authorMax: 40, bodyMax: 2000, channelNameMax: 30, messagesPerPage: 50, summaryMessages: 100 },
};

async function buildApp({ summarizer, config = {}, events } = {}) {
  const store = createMemoryStore();
  await store.init();
  const emitted = [];
  const app = createApp({
    store,
    summarizer: summarizer || { name: 'mock', summarize: mock.summarize },
    config: { ...baseConfig, ...config },
    events: events || { emit: (room, event, payload) => emitted.push({ room, event, payload }) },
  });
  return { app, store, emitted };
}

module.exports = { buildApp, baseConfig };
