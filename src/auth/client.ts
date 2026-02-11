import Anthropic from '@anthropic-ai/sdk';
import type { Config } from '../types.js';
import { getValidAccessToken, loadTokens } from './oauth.js';

const OAUTH_BETA_HEADERS = 'oauth-2025-04-20,interleaved-thinking-2025-05-14';

function createOAuthFetch(
  getToken: () => Promise<string>,
): (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const token = await getToken();

    const headers = new Headers(init?.headers);
    headers.set('authorization', `Bearer ${token}`);
    headers.delete('x-api-key');

    const existing = headers.get('anthropic-beta') || '';
    const existingList = existing
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);
    const required = OAUTH_BETA_HEADERS.split(',');
    const merged = [...new Set([...required, ...existingList])].join(',');
    headers.set('anthropic-beta', merged);

    let url: URL | null = null;
    try {
      if (typeof input === 'string' || input instanceof URL) {
        url = new URL(input.toString());
      } else if (input instanceof Request) {
        url = new URL(input.url);
      }
    } catch {
      url = null;
    }

    let requestInput = input;
    if (url && url.pathname === '/v1/messages' && !url.searchParams.has('beta')) {
      url.searchParams.set('beta', 'true');
      requestInput = input instanceof Request ? new Request(url.toString(), input) : url;
    }

    return fetch(requestInput, { ...init, headers });
  };
}

export type AuthMethod = 'oauth' | 'api-key';

export async function detectAuthMethod(): Promise<AuthMethod | null> {
  const tokens = await loadTokens();
  if (tokens) return 'oauth';

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey) return 'api-key';

  return null;
}

export async function createAnthropicClient(config: Config): Promise<Anthropic> {
  const tokens = await loadTokens();

  if (tokens) {
    return new Anthropic({
      apiKey: '',
      fetch: createOAuthFetch(getValidAccessToken),
    });
  }

  const apiKey = process.env[config.summarizer.apiKeyEnv];
  if (apiKey) {
    return new Anthropic({ apiKey });
  }

  throw new Error(
    'No authentication configured. Either:\n' +
      '  - Run "engram auth login" to use your Claude subscription\n' +
      `  - Set ${config.summarizer.apiKeyEnv} environment variable`,
  );
}
