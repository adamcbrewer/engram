import { describe, it, expect } from 'vitest';
import { sha256 } from './hash.js';

describe('sha256', () => {
  it('produces consistent hash for same input', () => {
    const a = sha256('hello world');
    const b = sha256('hello world');
    expect(a).toBe(b);
  });

  it('produces different hash for different input', () => {
    const a = sha256('hello');
    const b = sha256('world');
    expect(a).not.toBe(b);
  });

  it('prefixes with sha256:', () => {
    const result = sha256('test');
    expect(result.startsWith('sha256:')).toBe(true);
  });

  it('produces 64-char hex after prefix', () => {
    const result = sha256('test');
    const hex = result.slice('sha256:'.length);
    expect(hex.length).toBe(64);
    expect(/^[a-f0-9]+$/.test(hex)).toBe(true);
  });
});
