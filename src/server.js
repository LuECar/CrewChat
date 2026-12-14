const http = require('node:http');
const config = require('./config');
const { createStore } = require('./store');
const { createSummarizer } = require('./summarizer');
const { createApp } = require('./app');
const { attachRealtime } = require('./realtime');

async function main() {
  const store = createStore(config.databaseUrl);
  await store.init();

  const summarizer = createSummarizer(config);

  // Express and Socket.IO share one HTTP server and port. The app gets an
  // events object now; it's wired to Socket.IO once that's attached.
  const events = { emit() {} };
  const app = createApp({ store, summarizer, config, events });
  const server = http.createServer(app);
  const realtime = await attachRealtime(server, { redisUrl: config.redisUrl });
  events.emit = realtime.events.emit;

  server.listen(config.port, () => {
    console.log(`CrewChat ${config.appVersion} listening on port ${config.port}`);
    console.log(`Store: ${store.kind} | Summary provider: ${summarizer.name}`);
    if (!config.adminToken) console.warn('ADMIN_TOKEN is not set: nobody can post announcements');
  });

  // Graceful shutdown: Kubernetes sends SIGTERM before stopping a pod.
  // Stop taking new connections, finish in-flight work, close the database.
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    const force = setTimeout(() => process.exit(1), 10000);
    force.unref();
    await realtime.close();
    await new Promise((resolve) => server.close(resolve));
    await store.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
