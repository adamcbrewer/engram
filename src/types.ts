import { z } from 'zod/v4';

export interface HarvestedMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface HarvestedSession {
  id: string;
  tool: string;
  project: string;
  startTime: string;
  endTime: string;
  messages: HarvestedMessage[];
  isSubagent?: boolean;
  parentSessionId?: string;
  tokenUsage?: { input: number; output: number };
}

export interface Harvester {
  name: string;
  detect(): Promise<boolean>;
  harvest(since: string): Promise<HarvestedSession[]>;
}

export type SubagentMode = 'flag' | 'inline' | 'skip';

export const HarvesterConfigSchema = z.object({
  enabled: z.boolean(),
  path: z.string(),
});

export const ConfigSchema = z.object({
  version: z.number(),
  topicId: z.string().optional(),
  network: z.enum(['local', 'testnet', 'mainnet']).default('local'),
  operatorId: z.string().optional(),
  operatorKey: z.string().optional(),
  summarizer: z.object({
    model: z.string().default('claude-sonnet-4-20250514'),
    apiKeyEnv: z.string().default('ANTHROPIC_API_KEY'),
  }),
  context: z.object({
    windowDays: z.number().default(7),
  }),
  harvesters: z.record(z.string(), HarvesterConfigSchema),
  subagentMode: z.enum(['flag', 'inline', 'skip']).default('flag'),
});

export type Config = z.infer<typeof ConfigSchema>;
export type HarvesterConfig = z.infer<typeof HarvesterConfigSchema>;

export const BookmarkHarvesterSchema = z.object({
  processedSessions: z.record(z.string(), z.string()),
  highWatermark: z.string(),
});

export const BookmarkSchema = z.object({
  lastRun: z.string(),
  harvesters: z.record(z.string(), BookmarkHarvesterSchema),
});

export type Bookmark = z.infer<typeof BookmarkSchema>;
export type BookmarkHarvester = z.infer<typeof BookmarkHarvesterSchema>;

export interface JournalEntry {
  content: string;
  date: string;
  runTimestamp: string;
  hash: string;
  sessionsProcessed: number;
  tools: string[];
  projects: string[];
}
