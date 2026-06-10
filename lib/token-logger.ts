import { promises as fs } from 'fs';
import path from 'path';

export interface TokenLogEntry {
  timestamp: string;
  requestId: string;
  endpoint: string;
  section: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  model: string;
  durationMs?: number;
  meta?: Record<string, unknown>;
}

const LOG_DIR = path.join(process.cwd(), 'logs');
const INFO_LOG = path.join(LOG_DIR, 'info.jsonl');
const CONTENT_LOG = path.join(LOG_DIR, 'content.jsonl');

let dirChecked = false;
let fileWritable = true;

async function ensureLogDir(): Promise<void> {
  if (dirChecked) return;
  dirChecked = true;
  try {
    await fs.mkdir(LOG_DIR, { recursive: true });
  } catch {
    fileWritable = false;
  }
}

/**
 * Bucket an entry into either info.jsonl or content.jsonl based on its endpoint.
 * - info.jsonl  → Info Gain analyzer + rewrite flow (the analyze tool)
 * - content.jsonl → Content workflows (outline, generation, domain context, etc.)
 */
function bucketFor(endpoint: string): string {
  const e = endpoint.toLowerCase();
  if (e === 'analyze' || e.startsWith('analyze/') || e === 'rewrite' || e.startsWith('rewrite/')) {
    return INFO_LOG;
  }
  return CONTENT_LOG;
}

export async function appendTokenLog(entry: TokenLogEntry): Promise<void> {
  const line = JSON.stringify(entry);
  console.log(`[TOKENS] ${line}`);

  if (!fileWritable) return;

  try {
    await ensureLogDir();
    await fs.appendFile(bucketFor(entry.endpoint), line + '\n', 'utf8');
  } catch {
    fileWritable = false;
  }
}

export function generateRequestId(): string {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8)
  );
}
