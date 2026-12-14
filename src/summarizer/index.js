const mock = require('./mock');
const { createOllamaSummarizer } = require('./ollama');
const { createBedrockSummarizer } = require('./bedrock');

// Picks the summary provider from config. "mock" is the safe, free default.
function createSummarizer(config) {
  switch (config.summaryProvider) {
    case 'ollama':
      return { name: 'ollama', ...createOllamaSummarizer({ url: config.ollamaUrl, model: config.ollamaModel }) };
    case 'bedrock':
      return {
        name: 'bedrock',
        ...createBedrockSummarizer({ region: config.awsRegion, modelId: config.bedrockModelId }),
      };
    case 'mock':
      return { name: 'mock', summarize: mock.summarize };
    default:
      throw new Error(`Unknown SUMMARY_PROVIDER "${config.summaryProvider}" (use mock, ollama or bedrock)`);
  }
}

module.exports = { createSummarizer };
