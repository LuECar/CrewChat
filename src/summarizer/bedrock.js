const { buildPrompt } = require('./prompt');

// AWS Bedrock (paid per request). Not used unless SUMMARY_PROVIDER=bedrock.
// In EKS, credentials come from the pod's IAM role (IRSA / Pod Identity): no keys in the app.
function createBedrockSummarizer({ region, modelId, client }) {
  if (!modelId) throw new Error('BEDROCK_MODEL_ID must be set when SUMMARY_PROVIDER=bedrock');

  // Loaded lazily so the SDK is only initialised when Bedrock is actually used.
  const { BedrockRuntimeClient, ConverseCommand } = require('@aws-sdk/client-bedrock-runtime');
  const bedrock = client || new BedrockRuntimeClient({ region });

  return {
    async summarize(channel, messages) {
      if (messages.length === 0) return `#${channel.name} is quiet: no messages yet.`;

      const out = await bedrock.send(new ConverseCommand({
        modelId,
        messages: [{ role: 'user', content: [{ text: buildPrompt(channel, messages) }] }],
        inferenceConfig: { maxTokens: 400, temperature: 0.2 },
      }));
      const parts = out.output?.message?.content || [];
      return parts.map((p) => p.text || '').join('').trim();
    },
  };
}

module.exports = { createBedrockSummarizer };
