// All configuration comes from environment variables (12-factor style),
// so the same image runs locally, in CI and in Kubernetes.
const config = {
  port: Number(process.env.PORT || 3000),
  appVersion: process.env.APP_VERSION || 'dev',

  // Storage: Postgres when DATABASE_URL is set, otherwise in-memory (dev/tests).
  databaseUrl: process.env.DATABASE_URL || '',

  // Redis lets Socket.IO broadcast across multiple pods.
  redisUrl: process.env.REDIS_URL || '',

  // Only people with this token can post to announcement channels.
  adminToken: process.env.ADMIN_TOKEN || '',

  // AI summary provider: mock (free, default) | ollama (free, local model) | bedrock (AWS, paid).
  summaryProvider: (process.env.SUMMARY_PROVIDER || 'mock').toLowerCase(),
  ollamaUrl: process.env.OLLAMA_URL || 'http://localhost:11434',
  ollamaModel: process.env.OLLAMA_MODEL || 'llama3.2',
  bedrockModelId: process.env.BEDROCK_MODEL_ID || '',
  awsRegion: process.env.AWS_REGION || 'us-east-1',

  limits: {
    authorMax: 40,
    bodyMax: 2000,
    channelNameMax: 30,
    messagesPerPage: 50,
    summaryMessages: 100,
  },
};

module.exports = config;
