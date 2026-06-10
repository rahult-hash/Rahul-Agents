/**
 * LLM credential resolution.
 *
 * Prefers LITELLM_* env vars to avoid colliding with the ANTHROPIC_* env vars
 * Claude Code / other tools set in your shell. Falls back to ANTHROPIC_* for
 * backwards compatibility, but only if LITELLM_* isn't set.
 */
export interface LlmConfig {
  baseUrl: string | undefined;
  authToken: string | undefined;
  model: string;
}

export function getLlmConfig(): LlmConfig {
  // Prefer the unambiguous names
  const baseUrl = process.env.LITELLM_BASE_URL || process.env.ANTHROPIC_BASE_URL;
  const authToken = process.env.LITELLM_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN;
  const model =
    process.env.LITELLM_MODEL ||
    process.env.ANTHROPIC_MODEL ||
    'glm-4-7-flash';
  return { baseUrl, authToken, model };
}
