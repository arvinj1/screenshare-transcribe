import Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import type { AISettings } from './aiSettings'
import { compactMapForPrompt, type MindMap, type MindMapDelta, type MindMapPatch } from './mindMap'

const REQUEST_TIMEOUT_MS = 45_000

const PatchSchema = z.object({
  add: z.array(z.object({
    id: z.string().optional(),
    label: z.string(),
    parentId: z.string().nullable().optional(),
    parentLabel: z.string().nullable().optional(),
    slideNumber: z.number().nullable().optional(),
    timestamp: z.number().nullable().optional(),
    excerpt: z.string().optional(),
  })).optional(),
  merge: z.array(z.object({
    fromId: z.string(),
    intoId: z.string(),
  })).optional(),
  rename: z.array(z.object({
    id: z.string(),
    label: z.string(),
  })).optional(),
})

function createClient(apiKey: string): Anthropic {
  return new Anthropic({
    apiKey: apiKey.trim(),
    dangerouslyAllowBrowser: true,
    maxRetries: 1,
    timeout: REQUEST_TIMEOUT_MS,
  })
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

export async function extractMindMapPatch(
  map: MindMap,
  delta: MindMapDelta,
  settings: AISettings,
): Promise<MindMapPatch> {
  const slides = delta.slides.map(slide =>
    `Slide ${slide.slideNumber} @ ${slide.timestamp}: ${clip(slide.text, 500)}`,
  ).join('\n')
  const speech = delta.speech.map(line =>
    `Speech @ ${line.timestamp}${line.slideNumber ? ` (slide ${line.slideNumber})` : ''}: ${clip(line.text, 280)}`,
  ).join('\n')

  const prompt = [
    'Update a live mind map for a presentation. Use only the new material plus the current map.',
    'Return JSON only, with optional arrays add, merge, and rename.',
    'add items: label, optional parentId or parentLabel, slideNumber, timestamp, excerpt.',
    'Prefer short topic labels. Merge duplicates. Do not invent topics that are not in the new text.',
    'Keep the map small: add at most 8 nodes in one update.',
    '',
    'Current map:',
    compactMapForPrompt(map),
    '',
    'New slides:',
    slides || '(none)',
    '',
    'New speech:',
    speech || '(none)',
  ].join('\n')

  const response = await createClient(settings.apiKey).messages.create({
    model: settings.model,
    max_tokens: 1200,
    messages: [{ role: 'user', content: prompt }],
  })

  const text = response.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('\n')
  const jsonStart = text.indexOf('{')
  const jsonEnd = text.lastIndexOf('}')
  if (jsonStart < 0 || jsonEnd <= jsonStart) throw new Error('Claude did not return a mind map update')
  return PatchSchema.parse(JSON.parse(text.slice(jsonStart, jsonEnd + 1)))
}
