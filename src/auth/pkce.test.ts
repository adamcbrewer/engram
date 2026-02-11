import { describe, it, expect } from 'vitest';
import { generatePKCE } from './pkce.js';

describe('PKCE', () => {
  it('generates a verifier and challenge', () => {
    const { verifier, challenge } = generatePKCE();
    expect(verifier).toBeTruthy();
    expect(challenge).toBeTruthy();
    expect(verifier).not.toBe(challenge);
  });

  it('generates unique values each call', () => {
    const a = generatePKCE();
    const b = generatePKCE();
    expect(a.verifier).not.toBe(b.verifier);
    expect(a.challenge).not.toBe(b.challenge);
  });

  it('produces base64url-safe strings', () => {
    const { verifier, challenge } = generatePKCE();
    const base64urlRegex = /^[A-Za-z0-9_-]+$/;
    expect(base64urlRegex.test(verifier)).toBe(true);
    expect(base64urlRegex.test(challenge)).toBe(true);
  });
});
