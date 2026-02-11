import { describe, it, expect } from 'vitest';
import { formatSessionsForPrompt, truncateSession } from './summarizer.js';
import type { HarvestedSession } from '../types.js';

const makeSession = (
  overrides: Partial<HarvestedSession> = {},
): HarvestedSession => ({
  id: 'ses_001',
  tool: 'opencode',
  project: 'my-app',
  startTime: '2026-02-10T09:00:00Z',
  endTime: '2026-02-10T10:30:00Z',
  messages: [
    { role: 'user', content: 'Fix the auth bug', timestamp: '2026-02-10T09:00:00Z' },
    {
      role: 'assistant',
      content: 'I found the issue in the middleware.',
      timestamp: '2026-02-10T09:01:00Z',
    },
  ],
  ...overrides,
});

describe('formatSessionsForPrompt', () => {
  it('formats sessions with header and messages', () => {
    const result = formatSessionsForPrompt([makeSession()]);

    expect(result).toContain('Session: ses_001');
    expect(result).toContain('Tool: opencode');
    expect(result).toContain('Project: my-app');
    expect(result).toContain('[user] Fix the auth bug');
    expect(result).toContain('[assistant] I found the issue');
  });

  it('marks subagent sessions', () => {
    const result = formatSessionsForPrompt([
      makeSession({ isSubagent: true, parentSessionId: 'ses_parent' }),
    ]);

    expect(result).toContain('Subagent of ses_parent');
  });

  it('separates multiple sessions', () => {
    const result = formatSessionsForPrompt([
      makeSession({ id: 'ses_001' }),
      makeSession({ id: 'ses_002', project: 'other-app' }),
    ]);

    expect(result).toContain('ses_001');
    expect(result).toContain('ses_002');
    expect(result).toContain('===');
  });
});

describe('truncateSession', () => {
  it('returns session unchanged if under token limit', () => {
    const session = makeSession();
    const result = truncateSession(session);
    expect(result.messages).toEqual(session.messages);
  });

  it('truncates large sessions', () => {
    const longContent = 'x'.repeat(250_000);
    const messages = Array.from({ length: 20 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: longContent,
      timestamp: `2026-02-10T09:${String(i).padStart(2, '0')}:00Z`,
    }));

    const session = makeSession({ messages });
    const result = truncateSession(session);

    expect(result.messages.length).toBeLessThan(messages.length);
    const omittedMsg = result.messages.find((m) =>
      m.content.includes('messages omitted'),
    );
    expect(omittedMsg).toBeDefined();
  });
});
