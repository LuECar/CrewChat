/* CrewChat browser client. All user text is rendered with textContent (never innerHTML) to prevent XSS. */
(() => {
  const $ = (id) => document.getElementById(id);
  const state = { me: '', channels: [], current: null, unread: new Set() };

  // localStorage can be unavailable (private mode); never let that break the app.
  const storage = {
    get(key) { try { return localStorage.getItem(key) || ''; } catch { return ''; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* ignore */ } },
  };

  function toast(text) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const adminToken = $('admin-token').value.trim();
    if (adminToken) headers['x-admin-token'] = adminToken;
    const res = await fetch(`/api${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // Each person gets a consistent avatar colour from their name.
  function colorFor(name) {
    let hash = 0;
    for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return `hsl(${hash % 360} 45% 42%)`;
  }

  function renderChannels() {
    const list = $('channel-list');
    list.replaceChildren();
    for (const c of state.channels) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.textContent = `${c.type === 'announcement' ? '📢' : '#'} ${c.name}`;
      if (state.current && c.id === state.current.id) btn.classList.add('active');
      if (state.unread.has(c.id)) btn.classList.add('unread');
      btn.addEventListener('click', () => openChannel(c.id));
      li.appendChild(btn);
      list.appendChild(li);
    }
  }

  function messageElement(m) {
    const li = document.createElement('li');
    li.className = 'message';

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.style.background = colorFor(m.author);
    avatar.textContent = m.author.slice(0, 1).toUpperCase();

    const content = document.createElement('div');
    const meta = document.createElement('div');
    meta.className = 'meta';
    const who = document.createElement('strong');
    who.textContent = m.author;
    const when = document.createElement('time');
    when.dateTime = m.createdAt;
    when.textContent = new Date(m.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    meta.append(who, when);

    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = m.body;

    content.append(meta, body);
    li.append(avatar, content);
    return li;
  }

  function renderMessages(messages) {
    const list = $('messages');
    list.replaceChildren();
    if (messages.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = 'No messages yet. Say hello! 👋';
      list.appendChild(empty);
      return;
    }
    for (const m of messages) list.appendChild(messageElement(m));
    list.scrollTop = list.scrollHeight;
  }

  function appendMessage(m) {
    const list = $('messages');
    list.querySelector('.empty')?.remove();
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
    list.appendChild(messageElement(m));
    if (nearBottom) list.scrollTop = list.scrollHeight;
  }

  function updateComposer() {
    const c = state.current;
    const announcement = c?.type === 'announcement';
    const canPost = !announcement || Boolean($('admin-token').value.trim());
    $('message-input').placeholder = c ? `Message ${announcement ? '📢' : '#'}${c.name}` : 'Message';
    $('composer-note').hidden = canPost;
    $('message-input').disabled = !canPost;
  }

  async function openChannel(id) {
    const channel = state.channels.find((c) => c.id === id);
    if (!channel) return;
    state.current = channel;
    state.unread.delete(id);
    storage.set('crewchat.channel', String(id));

    $('channel-title').textContent = `${channel.type === 'announcement' ? '📢 ' : '#'}${channel.name}`;
    $('channel-desc').textContent = channel.description || '';
    $('summary').hidden = true;
    renderChannels();
    updateComposer();

    socket.emit('channel:join', id);
    try {
      renderMessages(await api(`/channels/${id}/messages`));
    } catch (err) {
      toast(err.message);
    }
  }

  async function loadChannels() {
    state.channels = await api('/channels');
    renderChannels();
    const saved = Number(storage.get('crewchat.channel'));
    const general = state.channels.find((c) => c.name === 'general');
    const first = state.channels.find((c) => c.id === saved) || general || state.channels[0];
    if (first) await openChannel(first.id);
  }

  // ---- Real-time ----
  const socket = io();
  socket.on('connect', () => {
    $('status').textContent = 'Live';
    $('status').className = 'status online';
    if (state.current) socket.emit('channel:join', state.current.id); // re-join after reconnect
  });
  socket.on('disconnect', () => {
    $('status').textContent = 'Reconnecting…';
    $('status').className = 'status offline';
  });
  socket.on('message:new', (m) => {
    if (state.current && m.channelId === state.current.id) appendMessage(m);
  });
  socket.on('channel:new', (c) => {
    if (!state.channels.some((x) => x.id === c.id)) {
      state.channels.push(c);
      state.channels.sort((a, b) => a.name.localeCompare(b.name));
      state.unread.add(c.id);
      renderChannels();
    }
  });

  // ---- UI events ----
  $('composer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('message-input');
    const body = input.value.trim();
    if (!body || !state.current) return;
    input.value = '';
    try {
      // The server broadcasts the message back to everyone in the channel, including us.
      await api(`/channels/${state.current.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ author: state.me, body }),
      });
    } catch (err) {
      input.value = body;
      toast(err.message);
    }
  });

  $('new-channel').addEventListener('click', async () => {
    const name = prompt('New channel name (lowercase, numbers, dashes):');
    if (!name) return;
    const description = prompt('Short description (optional):') || '';
    try {
      const channel = await api('/channels', { method: 'POST', body: JSON.stringify({ name, description }) });
      if (!state.channels.some((c) => c.id === channel.id)) {
        state.channels.push(channel);
        state.channels.sort((a, b) => a.name.localeCompare(b.name));
      }
      await openChannel(channel.id);
    } catch (err) {
      toast(err.message);
    }
  });

  $('catch-up').addEventListener('click', async () => {
    if (!state.current) return;
    const btn = $('catch-up');
    btn.disabled = true;
    btn.textContent = '✨ Summarizing…';
    try {
      const data = await api(`/channels/${state.current.id}/summary`, { method: 'POST' });
      $('summary-text').textContent = data.summary;
      $('summary-provider').textContent = data.provider;
      $('summary').hidden = false;
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ Catch me up';
    }
  });
  $('summary-close').addEventListener('click', () => { $('summary').hidden = true; });

  $('admin-token').addEventListener('input', updateComposer);

  function askName() {
    $('welcome').hidden = false;
    $('welcome-name').value = state.me;
    $('welcome-name').focus();
  }
  $('change-name').addEventListener('click', askName);
  $('welcome-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('welcome-name').value.trim().slice(0, 40);
    if (!name) return;
    state.me = name;
    storage.set('crewchat.name', name);
    $('me-name').textContent = name;
    $('welcome').hidden = true;
    $('message-input').focus();
  });

  // ---- Start ----
  state.me = storage.get('crewchat.name');
  $('me-name').textContent = state.me || '…';
  if (!state.me) askName();
  loadChannels().catch((err) => toast(err.message));
})();
