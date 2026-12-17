const request = require('supertest');
const { buildApp } = require('./helpers');

describe('health probes', () => {
  test('GET /healthz is ok', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ok');
  });

  test('GET /readyz is ready when the store responds', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(200);
  });

  test('GET /readyz returns 503 when the store is down', async () => {
    const { app, store } = await buildApp();
    store.ping = async () => { throw new Error('db down'); };
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(503);
  });

  test('security headers are set and X-Powered-By is hidden', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/healthz');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toBeDefined();
  });
});

describe('channels', () => {
  test('lists the default channels', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/api/channels');
    expect(res.status).toBe(200);
    expect(res.body.map((c) => c.name)).toEqual(['announcements', 'general', 'ops', 'random']);
    expect(res.body.find((c) => c.name === 'announcements').type).toBe('announcement');
  });

  test('creates a channel and broadcasts it', async () => {
    const { app, emitted } = await buildApp();
    const res = await request(app).post('/api/channels').send({ name: 'Deploys', description: 'Release talk' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('deploys');
    expect(emitted).toContainEqual(expect.objectContaining({ room: null, event: 'channel:new' }));
  });

  test('rejects duplicate channel names', async () => {
    const { app } = await buildApp();
    const res = await request(app).post('/api/channels').send({ name: 'general' });
    expect(res.status).toBe(409);
  });

  test('rejects invalid channel names', async () => {
    const { app } = await buildApp();
    for (const name of ['a', 'has spaces', 'bad!chars', '-leading-dash']) {
      const res = await request(app).post('/api/channels').send({ name });
      expect(res.status).toBe(400);
    }
  });

  test('unknown or invalid channel ids return 404 / 400', async () => {
    const { app } = await buildApp();
    expect((await request(app).get('/api/channels/999/messages')).status).toBe(404);
    expect((await request(app).get('/api/channels/abc/messages')).status).toBe(400);
  });
});

describe('messages', () => {
  test('posts a message, lists it, and broadcasts to the channel room', async () => {
    const { app, emitted } = await buildApp();
    const post = await request(app).post('/api/channels/2/messages').send({ author: 'Luis', body: '  Hello crew  ' });
    expect(post.status).toBe(201);
    expect(post.body.body).toBe('Hello crew');

    const list = await request(app).get('/api/channels/2/messages');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].author).toBe('Luis');
    expect(emitted).toContainEqual(expect.objectContaining({ room: 'channel:2', event: 'message:new' }));
  });

  test('validates author and body', async () => {
    const { app } = await buildApp();
    expect((await request(app).post('/api/channels/2/messages').send({ author: '', body: 'hi' })).status).toBe(400);
    expect((await request(app).post('/api/channels/2/messages').send({ author: 'Luis', body: '   ' })).status).toBe(400);
    expect((await request(app).post('/api/channels/2/messages').send({ author: 'Luis', body: 'x'.repeat(2001) })).status).toBe(400);
    expect((await request(app).post('/api/channels/2/messages').send({ author: 'x'.repeat(41), body: 'hi' })).status).toBe(400);
  });

  test('rejects malformed JSON with 400', async () => {
    const { app } = await buildApp();
    const res = await request(app)
      .post('/api/channels/2/messages')
      .set('Content-Type', 'application/json')
      .send('{"author": ');
    expect(res.status).toBe(400);
  });

  test('respects the limit query parameter', async () => {
    const { app } = await buildApp();
    for (let i = 1; i <= 5; i += 1) {
      await request(app).post('/api/channels/2/messages').send({ author: 'Luis', body: `msg ${i}` });
    }
    const res = await request(app).get('/api/channels/2/messages?limit=2');
    expect(res.body.map((m) => m.body)).toEqual(['msg 4', 'msg 5']);
  });
});

describe('announcements', () => {
  test('non-admins cannot post announcements', async () => {
    const { app } = await buildApp();
    const res = await request(app).post('/api/channels/1/messages').send({ author: 'Luis', body: 'Free cake!' });
    expect(res.status).toBe(403);
  });

  test('a wrong admin token is rejected', async () => {
    const { app } = await buildApp();
    const res = await request(app)
      .post('/api/channels/1/messages')
      .set('x-admin-token', 'wrong-token')
      .send({ author: 'Luis', body: 'Free cake!' });
    expect(res.status).toBe(403);
  });

  test('admins can post announcements', async () => {
    const { app } = await buildApp();
    const res = await request(app)
      .post('/api/channels/1/messages')
      .set('x-admin-token', 'test-admin-token')
      .send({ author: 'IT', body: 'Maintenance tonight at 10 PM' });
    expect(res.status).toBe(201);
  });

  test('nobody can post announcements when no admin token is configured', async () => {
    const { app } = await buildApp({ config: { adminToken: '' } });
    const res = await request(app)
      .post('/api/channels/1/messages')
      .set('x-admin-token', '')
      .send({ author: 'IT', body: 'hello' });
    expect(res.status).toBe(403);
  });
});

describe('summary endpoint', () => {
  test('returns a summary from the configured provider', async () => {
    const { app } = await buildApp();
    await request(app).post('/api/channels/3/messages').send({ author: 'Ana', body: 'Deploy is blocked, need a fix today' });
    const res = await request(app).post('/api/channels/3/summary');
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe('mock');
    expect(res.body.messageCount).toBe(1);
    expect(res.body.summary).toMatch(/#ops/);
  });

  test('returns 502 when the AI provider fails', async () => {
    const failing = { name: 'broken', summarize: async () => { throw new Error('model offline'); } };
    const { app } = await buildApp({ summarizer: failing });
    const res = await request(app).post('/api/channels/2/summary');
    expect(res.status).toBe(502);
    expect(res.body.error).not.toMatch(/model offline/); // internal detail is not leaked
  });
});

describe('misc', () => {
  test('GET /api/info describes the running configuration', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/api/info');
    expect(res.body).toMatchObject({ name: 'CrewChat', store: 'memory', summaryProvider: 'mock' });
  });

  test('unknown API routes return JSON 404', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not found');
  });

  test('serves the web UI', async () => {
    const { app } = await buildApp();
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/CrewChat/);
  });

  test('store errors become a generic 500', async () => {
    const { app, store } = await buildApp();
    store.listChannels = async () => { throw new Error('connection refused to 10.0.0.5'); };
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/api/channels');
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal server error');
  });
});
