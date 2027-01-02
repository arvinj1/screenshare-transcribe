import { useMemo, useRef } from 'react'
import { layoutMindMap, mindMapHeight, mindMapToMarkdown, type MindMap, type MindMapNode } from '../services/mindMap'

interface MindMapPanelProps {
  map: MindMap
  status: 'idle' | 'updating' | 'error'
  error: string | null
  onJump: (node: MindMapNode) => void
}

function download(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function MindMapPanel({ map, status, error, onJump }: MindMapPanelProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const width = 720
  const height = mindMapHeight(map.nodes)
  const laid = useMemo(() => layoutMindMap(map.nodes, width, height), [map.nodes, height])
  const byId = useMemo(() => new Map(laid.map(node => [node.id, node])), [laid])

  const exportSvg = () => {
    const svg = svgRef.current
    if (!svg) return
    download('deckjot-mind-map.svg', new Blob([svg.outerHTML], { type: 'image/svg+xml' }))
  }

  const exportPng = () => {
    const svg = svgRef.current
    if (!svg) return
    const image = new Image()
    const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width * 2
      canvas.height = height * 2
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#1a1a1a'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(png => {
        if (png) download('deckjot-mind-map.png', png)
        URL.revokeObjectURL(url)
      })
    }
    image.src = url
  }

  const exportMarkdown = () => {
    download('deckjot-mind-map.md', new Blob([mindMapToMarkdown(map)], { type: 'text/markdown' }))
  }

  return (
    <div className="mind-map-panel">
      <div className="mind-map-toolbar">
        <span className="mind-map-source">
          {map.source === 'claude' ? 'Claude topics' : 'On-device topics, rougher'}
          {status === 'updating' ? ' · updating' : ''}
        </span>
        <div className="mind-map-exports">
          <button type="button" onClick={exportSvg}>SVG</button>
          <button type="button" onClick={exportPng}>PNG</button>
          <button type="button" onClick={exportMarkdown}>Markdown</button>
        </div>
      </div>
      {error && <p className="mind-map-error">{error}</p>}
      <svg ref={svgRef} className="mind-map-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Live mind map">
        {laid.map(node => {
          const parent = node.parentId ? byId.get(node.parentId) : null
          if (!parent) return null
          return (
            <line
              key={`edge-${node.id}`}
              className="mind-map-edge"
              x1={parent.x}
              y1={parent.y}
              x2={node.x}
              y2={node.y}
            />
          )
        })}
        {laid.map(node => (
          <g
            key={node.id}
            className="mind-map-node"
            transform={`translate(${node.x} ${node.y})`}
            onClick={() => onJump(node)}
          >
            <circle r={node.id === 'root' ? 10 : 7} />
            <text x={12} y={4}>{node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}</text>
          </g>
        ))}
      </svg>
      {map.nodes.length <= 1 && (
        <p className="mind-map-empty">Topics appear here as slides and speech arrive.</p>
      )}
    </div>
  )
}
