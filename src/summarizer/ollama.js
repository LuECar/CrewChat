const { buildPrompt } = require('./prompt');

// Free: runs an open model locally with Ollama (https://ollama.com).
function createOllamaSummarizer({ url, model, fetchImpl = fetch }) {
  return {
    async summarize(channel, messages) {
      if (messages.length === 0) return `#${channel.name} is quiet: no messages yet.`;

      const res = await fetchImpl(`${url}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt: buildPrompt(channel, messages), stream: false }),
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}`);
      const data = await res.json();
      return (data.response || '').trim();
    },
  };
}

module.exports = { createOllamaSummarizer };
