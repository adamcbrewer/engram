import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { glob } from 'glob';
import type {
  Harvester,
  HarvestedSession,
  HarvestedMessage,
  SubagentMode,
} from '../types.js';
import { OPENCODE_STORAGE_PATH } from '../lib/paths.js';

interface OpenCodeProject {
  id: string;
  worktree: string;
}

interface OpenCodeSession {
  id: string;
  projectID: string;
  title?: string;
  parentID?: string;
  directory?: string;
  time: { created: number; updated: number };
  summary?: { additions?: number; deletions?: number; files?: number };
}

interface OpenCodeMessage {
  id: string;
  sessionID: string;
  role: 'user' | 'assistant';
  time: { created: number; completed?: number };
  tokens?: { input: number; output: number };
}

interface OpenCodePart {
  id: string;
  type: string;
  text?: string;
  tool?: string;
  callID?: string;
  state?: {
    status?: string;
    input?: unknown;
    output?: string;
    title?: string;
  };
}

const HARVESTABLE_PART_TYPES = new Set(['text', 'tool']);

function msToISO(ms: number): string {
  return new Date(ms).toISOString();
}

function summarizeTool(part: OpenCodePart): string {
  const toolName = part.tool ?? 'unknown';
  const title = part.state?.title;
  if (title) return `[${toolName}: ${title}]`;
  return `[${toolName}]`;
}

async function readJSON<T>(path: string): Promise<T> {
  const raw = await readFile(path, 'utf-8');
  return JSON.parse(raw) as T;
}

async function loadProjects(
  storagePath: string,
): Promise<Map<string, OpenCodeProject>> {
  const projectDir = join(storagePath, 'project');
  if (!existsSync(projectDir)) return new Map();

  const files = await readdir(projectDir);
  const projects = new Map<string, OpenCodeProject>();

  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    try {
      const project = await readJSON<OpenCodeProject>(join(projectDir, file));
      projects.set(project.id, project);
    } catch {
      // skip malformed project files
    }
  }

  return projects;
}

function projectDisplayName(project: OpenCodeProject | undefined): string {
  if (!project?.worktree || project.worktree === '/') return 'global';
  const parts = project.worktree.split('/');
  return parts[parts.length - 1] || project.worktree;
}

async function loadSessionsAfter(
  storagePath: string,
  sinceMs: number,
): Promise<OpenCodeSession[]> {
  const sessionBaseDir = join(storagePath, 'session');
  if (!existsSync(sessionBaseDir)) return [];

  const projectDirs = await readdir(sessionBaseDir);
  const sessions: OpenCodeSession[] = [];

  for (const projectDir of projectDirs) {
    const projectSessionDir = join(sessionBaseDir, projectDir);
    let files: string[];
    try {
      files = await readdir(projectSessionDir);
    } catch {
      continue;
    }

    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      try {
        const session = await readJSON<OpenCodeSession>(
          join(projectSessionDir, file),
        );
        if (session.time.updated > sinceMs) {
          sessions.push(session);
        }
      } catch {
        // skip malformed sessions
      }
    }
  }

  return sessions;
}

async function loadMessages(
  storagePath: string,
  sessionId: string,
): Promise<OpenCodeMessage[]> {
  const messageDir = join(storagePath, 'message', sessionId);
  if (!existsSync(messageDir)) return [];

  const files = await readdir(messageDir);
  const messages: OpenCodeMessage[] = [];

  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    try {
      const msg = await readJSON<OpenCodeMessage>(join(messageDir, file));
      messages.push(msg);
    } catch {
      // skip malformed messages
    }
  }

  return messages.sort((a, b) => a.time.created - b.time.created);
}

async function loadParts(
  storagePath: string,
  messageId: string,
): Promise<OpenCodePart[]> {
  const partDir = join(storagePath, 'part', messageId);
  if (!existsSync(partDir)) return [];

  const partFiles = await glob('*.json', { cwd: partDir });
  const parts: OpenCodePart[] = [];

  for (const file of partFiles) {
    try {
      const part = await readJSON<OpenCodePart>(join(partDir, file));
      parts.push(part);
    } catch {
      // skip malformed parts
    }
  }

  return parts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function assembleMessageContent(parts: OpenCodePart[]): string {
  const chunks: string[] = [];

  for (const part of parts) {
    if (!HARVESTABLE_PART_TYPES.has(part.type)) continue;

    if (part.type === 'text' && part.text) {
      chunks.push(part.text);
    } else if (part.type === 'tool') {
      chunks.push(summarizeTool(part));
    }
  }

  return chunks.join('\n');
}

function filterSubagents(
  sessions: OpenCodeSession[],
  mode: SubagentMode,
): { main: OpenCodeSession[]; subagent: OpenCodeSession[] } {
  const main: OpenCodeSession[] = [];
  const subagent: OpenCodeSession[] = [];

  for (const session of sessions) {
    if (session.parentID) {
      subagent.push(session);
    } else {
      main.push(session);
    }
  }

  return { main, subagent };
}

export function createOpenCodeHarvester(
  storagePath: string = OPENCODE_STORAGE_PATH,
  subagentMode: SubagentMode = 'flag',
): Harvester {
  return {
    name: 'opencode',

    async detect(): Promise<boolean> {
      return existsSync(storagePath);
    },

    async harvest(since: string): Promise<HarvestedSession[]> {
      const sinceMs = new Date(since).getTime();
      const projects = await loadProjects(storagePath);
      const rawSessions = await loadSessionsAfter(storagePath, sinceMs);

      if (rawSessions.length === 0) return [];

      const { main, subagent } = filterSubagents(rawSessions, subagentMode);

      const sessionsToProcess =
        subagentMode === 'skip'
          ? main
          : [...main, ...subagent];

      const subagentSessionIds = new Set(subagent.map((s) => s.id));
      const subagentByParent = new Map<string, OpenCodeSession[]>();
      if (subagentMode === 'inline') {
        for (const s of subagent) {
          if (!s.parentID) continue;
          const existing = subagentByParent.get(s.parentID) ?? [];
          existing.push(s);
          subagentByParent.set(s.parentID, existing);
        }
      }

      const results: HarvestedSession[] = [];

      for (const session of sessionsToProcess) {
        if (subagentMode === 'inline' && subagentSessionIds.has(session.id)) {
          continue;
        }

        const messages = await loadMessages(storagePath, session.id);
        const harvested: HarvestedMessage[] = [];
        let totalInput = 0;
        let totalOutput = 0;

        for (const msg of messages) {
          const parts = await loadParts(storagePath, msg.id);
          const content = assembleMessageContent(parts);

          if (!content.trim()) continue;

          harvested.push({
            role: msg.role,
            content,
            timestamp: msToISO(msg.time.created),
          });

          if (msg.tokens) {
            totalInput += msg.tokens.input;
            totalOutput += msg.tokens.output;
          }
        }

        if (subagentMode === 'inline') {
          const inlined = subagentByParent.get(session.id) ?? [];
          for (const sub of inlined) {
            const subMessages = await loadMessages(storagePath, sub.id);
            for (const msg of subMessages) {
              const parts = await loadParts(storagePath, msg.id);
              const content = assembleMessageContent(parts);
              if (!content.trim()) continue;
              harvested.push({
                role: msg.role,
                content: `[subagent] ${content}`,
                timestamp: msToISO(msg.time.created),
              });
            }
          }
          harvested.sort(
            (a, b) =>
              new Date(a.timestamp).getTime() -
              new Date(b.timestamp).getTime(),
          );
        }

        if (harvested.length === 0) continue;

        const project = projects.get(session.projectID);

        results.push({
          id: session.id,
          tool: 'opencode',
          project: projectDisplayName(project),
          startTime: msToISO(session.time.created),
          endTime: msToISO(session.time.updated),
          messages: harvested,
          isSubagent:
            subagentMode === 'flag' ? !!session.parentID : undefined,
          parentSessionId:
            subagentMode === 'flag' ? session.parentID ?? undefined : undefined,
          tokenUsage:
            totalInput || totalOutput
              ? { input: totalInput, output: totalOutput }
              : undefined,
        });
      }

      return results.sort(
        (a, b) =>
          new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
      );
    },
  };
}
