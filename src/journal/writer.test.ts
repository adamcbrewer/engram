import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendToJournal, readJournal } from './writer.js';
import { sha256 } from '../lib/hash.js';

describe('Journal Writer', () => {
  let tmpDir: string;
  let journalDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'engram-journal-'));
    journalDir = join(tmpDir, 'journal');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true });
  });

  it('creates new journal file with date header', async () => {
    const entry = await appendToJournal(
      '2026-02-10',
      'Test content',
      {
        runTimestamp: '2026-02-10T12:00:00Z',
        sessionsProcessed: 1,
        tools: ['opencode'],
        projects: ['my-app'],
      },
      journalDir,
    );

    const content = await readFile(join(journalDir, '2026-02-10.md'), 'utf-8');
    expect(content).toContain('# 2026-02-10');
    expect(content).toContain('Test content');
    expect(content).toContain('engram digest');
    expect(entry.hash).toBe(sha256('Test content'));
  });

  it('appends to existing journal with separator', async () => {
    await appendToJournal(
      '2026-02-10',
      'First entry',
      {
        runTimestamp: '2026-02-10T09:00:00Z',
        sessionsProcessed: 1,
        tools: ['opencode'],
        projects: ['app-a'],
      },
      journalDir,
    );

    await appendToJournal(
      '2026-02-10',
      'Second entry',
      {
        runTimestamp: '2026-02-10T13:00:00Z',
        sessionsProcessed: 2,
        tools: ['opencode'],
        projects: ['app-b'],
      },
      journalDir,
    );

    const content = await readFile(join(journalDir, '2026-02-10.md'), 'utf-8');
    expect(content).toContain('First entry');
    expect(content).toContain('---');
    expect(content).toContain('Second entry');
  });

  it('readJournal returns null for missing date', async () => {
    const result = await readJournal('2099-01-01', journalDir);
    expect(result).toBeNull();
  });

  it('readJournal returns content for existing date', async () => {
    await appendToJournal(
      '2026-02-10',
      'Some work',
      {
        runTimestamp: '2026-02-10T12:00:00Z',
        sessionsProcessed: 1,
        tools: ['opencode'],
        projects: ['test'],
      },
      journalDir,
    );

    const result = await readJournal('2026-02-10', journalDir);
    expect(result).toContain('Some work');
  });

  it('returns correct metadata in journal entry', async () => {
    const entry = await appendToJournal(
      '2026-02-10',
      'Work done',
      {
        runTimestamp: '2026-02-10T12:00:00Z',
        sessionsProcessed: 3,
        tools: ['opencode'],
        projects: ['app-a', 'app-b'],
      },
      journalDir,
    );

    expect(entry.date).toBe('2026-02-10');
    expect(entry.sessionsProcessed).toBe(3);
    expect(entry.tools).toEqual(['opencode']);
    expect(entry.projects).toEqual(['app-a', 'app-b']);
    expect(entry.runTimestamp).toBe('2026-02-10T12:00:00Z');
  });
});
