// End-to-end real-time test: a real HTTP server, a real Socket.IO client.
const http = require('node:http');
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const { attachRealtime } = require('../src/realtime');
const { buildApp } = require('./helpers');

let server;
let realtime;
let app;
let url;

beforeEach(async () => {
  const events = { emit() {} };
  ({ app } = await buildApp({ events }));
  server = http.createServer(app);
  realtime = await attachRealtime(server);
  events.emit = realtime.events.emit;
  await new Promise((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  await realtime.close();
  await new Promise((resolve) => server.close(resolve));
});

function connectClient() {
  return new Promise((resolve, reject) => {
    const client = connect(url, { transports: ['websocket'], reconnection: false });
    client.on('connect', () => resolve(client));
    client.on('connect_error', reject);
  });
}

const nextEvent = (client, event) => new Promise((resolve) => client.once(event, resolve));
const tick = () => new Promise((resolve) => setTimeout(resolve, 50));

test('a message posted over HTTP reaches clients in that channel only', async () => {
  const inGeneral = await connectClient();
  const inOps = await connectClient();
  inGeneral.emit('channel:join', 2);
  inOps.emit('channel:join', 3);
  await tick();

  const received = nextEvent(inGeneral, 'message:new');
  let opsGotIt = false;
  inOps.on('message:new', () => { opsGotIt = true; });

  await request(app).post('/api/channels/2/messages').send({ author: 'Luis', body: 'live!' });

  const message = await received;
  expect(message).toMatchObject({ channelId: 2, author: 'Luis', body: 'live!' });
  await tick();
  expect(opsGotIt).toBe(false);

  inGeneral.close();
  inOps.close();
});

test('switching channels leaves the previous room', async () => {
  const client = await connectClient();
  client.emit('channel:join', 2);
  client.emit('channel:join', 3);
  await tick();

  let gotGeneral = false;
  client.on('message:new', (m) => { if (m.channelId === 2) gotGeneral = true; });
  const opsMessage = nextEvent(client, 'message:new');

  await request(app).post('/api/channels/2/messages').send({ author: 'Ana', body: 'general msg' });
  await request(app).post('/api/channels/3/messages').send({ author: 'Ana', body: 'ops msg' });

  expect((await opsMessage).channelId).toBe(3);
  await tick();
  expect(gotGeneral).toBe(false);
  client.close();
});

test('new channels are announced to everyone', async () => {
  const client = await connectClient();
  const announced = nextEvent(client, 'channel:new');
  await request(app).post('/api/channels').send({ name: 'standup' });
  expect((await announced).name).toBe('standup');
  client.close();
});

test('invalid join requests are ignored', async () => {
  const client = await connectClient();
  client.emit('channel:join', 'not-a-number');
  client.emit('channel:join', -5);
  await tick();
  expect(client.connected).toBe(true);
  client.close();
});
