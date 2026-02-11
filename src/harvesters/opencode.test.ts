import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOpenCodeHarvester } from './opencode.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const FIXTURE_PATH = join(__dirname, '..', '__fixtures__', 'opencode');

describe('OpenCode Harvester', () => {
  it('detects storage directory', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH);
    expect(await harvester.detect()).toBe(true);
  });

  it('returns false for non-existent path', async () => {
    const harvester = createOpenCodeHarvester('/nonexistent/path');
    expect(await harvester.detect()).toBe(false);
  });

  it('harvests sessions after watermark', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'flag');
    const sessions = await harvester.harvest(new Date(0).toISOString());

    expect(sessions.length).toBeGreaterThanOrEqual(1);

    const main = sessions.find((s) => s.id === 'ses_test001');
    expect(main).toBeDefined();
    expect(main!.tool).toBe('opencode');
    expect(main!.project).toBe('my-webapp');
    expect(main!.messages.length).toBe(2);
    expect(main!.isSubagent).toBe(false);
  });

  it('extracts text and tool content from parts', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'flag');
    const sessions = await harvester.harvest(new Date(0).toISOString());
    const main = sessions.find((s) => s.id === 'ses_test001')!;

    const userMsg = main.messages.find((m) => m.role === 'user');
    expect(userMsg!.content).toContain('Refactor the auth middleware');

    const assistantMsg = main.messages.find((m) => m.role === 'assistant');
    expect(assistantMsg!.content).toContain('JWT tokens');
    expect(assistantMsg!.content).toContain('[edit:');
  });

  it('flags subagent sessions in flag mode', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'flag');
    const sessions = await harvester.harvest(new Date(0).toISOString());

    const sub = sessions.find((s) => s.id === 'ses_sub001');
    expect(sub).toBeDefined();
    expect(sub!.isSubagent).toBe(true);
    expect(sub!.parentSessionId).toBe('ses_test001');
  });

  it('skips subagent sessions in skip mode', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'skip');
    const sessions = await harvester.harvest(new Date(0).toISOString());

    const sub = sessions.find((s) => s.id === 'ses_sub001');
    expect(sub).toBeUndefined();
  });

  it('inlines subagent messages in inline mode', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'inline');
    const sessions = await harvester.harvest(new Date(0).toISOString());

    expect(sessions.find((s) => s.id === 'ses_sub001')).toBeUndefined();

    const main = sessions.find((s) => s.id === 'ses_test001')!;
    const inlined = main.messages.find((m) =>
      m.content.includes('[subagent]'),
    );
    expect(inlined).toBeDefined();
  });

  it('returns empty array when no sessions after watermark', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'flag');
    const sessions = await harvester.harvest(new Date(2099, 0, 1).toISOString());
    expect(sessions).toEqual([]);
  });

  it('accumulates token usage', async () => {
    const harvester = createOpenCodeHarvester(FIXTURE_PATH, 'flag');
    const sessions = await harvester.harvest(new Date(0).toISOString());
    const main = sessions.find((s) => s.id === 'ses_test001')!;

    expect(main.tokenUsage).toBeDefined();
    expect(main.tokenUsage!.input).toBe(500);
    expect(main.tokenUsage!.output).toBe(200);
  });
});
