import { readFile, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { BookmarkSchema, type Bookmark } from '../types.js';
import { BOOKMARK_PATH } from './paths.js';

const EMPTY_BOOKMARK: Bookmark = {
  lastRun: new Date(0).toISOString(),
  harvesters: {},
};

export async function loadBookmark(
  path: string = BOOKMARK_PATH,
): Promise<Bookmark> {
  if (!existsSync(path)) {
    return structuredClone(EMPTY_BOOKMARK);
  }

  const raw = await readFile(path, 'utf-8');
  const parsed = JSON.parse(raw);
  return BookmarkSchema.parse(parsed);
}

export async function saveBookmark(
  bookmark: Bookmark,
  path: string = BOOKMARK_PATH,
): Promise<void> {
  const tmpPath = path + '.tmp';
  await writeFile(tmpPath, JSON.stringify(bookmark, null, 2) + '\n');
  await rename(tmpPath, path);
}

export function getHarvesterWatermark(
  bookmark: Bookmark,
  harvesterName: string,
): string {
  return (
    bookmark.harvesters[harvesterName]?.highWatermark ??
    new Date(0).toISOString()
  );
}

export function advanceBookmark(
  bookmark: Bookmark,
  harvesterName: string,
  sessionId: string,
  sessionTimestamp: string,
): Bookmark {
  const harvester = bookmark.harvesters[harvesterName] ?? {
    processedSessions: {},
    highWatermark: new Date(0).toISOString(),
  };

  harvester.processedSessions[sessionId] = sessionTimestamp;

  if (sessionTimestamp > harvester.highWatermark) {
    harvester.highWatermark = sessionTimestamp;
  }

  return {
    ...bookmark,
    lastRun: new Date().toISOString(),
    harvesters: {
      ...bookmark.harvesters,
      [harvesterName]: harvester,
    },
  };
}
