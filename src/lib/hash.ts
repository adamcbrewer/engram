import { createHash } from 'node:crypto';

export function sha256(content: string): string {
  return 'sha256:' + createHash('sha256').update(content, 'utf-8').digest('hex');
}
