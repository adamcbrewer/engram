import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveTokens, loadTokens, clearTokens } from './oauth.js';
import type { OAuthTokens } from './oauth.js';

describe('OAuth token storage', () => {
  let tmpDir: string;
  let authPath: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'engram-auth-'));
    authPath = join(tmpDir, 'auth.json');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true });
  });

  const mockTokens: OAuthTokens = {
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
    expiresAt: Date.now() + 3600_000,
  };

  it('returns null when no tokens stored', async () => {
    const result = await loadTokens(authPath);
    expect(result).toBeNull();
  });

  it('saves and loads tokens', async () => {
    await saveTokens(mockTokens, authPath);
    const loaded = await loadTokens(authPath);

    expect(loaded).toBeDefined();
    expect(loaded!.accessToken).toBe('test-access-token');
    expect(loaded!.refreshToken).toBe('test-refresh-token');
    expect(loaded!.expiresAt).toBe(mockTokens.expiresAt);
  });

  it('saves with restrictive file permissions', async () => {
    await saveTokens(mockTokens, authPath);
    const stats = await stat(authPath);
    const mode = (stats.mode & 0o777).toString(8);
    expect(mode).toBe('600');
  });

  it('clears tokens', async () => {
    await saveTokens(mockTokens, authPath);
    await clearTokens(authPath);
    const loaded = await loadTokens(authPath);
    expect(loaded).toBeNull();
  });

  it('clearTokens does not throw when no file exists', async () => {
    await expect(clearTokens(authPath)).resolves.not.toThrow();
  });

  it('persists type field as oauth', async () => {
    await saveTokens(mockTokens, authPath);
    const raw = JSON.parse(await readFile(authPath, 'utf-8'));
    expect(raw.type).toBe('oauth');
  });
});
