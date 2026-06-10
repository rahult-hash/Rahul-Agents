import { LLMClient } from '../llm-client';
import { RewriteChange } from '../types';

export interface RewriteDiffContext {
 topic: string;
 original: string;
 rewritten: string;
}

export interface RewriteDiffResult {
 summary: string;
 changes: RewriteChange[];
}

const SLICE = 10000;

const SCHEMA = `{
 "summary": "2-4 sentence editorial summary of the direction taken",
 "changes": [
 {
 "type": "rewrite",
 "originalText": "verbatim quote from the original (or null for new additions)",
 "newText": "the replacement or new text (or null for removals)",
 "paragraphIndex": 3,
 "reason": "specific reason for this change"
 }
 ]
}`;

export async function runRewriteDiffAgent(
 llm: LLMClient,
 ctx: RewriteDiffContext
): Promise<RewriteDiffResult> {
 const prompt = `You are a senior editor doing a post-rewrite diff review. You did NOT write either article, your job is to read both and produce an honest change log.

Topic: "${ctx.topic}"

# Original article
${ctx.original.slice(0, SLICE)}

# Rewritten article
${ctx.rewritten.slice(0, SLICE)}

# Your job
Produce:
1. summary, 2-4 sentences capturing the editorial direction the rewrite took
2. changes, 8-15 meaningful edits between the two versions

# Rules for each change
- type: one of "rewrite" | "addition" | "removal" | "restructure"
- originalText: verbatim quote from the ORIGINAL. Use null for additions (no original).
- newText: verbatim quote from the REWRITTEN. Use null for removals.
- paragraphIndex: integer index of the ORIGINAL paragraph this maps to (1-based). Use null if it's a new section or global restructure.
- reason: a specific reason, name the editorial intent

# What to include
- Substantive sentence/paragraph rewrites
- Sections added or removed
- Structural reordering
- New facts, examples, or sections incorporated
- Removed template phrasings

# What to skip
- Single-word tweaks
- Punctuation changes
- Capitalization

# JSON rules
- Output ONLY JSON. Start with {, end with }.
- Use null (not the string "null") for missing fields.
- Integers stay unquoted (paragraphIndex).
- ASCII quotes only.

Schema:
${SCHEMA}`;

 return await llm.analyzeWithStructuredOutput<RewriteDiffResult>(
 'rewriteDiff',
 prompt,
 SCHEMA,
 2500
 );
}
