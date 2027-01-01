import { describe, expect, it } from 'vitest'
import { applyMindMapPatch, emptyMindMap, growMindMapLocally, mindMapToMarkdown } from './mindMap'

describe('mind map merge', () => {
  it('adds a topic and collapses a duplicate label under the same parent', () => {
    const start = emptyMindMap()
    const once = applyMindMapPatch(start, {
      add: [{ id: 'pricing', label: 'Pricing', parentId: 'root', slideNumber: 2, timestamp: 1000, excerpt: 'Price is $12' }],
    })
    const twice = applyMindMapPatch(once, {
      add: [{ label: 'pricing', parentId: 'root', slideNumber: 2, excerpt: 'later mention' }],
    })

    const pricing = twice.nodes.filter(node => node.label.toLowerCase() === 'pricing')
    expect(pricing).toHaveLength(1)
    expect(pricing[0].slideNumber).toBe(2)
    expect(pricing[0].excerpt).toBe('Price is $12')
  })

  it('merges one node into another and reparents its children', () => {
    const start = applyMindMapPatch(emptyMindMap(), {
      add: [
        { id: 'cost', label: 'Cost', parentId: 'root' },
        { id: 'pricing', label: 'Pricing', parentId: 'root' },
        { id: 'discount', label: 'Discount', parentId: 'cost' },
      ],
    })
    const merged = applyMindMapPatch(start, { merge: [{ fromId: 'cost', intoId: 'pricing' }] })

    expect(merged.nodes.some(node => node.id === 'cost')).toBe(false)
    expect(merged.nodes.find(node => node.id === 'discount')?.parentId).toBe('pricing')
  })

  it('renames a node without touching the root', () => {
    const start = applyMindMapPatch(emptyMindMap(), {
      add: [{ id: 'plan', label: 'Plan', parentId: 'root' }],
    })
    const renamed = applyMindMapPatch(start, {
      rename: [{ id: 'plan', label: 'Roadmap' }, { id: 'root', label: 'Nope' }],
    })
    expect(renamed.nodes.find(node => node.id === 'plan')?.label).toBe('Roadmap')
    expect(renamed.nodes.find(node => node.id === 'root')?.label).toBe('Session')
  })

  it('builds a rough local map from slide text and speech, linked to slide and time', () => {
    const map = growMindMapLocally(emptyMindMap(), {
      slides: [{ slideNumber: 1, text: 'Quarterly pricing\nEnterprise plan and discount', timestamp: 1000 }],
      speech: [{ id: 's1', text: 'The enterprise discount starts in March', timestamp: 2500, slideNumber: 1 }],
    })

    expect(map.source).toBe('local')
    expect(map.nodes.some(node => node.slideNumber === 1 && node.timestamp === 1000)).toBe(true)
    expect(map.nodes.some(node => node.parentId !== 'root' && node.timestamp === 2500)).toBe(true)
    expect(mindMapToMarkdown(map)).toMatch(/slide 1/)
  })
})
