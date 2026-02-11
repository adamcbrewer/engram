import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  loadBookmark,
  saveBookmark,
  getHarvesterWatermark,
  advanceBookmark,
} from './bookmark.js';
import type { Bookmark } from '../types.js';

describe('Bookmark', () => {
  let tmpDir: string;
  let bookmarkPath: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'engram-test-'));
    bookmarkPath = join(tmpDir, 'bookmark.json');
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true });
  });

  it('returns empty bookmark when file does not exist', async () => {
    const bookmark = await loadBookmark(bookmarkPath);
    expect(bookmark.lastRun).toBe(new Date(0).toISOString());
    expect(bookmark.harvesters).toEqual({});
  });

  it('saves and loads bookmark atomically', async () => {
    const bookmark: Bookmark = {
      lastRun: '2026-02-10T12:00:00Z',
      harvesters: {
        opencode: {
          processedSessions: { ses_001: '2026-02-10T12:00:00Z' },
          highWatermark: '2026-02-10T12:00:00Z',
        },
      },
    };

    await saveBookmark(bookmark, bookmarkPath);

    const raw = await readFile(bookmarkPath, 'utf-8');
    const parsed = JSON.parse(raw);
    expect(parsed.lastRun).toBe('2026-02-10T12:00:00Z');
    expect(parsed.harvesters.opencode.processedSessions.ses_001).toBe(
      '2026-02-10T12:00:00Z',
    );

    const loaded = await loadBookmark(bookmarkPath);
    expect(loaded).toEqual(bookmark);
  });

  it('getHarvesterWatermark returns epoch for unknown harvester', () => {
    const bookmark: Bookmark = { lastRun: '', harvesters: {} };
    const wm = getHarvesterWatermark(bookmark, 'unknown');
    expect(wm).toBe(new Date(0).toISOString());
  });

  it('getHarvesterWatermark returns stored watermark', () => {
    const bookmark: Bookmark = {
      lastRun: '',
      harvesters: {
        opencode: {
          processedSessions: {},
          highWatermark: '2026-02-10T12:00:00Z',
        },
      },
    };
    expect(getHarvesterWatermark(bookmark, 'opencode')).toBe(
      '2026-02-10T12:00:00Z',
    );
  });

  it('advanceBookmark adds session and updates watermark', () => {
    const bookmark: Bookmark = { lastRun: '', harvesters: {} };

    const updated = advanceBookmark(
      bookmark,
      'opencode',
      'ses_001',
      '2026-02-10T12:00:00Z',
    );

    expect(updated.harvesters.opencode.processedSessions.ses_001).toBe(
      '2026-02-10T12:00:00Z',
    );
    expect(updated.harvesters.opencode.highWatermark).toBe(
      '2026-02-10T12:00:00Z',
    );
  });

  it('advanceBookmark only advances watermark forward', () => {
    const bookmark: Bookmark = {
      lastRun: '',
      harvesters: {
        opencode: {
          processedSessions: { ses_001: '2026-02-10T14:00:00Z' },
          highWatermark: '2026-02-10T14:00:00Z',
        },
      },
    };

    const updated = advanceBookmark(
      bookmark,
      'opencode',
      'ses_002',
      '2026-02-10T10:00:00Z',
    );

    expect(updated.harvesters.opencode.highWatermark).toBe(
      '2026-02-10T14:00:00Z',
    );
    expect(
      updated.harvesters.opencode.processedSessions.ses_002,
    ).toBeDefined();
  });
});
