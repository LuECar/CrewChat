// Integration test against a real Postgres database.
// Skipped unless TEST_DATABASE_URL is set, e.g. by a Postgres service container in CI:
//   TEST_DATABASE_URL=postgres://crew:crew@localhost:5432/crewchat npm test
const { createPostgresStore } = require('../src/store/postgres');

const url = process.env.TEST_DATABASE_URL;
const describeIfDb = url ? describe : describe.skip;

describeIfDb('postgres store', () => {
  let store;

  beforeAll(async () => {
    store = createPostgresStore(url);
    await store.init();
    await store.init(); // running migrations twice must be safe (idempotent)
  });

  afterAll(async () => {
    await store.close();
  });

  test('seeds the default channels', async () => {
    const names = (await store.listChannels()).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['announcements', 'general', 'ops', 'random']));
  });

  test('creates a channel and finds it by name', async () => {
    const name = `test-${Date.now()}`;
    const created = await store.createChannel({ name, description: 'tmp' });
    expect((await store.getChannelByName(name)).id).toBe(created.id);
    expect((await store.getChannel(created.id)).name).toBe(name);
  });

  test('stores messages and returns the newest N, oldest first', async () => {
    const channel = await store.createChannel({ name: `msgs-${Date.now()}`, description: '' });
    for (let i = 1; i <= 5; i += 1) {
      await store.addMessage({ channelId: channel.id, author: 'Luis', body: `msg ${i}` });
    }
    const latest = await store.listMessages(channel.id, { limit: 3 });
    expect(latest.map((m) => m.body)).toEqual(['msg 3', 'msg 4', 'msg 5']);
  });

  test('ping works', async () => {
    expect(await store.ping()).toBe(true);
  });
});
