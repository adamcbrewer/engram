import Anthropic from '@anthropic-ai/sdk';
import type { Config } from '../types.js';
import { getValidAccessToken, loadTokens } from './oauth.js';

const OAUTH_BETA_HEADERS = ['oauth-2025-04-20', 'interleaved-thinking-2025-05-14'];
const CLAUDE_CODE_USER_AGENT = 'claude-cli/2.1.2 (external, cli)';
const CLAUDE_CODE_SYSTEM_PREFIX =
  "You are Claude Code, Anthropic's official CLI for Claude.";
const TOOL_PREFIX = 'mcp_';

function transformRequestBody(
  body: string | undefined | null,
): string | undefined | null {
  if (!body || typeof body !== 'string') return body;

  try {
    const parsed = JSON.parse(body);

    if (parsed.system && typeof parsed.system === 'string') {
      parsed.system = [
        { type: 'text', text: CLAUDE_CODE_SYSTEM_PREFIX },
        { type: 'text', text: `${CLAUDE_CODE_SYSTEM_PREFIX}\n\n${parsed.system}` },
      ];
    } else if (parsed.system && Array.isArray(parsed.system)) {
      parsed.system.unshift({ type: 'text', text: CLAUDE_CODE_SYSTEM_PREFIX });
      if (parsed.system[1]?.text) {
        parsed.system[1] = {
          ...parsed.system[1],
          text: `${CLAUDE_CODE_SYSTEM_PREFIX}\n\n${parsed.system[1].text}`,
        };
      }
    } else {
      parsed.system = [{ type: 'text', text: CLAUDE_CODE_SYSTEM_PREFIX }];
    }

    if (parsed.tools && Array.isArray(parsed.tools)) {
      parsed.tools = parsed.tools.map((tool: Record<string, unknown>) => ({
        ...tool,
        name: tool.name ? `${TOOL_PREFIX}${tool.name}` : tool.name,
      }));
    }

    if (parsed.messages && Array.isArray(parsed.messages)) {
      parsed.messages = parsed.messages.map((msg: Record<string, unknown>) => {
        if (msg.content && Array.isArray(msg.content)) {
          msg.content = msg.content.map((block: Record<string, unknown>) => {
            if (block.type === 'tool_use' && block.name) {
              return { ...block, name: `${TOOL_PREFIX}${block.name}` };
            }
            if (block.type === 'tool_result' && block.tool_use_id) {
              return block;
            }
            return block;
          });
        }
        return msg;
      });
    }

    return JSON.stringify(parsed);
  } catch {
    return body;
  }
}

function stripToolPrefix(text: string): string {
  return text.replace(/"name"\s*:\s*"mcp_([^"]+)"/g, '"name": "$1"');
}

function createOAuthFetch(
  getToken: () => Promise<string>,
): (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const token = await getToken();

    const headers = new Headers(init?.headers);
    headers.set('authorization', `Bearer ${token}`);
    headers.set('user-agent', CLAUDE_CODE_USER_AGENT);
    headers.delete('x-api-key');

    const existing = headers.get('anthropic-beta') || '';
    const existingList = existing
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);
    const merged = [...new Set([...OAUTH_BETA_HEADERS, ...existingList])].join(',');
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

    const body = transformRequestBody(init?.body as string | undefined);

    const response = await fetch(requestInput, { ...init, body, headers });

    if (response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();

      const stream = new ReadableStream({
        async pull(controller) {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
            return;
          }
          const text = decoder.decode(value, { stream: true });
          controller.enqueue(encoder.encode(stripToolPrefix(text)));
        },
      });

      return new Response(stream, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    }

    return response;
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
      apiKey: null,
      defaultHeaders: { 'x-api-key': null },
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
