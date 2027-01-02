import { extractKeywords } from './textCleaner'

export type MindMapSource = 'local' | 'claude'

export interface MindMapNode {
  id: string
  label: string
  parentId: string | null
  slideNumber: number | null
  timestamp: number | null
  excerpt: string
}

export interface MindMap {
  nodes: MindMapNode[]
  updatedAt: number
  source: MindMapSource
}

export interface MindMapAdd {
  id?: string
  label: string
  parentId?: string | null
  parentLabel?: string | null
  slideNumber?: number | null
  timestamp?: number | null
  excerpt?: string
}

export interface MindMapPatch {
  add?: MindMapAdd[]
  merge?: Array<{ fromId: string; intoId: string }>
  rename?: Array<{ id: string; label: string }>
}

export interface MindMapSlideDelta {
  slideNumber: number
  text: string
  timestamp: number
}

export interface MindMapSpeechDelta {
  id: string
  text: string
  timestamp: number
  slideNumber: number | null
}

export interface MindMapDelta {
  slides: MindMapSlideDelta[]
  speech: MindMapSpeechDelta[]
}

export interface LaidOutNode extends MindMapNode {
  x: number
  y: number
}

const MAX_NODES = 48

export function emptyMindMap(source: MindMapSource = 'local'): MindMap {
  return {
    source,
    updatedAt: Date.now(),
    nodes: [{
      id: 'root',
      label: 'Session',
      parentId: null,
      slideNumber: null,
      timestamp: null,
      excerpt: '',
    }],
  }
}

export function normalizeLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
}

function findByLabel(nodes: MindMapNode[], label: string, parentId: string | null): MindMapNode | undefined {
  const needle = normalizeLabel(label)
  return nodes.find(node => node.parentId === parentId && normalizeLabel(node.label) === needle)
}

function resolveParentId(nodes: MindMapNode[], add: MindMapAdd): string {
  if (add.parentId && nodes.some(node => node.id === add.parentId)) return add.parentId
  if (add.parentLabel) {
    const parent = nodes.find(node => normalizeLabel(node.label) === normalizeLabel(add.parentLabel ?? ''))
    if (parent) return parent.id
  }
  return 'root'
}

/** Apply additions, renames, and merges. Duplicate labels under the same parent collapse into one node. */
export function applyMindMapPatch(map: MindMap, patch: MindMapPatch, source: MindMapSource = map.source): MindMap {
  let nodes = map.nodes.map(node => ({ ...node }))

  for (const rename of patch.rename ?? []) {
    const label = rename.label.trim()
    if (!label) continue
    nodes = nodes.map(node => node.id === rename.id && node.id !== 'root' ? { ...node, label } : node)
  }

  for (const merge of patch.merge ?? []) {
    if (merge.fromId === merge.intoId || merge.fromId === 'root' || merge.intoId === 'root') continue
    const from = nodes.find(node => node.id === merge.fromId)
    const into = nodes.find(node => node.id === merge.intoId)
    if (!from || !into) continue
    nodes = nodes
      .filter(node => node.id !== from.id)
      .map(node => node.parentId === from.id ? { ...node, parentId: into.id } : node)
    if (!into.excerpt && from.excerpt) {
      nodes = nodes.map(node => node.id === into.id ? { ...node, excerpt: from.excerpt } : node)
    }
  }

  for (const add of patch.add ?? []) {
    const label = add.label.trim()
    if (!label || nodes.length >= MAX_NODES) continue
    const parentId = resolveParentId(nodes, add)
    const existing = findByLabel(nodes, label, parentId)
    if (existing) {
      nodes = nodes.map(node => node.id === existing.id ? {
        ...node,
        slideNumber: node.slideNumber ?? add.slideNumber ?? null,
        timestamp: node.timestamp ?? add.timestamp ?? null,
        excerpt: node.excerpt || add.excerpt?.trim() || '',
      } : node)
      continue
    }
    nodes.push({
      id: add.id?.trim() || crypto.randomUUID(),
      label,
      parentId,
      slideNumber: add.slideNumber ?? null,
      timestamp: add.timestamp ?? null,
      excerpt: add.excerpt?.trim() ?? '',
    })
  }

  return { nodes, updatedAt: Date.now(), source }
}

function slideTitle(text: string, slideNumber: number): string {
  const line = text.split('\n').map(part => part.trim()).find(part => part.length >= 3)
  if (!line) return `Slide ${slideNumber}`
  return line.length > 42 ? `${line.slice(0, 42).trim()}…` : line
}

function slideForTimestamp(slides: MindMapSlideDelta[], timestamp: number): number | null {
  let current: number | null = null
  for (const slide of slides) {
    if (slide.timestamp <= timestamp) current = slide.slideNumber
  }
  return current
}

/** Rough offline map: slide titles become topics, keywords become subtopics. */
export function growMindMapLocally(map: MindMap, delta: MindMapDelta, knownSlides: MindMapSlideDelta[] = delta.slides): MindMap {
  const add: MindMapAdd[] = []

  for (const slide of delta.slides) {
    const title = slideTitle(slide.text, slide.slideNumber)
    add.push({
      id: `slide-${slide.slideNumber}`,
      label: title,
      parentId: 'root',
      slideNumber: slide.slideNumber,
      timestamp: slide.timestamp,
      excerpt: slide.text.slice(0, 180),
    })
    for (const keyword of extractKeywords(slide.text, 3)) {
      add.push({
        label: keyword,
        parentLabel: title,
        slideNumber: slide.slideNumber,
        timestamp: slide.timestamp,
        excerpt: slide.text.slice(0, 120),
      })
    }
  }

  for (const speech of delta.speech) {
    const slideNumber = speech.slideNumber ?? slideForTimestamp(knownSlides, speech.timestamp)
    const pendingSlide = slideNumber !== null
      ? delta.slides.find(slide => slide.slideNumber === slideNumber)
      : undefined
    const parent = slideNumber !== null
      ? map.nodes.find(node => node.id === `slide-${slideNumber}`) ?? null
      : null
    const parentLabel = parent?.label
      ?? (pendingSlide ? slideTitle(pendingSlide.text, pendingSlide.slideNumber) : null)
      ?? (slideNumber !== null ? slideTitle('', slideNumber) : 'Session')
    for (const keyword of extractKeywords(speech.text, 2)) {
      add.push({
        label: keyword,
        parentId: parent?.id,
        parentLabel,
        slideNumber,
        timestamp: speech.timestamp,
        excerpt: speech.text.slice(0, 120),
      })
    }
  }

  return applyMindMapPatch(map, { add }, 'local')
}

export function mindMapHeight(nodes: MindMapNode[]): number {
  const childCount = new Map<string | null, number>()
  for (const node of nodes) {
    childCount.set(node.parentId, (childCount.get(node.parentId) ?? 0) + 1)
  }
  const leaves = nodes.filter(node => (childCount.get(node.id) ?? 0) === 0).length
  return Math.max(420, leaves * 28 + 32)
}

export function layoutMindMap(nodes: MindMapNode[], width = 720, height = mindMapHeight(nodes)): LaidOutNode[] {
  const children = new Map<string | null, MindMapNode[]>()
  for (const node of nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const laid: LaidOutNode[] = []
  const place = (node: MindMapNode, depth: number, top: number, bottom: number) => {
    const kids = children.get(node.id) ?? []
    const y = (top + bottom) / 2
    const x = Math.min(width - 160, 28 + depth * 210)
    laid.push({ ...node, x, y })
    if (kids.length === 0) return
    const span = (bottom - top) / kids.length
    kids.forEach((kid, index) => {
      place(kid, depth + 1, top + index * span, top + (index + 1) * span)
    })
  }

  const root = nodes.find(node => node.id === 'root') ?? nodes[0]
  if (root) place(root, 0, 16, height - 16)
  return laid
}

export function mindMapToMarkdown(map: MindMap): string {
  const children = new Map<string | null, MindMapNode[]>()
  for (const node of map.nodes) {
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const lines = ['# Session mind map', '']
  const walk = (parentId: string | null, depth: number) => {
    for (const node of children.get(parentId) ?? []) {
      if (node.id === 'root') {
        walk(node.id, depth)
        continue
      }
      const where = [
        node.slideNumber !== null ? `slide ${node.slideNumber}` : '',
        node.timestamp !== null ? new Date(node.timestamp).toLocaleTimeString() : '',
      ].filter(Boolean).join(', ')
      lines.push(`${'  '.repeat(depth)}- ${node.label}${where ? ` (${where})` : ''}`)
      walk(node.id, depth + 1)
    }
  }
  walk('root', 0)
  return lines.join('\n').trim() + '\n'
}

export function compactMapForPrompt(map: MindMap): string {
  return JSON.stringify(map.nodes.map(node => ({
    id: node.id,
    label: node.label,
    parentId: node.parentId,
    slideNumber: node.slideNumber,
  })))
}
