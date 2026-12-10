// OpenAI-compatible chat provider. Credentials and endpoint are server configuration only;
// callers cannot supply API keys, URLs, or model names in request bodies.

function safeProviderDetail(body, apiKey) {
  let detail = '';
  let providerCode = '';
  try {
    const payload = JSON.parse(body);
    const providerError = payload?.error;
    if (typeof providerError?.message === 'string') detail = providerError.message;
    if (typeof providerError?.code === 'string') providerCode = providerError.code;
    else if (typeof providerError?.type === 'string') providerCode = providerError.type;
  } catch {
    // Do not expose unstructured response bodies; they may contain sensitive data.
  }

  detail = detail
    .replaceAll(apiKey, '[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/gsk_[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 400);

  providerCode = providerCode.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80);
  return { detail, providerCode };
}

export function createChatProvider({ apiKey, baseUrl = 'https://api.openai.com/v1', model, fetchImpl = fetch, timeoutMs = 60_000 } = {}) {
  if (!apiKey || typeof apiKey !== 'string') throw new Error('AI provider API key is required');
  if (!model || typeof model !== 'string') throw new Error('AI model name is required');
  const endpoint = new URL(baseUrl);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))) {
    throw new Error('AI provider URL must use HTTPS (HTTP is allowed only for localhost)');
  }
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw new Error('AI provider URL must not contain credentials, query, or fragment');
  endpoint.pathname = endpoint.pathname.replace(/\/$/, '') + '/chat/completions';

  return {
    model,
    async complete(messages) {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, temperature: 0.4 }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const status = response.status;
        const rawBody = await response.text().catch(() => '');
        const { detail, providerCode } = safeProviderDetail(rawBody, apiKey);
        const reason = detail || (
          status === 401 ? 'Check that the API key is valid and active.' :
          status === 403 ? 'The API key or account may not have permission to use this resource.' :
          status === 404 ? 'Check the configured model ID and API endpoint.' :
          status === 429 ? 'The provider rate limit or quota has been reached.' :
          status >= 500 ? 'The provider is temporarily unavailable.' :
          'Check the provider request configuration.'
        );
        const e = new Error(`AI provider request failed (HTTP ${status})${providerCode ? ` [${providerCode}]` : ''}: ${reason}`);
        e.status = status;
        e.providerCode = providerCode || undefined;
        throw e;
      }
      const payload = await response.json();
      const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('AI provider returned an empty or unsupported response');
      return content.trim().slice(0, 100_000);
    },
  };
}
