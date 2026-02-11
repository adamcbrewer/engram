import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { generatePKCE } from './pkce.js';
import { ENGRAM_DIR } from '../lib/paths.js';

const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const AUTH_PATH = join(ENGRAM_DIR, 'auth.json');

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface StoredAuth {
  type: 'oauth';
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export function getAuthorizeURL(): { url: string; verifier: string } {
  const pkce = generatePKCE();

  const url = new URL('https://claude.ai/oauth/authorize');
  url.searchParams.set('code', 'true');
  url.searchParams.set('client_id', CLIENT_ID);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set(
    'redirect_uri',
    'https://console.anthropic.com/oauth/code/callback',
  );
  url.searchParams.set('scope', 'org:create_api_key user:profile user:inference');
  url.searchParams.set('code_challenge', pkce.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', pkce.verifier);

  return { url: url.toString(), verifier: pkce.verifier };
}

export async function exchangeCode(code: string, verifier: string): Promise<OAuthTokens> {
  const splits = code.split('#');
  const response = await fetch('https://console.anthropic.com/v1/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: splits[0],
      state: splits[1],
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      redirect_uri: 'https://console.anthropic.com/oauth/code/callback',
      code_verifier: verifier,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OAuth token exchange failed (${response.status}): ${text}`);
  }

  const json = await response.json();
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<OAuthTokens> {
  const response = await fetch('https://console.anthropic.com/v1/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: CLIENT_ID,
    }),
  });

  if (!response.ok) {
    throw new Error(`Token refresh failed (${response.status})`);
  }

  const json = await response.json();
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
}

export async function saveTokens(
  tokens: OAuthTokens,
  authPath: string = AUTH_PATH,
): Promise<void> {
  const stored: StoredAuth = {
    type: 'oauth',
    ...tokens,
  };
  const tmpPath = authPath + '.tmp';
  await writeFile(tmpPath, JSON.stringify(stored, null, 2) + '\n', {
    mode: 0o600,
  });
  await rename(tmpPath, authPath);
}

export async function loadTokens(
  authPath: string = AUTH_PATH,
): Promise<OAuthTokens | null> {
  if (!existsSync(authPath)) return null;
  const raw = await readFile(authPath, 'utf-8');
  const parsed = JSON.parse(raw) as StoredAuth;
  if (parsed.type !== 'oauth') return null;
  return {
    accessToken: parsed.accessToken,
    refreshToken: parsed.refreshToken,
    expiresAt: parsed.expiresAt,
  };
}

export async function clearTokens(authPath: string = AUTH_PATH): Promise<void> {
  if (existsSync(authPath)) {
    await unlink(authPath);
  }
}

export async function getValidAccessToken(authPath: string = AUTH_PATH): Promise<string> {
  const tokens = await loadTokens(authPath);
  if (!tokens) {
    throw new Error(
      'Not authenticated. Run "engram auth login" to sign in with your Anthropic subscription.',
    );
  }

  const bufferMs = 60_000;
  if (tokens.expiresAt > Date.now() + bufferMs) {
    return tokens.accessToken;
  }

  const refreshed = await refreshAccessToken(tokens.refreshToken);
  await saveTokens(refreshed, authPath);
  return refreshed.accessToken;
}
