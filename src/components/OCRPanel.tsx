import { useState } from 'react'
import type { OCRResult, AudioSegment } from '../types'
import type { MindMap, MindMapNode } from '../services/mindMap'
import { MindMapPanel } from './MindMapPanel'
import { OCRResultList } from './OCRResultList'

interface OCRPanelProps {
  results: OCRResult[]
  audioSegments: AudioSegment[]
  isProcessing: boolean
  mindMap: MindMap
  mindMapStatus: 'idle' | 'updating' | 'error'
  mindMapError: string | null
}

export function OCRPanel({ results, audioSegments, isProcessing, mindMap, mindMapStatus, mindMapError }: OCRPanelProps) {
  const [tab, setTab] = useState<'notes' | 'map'>('notes')
  const [focusSlide, setFocusSlide] = useState<number | null>(null)
  const [focusTimestamp, setFocusTimestamp] = useState<number | null>(null)

  const jump = (node: MindMapNode) => {
    setTab('notes')
    setFocusSlide(node.slideNumber)
    setFocusTimestamp(node.slideNumber === null ? node.timestamp : null)
  }

  return (
    <div className="ocr-panel">
      <div className="ocr-panel-tabs">
        <button type="button" className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>Notes</button>
        <button type="button" className={tab === 'map' ? 'active' : ''} onClick={() => setTab('map')}>Mind map</button>
      </div>
      {tab === 'notes' ? (
        <OCRResultList
          results={results}
          audioSegments={audioSegments}
          isProcessing={isProcessing}
          focusSlide={focusSlide}
          focusTimestamp={focusTimestamp}
        />
      ) : (
        <MindMapPanel map={mindMap} status={mindMapStatus} error={mindMapError} onJump={jump} />
      )}
    </div>
  )
}
