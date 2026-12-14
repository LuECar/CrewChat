const { createMemoryStore } = require('./memory');
const { createPostgresStore } = require('./postgres');

function createStore(databaseUrl) {
  return databaseUrl ? createPostgresStore(databaseUrl) : createMemoryStore();
}

module.exports = { createStore };
