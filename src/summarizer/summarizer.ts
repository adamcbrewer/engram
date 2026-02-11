import type { HarvestedSession, Config } from '../types.js';
import { createAnthropicClient } from '../auth/client.js';

const SYSTEM_PROMPT = `You are a work journal assistant. You receive raw AI coding session transcripts from today and produce a concise, structured summary.

Output format (markdown):

## {time_range} — {primary_activity}

**Projects:** {comma-separated project names}

### What was done
- {concise bullet points of actual work completed}

### Decisions made
- {any architectural, technical, or process decisions with brief rationale}

### Unfinished / blocked
- {things started but not completed, with enough context to resume}

### Notable
- {bugs found, surprises, learnings — only if genuinely notable, skip if nothing}

Rules:
- Be concise. Each bullet should be 1-2 sentences max.
- Use project names to disambiguate when sessions span multiple projects.
- Focus on WHAT and WHY, not HOW (skip implementation details).
- If a session was mostly exploration/research with no concrete output, say so briefly.
- Omit empty sections.`;

const MAX_SESSION_TOKENS = 50_000;
const CHARS_PER_TOKEN_ESTIMATE = 4;
const MAX_SESSION_CHARS = MAX_SESSION_TOKENS * CHARS_PER_TOKEN_ESTIMATE;

function truncateSession(session: HarvestedSession): HarvestedSession {
  const totalChars = session.messages.reduce((sum, m) => sum + m.content.length, 0);

  if (totalChars <= MAX_SESSION_CHARS) return session;

  const keepChars = MAX_SESSION_CHARS;
  const keepFront = Math.floor(keepChars * 0.2);
  const keepBack = Math.floor(keepChars * 0.2);

  let frontChars = 0;
  let frontIdx = 0;
  for (let i = 0; i < session.messages.length; i++) {
    frontChars += session.messages[i].content.length;
    if (frontChars >= keepFront) {
      frontIdx = i + 1;
      break;
    }
  }

  let backChars = 0;
  let backIdx = session.messages.length;
  for (let i = session.messages.length - 1; i >= 0; i--) {
    backChars += session.messages[i].content.length;
    if (backChars >= keepBack) {
      backIdx = i;
      break;
    }
  }

  const omitted = backIdx - frontIdx;
  const truncatedMessages = [
    ...session.messages.slice(0, frontIdx),
    {
      role: 'assistant' as const,
      content: `[... ${omitted} messages omitted for brevity ...]`,
      timestamp: session.messages[frontIdx]?.timestamp ?? session.startTime,
    },
    ...session.messages.slice(backIdx),
  ];

  return { ...session, messages: truncatedMessages };
}

function formatSessionsForPrompt(sessions: HarvestedSession[]): string {
  return sessions
    .map((s) => {
      const truncated = truncateSession(s);
      const header = [
        `--- Session: ${s.id} ---`,
        `Tool: ${s.tool}`,
        `Project: ${s.project}`,
        `Time: ${s.startTime} to ${s.endTime}`,
        s.isSubagent ? `(Subagent of ${s.parentSessionId})` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const messages = truncated.messages
        .map((m) => `[${m.role}] ${m.content}`)
        .join('\n\n');

      return `${header}\n\n${messages}`;
    })
    .join('\n\n===\n\n');
}

export interface SummaryResult {
  text: string;
  usage: { input: number; output: number };
}

export async function summarize(
  sessions: HarvestedSession[],
  config: Config,
): Promise<SummaryResult> {
  const client = await createAnthropicClient(config);
  const userContent = formatSessionsForPrompt(sessions);

  const response = await client.messages.create({
    model: config.summarizer.model,
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `Here are today's coding sessions to summarize:\n\n${userContent}`,
      },
    ],
  });

  const textBlock = response.content.find((block) => block.type === 'text');
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('No text response from summarizer');
  }

  return {
    text: textBlock.text,
    usage: {
      input: response.usage.input_tokens,
      output: response.usage.output_tokens,
    },
  };
}

export { formatSessionsForPrompt, truncateSession };
