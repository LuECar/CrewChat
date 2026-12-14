const { Server } = require('socket.io');

/**
 * Attaches Socket.IO to the HTTP server.
 * Clients join one room per channel; the API broadcasts new messages to that room.
 * With REDIS_URL set, the Redis adapter relays broadcasts between pods, so a message
 * posted to pod A reaches users connected to pod B.
 */
async function attachRealtime(httpServer, { redisUrl } = {}) {
  const io = new Server(httpServer, {
    cors: { origin: false }, // same-origin only
    maxHttpBufferSize: 16 * 1024,
  });

  let redisClients = [];
  if (redisUrl) {
    const { createClient } = require('redis');
    const { createAdapter } = require('@socket.io/redis-adapter');
    const pub = createClient({ url: redisUrl });
    const sub = pub.duplicate();
    pub.on('error', (err) => console.error('redis error:', err.message));
    sub.on('error', (err) => console.error('redis error:', err.message));
    await Promise.all([pub.connect(), sub.connect()]);
    io.adapter(createAdapter(pub, sub));
    redisClients = [pub, sub];
    console.log('Realtime: Redis adapter enabled (multi-pod broadcast)');
  }

  io.on('connection', (socket) => {
    socket.on('channel:join', (channelId) => {
      const id = Number(channelId);
      if (!Number.isInteger(id) || id < 1) return;
      // One channel at a time per browser tab.
      for (const room of socket.rooms) {
        if (room.startsWith('channel:')) socket.leave(room);
      }
      socket.join(`channel:${id}`);
    });
  });

  const events = {
    emit(room, event, payload) {
      if (room) io.to(room).emit(event, payload);
      else io.emit(event, payload);
    },
  };

  async function close() {
    await new Promise((resolve) => io.close(() => resolve()));
    await Promise.allSettled(redisClients.map((c) => c.quit()));
  }

  return { io, events, close };
}

module.exports = { attachRealtime };
