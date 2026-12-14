// Channels every new workspace starts with.
module.exports = [
  { name: 'announcements', description: 'Company-wide news. Only admins can post.', type: 'announcement' },
  { name: 'general', description: 'Everyone, everything.', type: 'chat' },
  { name: 'ops', description: 'Deploys, incidents and on-call.', type: 'chat' },
  { name: 'random', description: 'Off-topic and fun.', type: 'chat' },
];
