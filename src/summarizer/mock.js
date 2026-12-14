// Free, offline "catch me up" summary. No AI model: it ranks messages by simple
// signals (keywords, mentions of people, length) and picks the most important ones.
// This keeps the feature working at $0; swap SUMMARY_PROVIDER to use a real model.

const PRIORITY_WORDS = [
  'urgent', 'incident', 'outage', 'down', 'deploy', 'release', 'rollback', 'fix', 'fixed',
  'blocked', 'decision', 'decided', 'deadline', 'today', 'tomorrow', 'action', 'todo',
  'please', 'need', 'meeting', 'approved', 'launch', 'error', 'failed',
];

function scoreMessage(body) {
  const text = body.toLowerCase();
  let score = Math.min(body.length / 80, 2); // longer messages carry more content, up to a cap
  for (const word of PRIORITY_WORDS) {
    if (text.includes(word)) score += 1.5;
  }
  if (body.includes('@')) score += 1; // someone was asked to do something
  if (body.includes('?')) score += 0.5; // open questions matter
  return score;
}

function truncate(text, max = 140) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

async function summarize(channel, messages) {
  if (messages.length === 0) {
    return `#${channel.name} is quiet: no messages yet.`;
  }

  const people = [...new Set(messages.map((m) => m.author))];
  const counts = messages.reduce((acc, m) => ({ ...acc, [m.author]: (acc[m.author] || 0) + 1 }), {});
  const mostActive = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

  const highlights = messages
    .map((m, index) => ({ ...m, index, score: scoreMessage(m.body) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index) // keep them in the order they were said
    .map((m) => `• ${m.author}: ${truncate(m.body)}`);

  const peopleLine = people.length === 1
    ? `${people[0]} posted`
    : `${people.length} people posted (most active: ${mostActive})`;

  return [
    `${messages.length} message${messages.length === 1 ? '' : 's'} in #${channel.name}. ${peopleLine}.`,
    'Highlights:',
    ...highlights,
  ].join('\n');
}

module.exports = { summarize, scoreMessage };
