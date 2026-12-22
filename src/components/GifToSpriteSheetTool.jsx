import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { decodeAnimatedGif } from '@/utils/gifDecode'

const MAX_SHEET_SIDE = 8192
const MAX_SHEET_PIXELS = 64_000_000

const CHECKER_BG_STYLE = {
  backgroundColor: '#ffffff',
  backgroundImage:
    'linear-gradient(45deg, #e5e7eb 25%, transparent 25%), ' +
    'linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), ' +
    'linear-gradient(45deg, transparent 75%, #e5e7eb 75%), ' +
    'linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function GifToSpriteSheetTool({ h1, heroSubtitle }) {
  const [sourceName, setSourceName] = useState('')
  const [frames, setFrames] = useState([])
  const [sourceSize, setSourceSize] = useState({ width: 0, height: 0 })
  const [excluded, setExcluded] = useState(() => new Set())
  const [layoutMode, setLayoutMode] = useState('grid')
  const [columns, setColumns] = useState(4)
  const [cellSize, setCellSize] = useState('original')
  const [padding, setPadding] = useState(0)
  const [stepEvery, setStepEvery] = useState(1)
  const [previewBg, setPreviewBg] = useState('dark')
  const [fps, setFps] = useState(12)
  const [playing, setPlaying] = useState(true)
  const [playIdx, setPlayIdx] = useState(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const playerCanvasRef = useRef(null)
  const sheetCanvasRef = useRef(null)
  const fileInputRef = useRef(null)

  const activeFrames = useMemo(() => {
    const picked = []
    for (let i = 0; i < frames.length; i += stepEvery) {
      if (!excluded.has(i)) picked.push({ index: i, ...frames[i] })
    }
    return picked
  }, [frames, stepEvery, excluded])

  const cellDims = useMemo(() => {
    if (!sourceSize.width || !sourceSize.height) return { w: 0, h: 0 }
    if (cellSize === 'original') return { w: sourceSize.width, h: sourceSize.height }
    const target = Number(cellSize) || 128
    return { w: target, h: target }
  }, [sourceSize, cellSize])

  const gridMetrics = useMemo(() => {
    const count = activeFrames.length
    if (!count || !cellDims.w || !cellDims.h) {
      return { cols: 0, rows: 0, sheetW: 0, sheetH: 0 }
    }
    let cols = Math.max(1, Math.min(count, Number(columns) || 4))
    if (layoutMode === 'horizontal') cols = count
    if (layoutMode === 'vertical') cols = 1
    const rows = Math.ceil(count / cols)
    const pad = Math.max(0, Number(padding) || 0)
    const sheetW = cols * cellDims.w + Math.max(0, cols - 1) * pad
    const sheetH = rows * cellDims.h + Math.max(0, rows - 1) * pad
    const tooLarge =
      sheetW > MAX_SHEET_SIDE || sheetH > MAX_SHEET_SIDE || sheetW * sheetH > MAX_SHEET_PIXELS
    return { cols, rows, sheetW, sheetH, tooLarge }
  }, [activeFrames.length, cellDims, columns, layoutMode, padding])

  const loadGifArrayBuffer = useCallback(async (buffer, name) => {
    setLoading(true)
    setError('')
    setStatus('Decoding GIF frames in your browser...')
    try {
      const decoded = await decodeAnimatedGif(buffer)
      const count = decoded.frames.length
      setFrames(decoded.frames)
      setSourceSize({ width: decoded.width, height: decoded.height })
      setSourceName(name.replace(/\.gif$/i, '') || 'sprite')
      setExcluded(new Set())
      setStepEvery(1)
      setPlayIdx(0)
      setPlaying(true)
      const autoCols = Math.min(count, Math.max(1, Math.ceil(Math.sqrt(count))))
      setColumns(autoCols)
      const avgDelay = decoded.frames.reduce((sum, f) => sum + f.delayMs, 0) / Math.max(count, 1)
      setFps(Math.max(4, Math.min(24, Math.round(1000 / Math.max(40, avgDelay)))))
      setStatus(`Decoded ${count} frames (${decoded.width}x${decoded.height} px) locally with zero upload.`)
    } catch (err) {
      setFrames([])
      setError(err?.message || 'Could not decode this GIF file. Please try another animated GIF.')
      setStatus('')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleFile = useCallback(
    async (file) => {
      if (!file) return
      if (!/\.gif$/i.test(file.name) && file.type !== 'image/gif') {
        setError('Please select an animated .gif file.')
        return
      }
      if (file.size > 25 * 1024 * 1024) {
        setError('GIF file must be under 25 MB.')
        return
      }
      const buffer = await file.arrayBuffer()
      await loadGifArrayBuffer(buffer, file.name)
    },
    [loadGifArrayBuffer]
  )

  const handleLoadDemo = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/demo-knight-walk.gif')
      if (!res.ok) throw new Error('Sample GIF could not be loaded')
      const buffer = await res.arrayBuffer()
      await loadGifArrayBuffer(buffer, 'knight-walk.gif')
    } catch (err) {
      setError(err?.message || 'Could not load sample GIF.')
      setLoading(false)
    }
  }, [loadGifArrayBuffer])

  // Render sprite sheet canvas whenever frames or layout change
  useEffect(() => {
    const canvas = sheetCanvasRef.current
    if (!canvas || !activeFrames.length || !gridMetrics.sheetW || !gridMetrics.sheetH) return
    if (gridMetrics.tooLarge) {
      canvas.width = 0
      canvas.height = 0
      return
    }
    canvas.width = gridMetrics.sheetW
    canvas.height = gridMetrics.sheetH
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    const pad = Math.max(0, Number(padding) || 0)

    activeFrames.forEach((frame, idx) => {
      const col = idx % gridMetrics.cols
      const row = Math.floor(idx / gridMetrics.cols)
      const dx = col * (cellDims.w + pad)
      const dy = row * (cellDims.h + pad)
      if (cellSize === 'original') {
        ctx.drawImage(frame.canvas, dx, dy)
      } else {
        const sc = Math.min(cellDims.w / frame.canvas.width, cellDims.h / frame.canvas.height)
        const dw = Math.max(1, Math.round(frame.canvas.width * sc))
        const dh = Math.max(1, Math.round(frame.canvas.height * sc))
        const ox = dx + Math.round((cellDims.w - dw) / 2)
        const oy = dy + Math.round((cellDims.h - dh) / 2)
        ctx.drawImage(frame.canvas, 0, 0, frame.canvas.width, frame.canvas.height, ox, oy, dw, dh)
      }
    })
  }, [activeFrames, cellDims, cellSize, gridMetrics, padding])

  // Animation preview loop
  useEffect(() => {
    if (!activeFrames.length || !playing) return undefined
    const timer = setInterval(() => {
      setPlayIdx((prev) => (prev + 1) % activeFrames.length)
    }, Math.round(1000 / Math.max(1, fps)))
    return () => clearInterval(timer)
  }, [activeFrames.length, playing, fps])

  useEffect(() => {
    const canvas = playerCanvasRef.current
    if (!canvas || !activeFrames.length || !sourceSize.width || !sourceSize.height) return
    const frame = activeFrames[playIdx % activeFrames.length]
    canvas.width = sourceSize.width
    canvas.height = sourceSize.height
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(frame.canvas, 0, 0)
  }, [activeFrames, playIdx, sourceSize])

  const handleDownloadPng = () => {
    const canvas = sheetCanvasRef.current
    if (!canvas || !activeFrames.length || gridMetrics.tooLarge) return
    canvas.toBlob((blob) => {
      if (!blob) return
      triggerBlobDownload(blob, `${sourceName || 'gif'}-sprite-sheet.png`)
    }, 'image/png')
  }

  const handleDownloadJson = () => {
    if (!activeFrames.length || !gridMetrics.sheetW || gridMetrics.tooLarge) return
    const pad = Math.max(0, Number(padding) || 0)
    const baseName = sourceName || 'gif'
    const atlas = {
      meta: {
        app: 'Pixel Art Village — GIF to Sprite Sheet',
        version: '1.0',
        image: `${baseName}-sprite-sheet.png`,
        format: 'RGBA8888',
        size: { w: gridMetrics.sheetW, h: gridMetrics.sheetH },
        scale: '1',
        cols: gridMetrics.cols,
        rows: gridMetrics.rows,
        fps,
      },
      frames: {},
    }
    activeFrames.forEach((_, idx) => {
      const col = idx % gridMetrics.cols
      const row = Math.floor(idx / gridMetrics.cols)
      const x = col * (cellDims.w + pad)
      const y = row * (cellDims.h + pad)
      const key = `${baseName}_${String(idx).padStart(2, '0')}`
      atlas.frames[key] = {
        frame: { x, y, w: cellDims.w, h: cellDims.h },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: cellDims.w, h: cellDims.h },
        sourceSize: { w: cellDims.w, h: cellDims.h },
      }
    })
    const blob = new Blob([JSON.stringify(atlas, null, 2)], { type: 'application/json' })
    triggerBlobDownload(blob, `${baseName}-sprite-atlas.json`)
  }

  const toggleFrame = (frameIndex) => {
    setExcluded((prev) => {
      const next = new Set(prev)
      if (next.has(frameIndex)) next.delete(frameIndex)
      else next.add(frameIndex)
      return next
    })
  }

  return (
    <section id="tool" className="bg-gray-50 py-8 md:py-10">
      <div className="container mx-auto max-w-5xl px-4">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 md:text-4xl">{h1}</h1>
          {heroSubtitle ? (
            <p className="mt-3 text-base leading-6 text-gray-700">{heroSubtitle}</p>
          ) : null}
        </div>

        <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm md:p-6">
          <div
            data-testid="gif-sprite-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (e.dataTransfer?.files?.[0]) handleFile(e.dataTransfer.files[0])
            }}
            className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-7 text-center transition-colors hover:border-blue-500"
          >
            <input
              ref={fileInputRef}
              data-testid="gif-sprite-input"
              type="file"
              accept="image/gif,.gif"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="sr-only"
              aria-label="Choose an animated GIF file"
            />
            <p className="text-base font-semibold text-gray-900">
              Drop an animated GIF here or browse from your device
            </p>
            <p className="mt-1 text-sm text-gray-600">
              100% private in your browser &middot; extracts every frame with crisp pixel scaling &middot; free PNG + JSON
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? 'Decoding GIF...' : 'Choose GIF File'}
              </button>
              <button
                type="button"
                data-testid="gif-sprite-demo"
                onClick={handleLoadDemo}
                disabled={loading}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50"
              >
                Try Sample Knight Walk GIF
              </button>
            </div>
          </div>

          {error ? (
            <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </p>
          ) : null}

          {status ? (
            <p data-testid="gif-sprite-status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              {status}
            </p>
          ) : null}

          {frames.length > 0 ? (
            <div className="mt-6 space-y-6">
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 md:grid-cols-5">
                <div>
                  <label htmlFor="gif-layout" className="block text-xs font-semibold text-gray-700">
                    Sheet Layout
                  </label>
                  <select
                    id="gif-layout"
                    data-testid="gif-layout-select"
                    value={layoutMode}
                    onChange={(e) => setLayoutMode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900"
                  >
                    <option value="grid">Grid (Rows x Cols)</option>
                    <option value="horizontal">Horizontal Strip</option>
                    <option value="vertical">Vertical Strip</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="gif-cols" className="block text-xs font-semibold text-gray-700">
                    Columns ({gridMetrics.cols})
                  </label>
                  <input
                    id="gif-cols"
                    type="number"
                    min="1"
                    max={Math.max(1, activeFrames.length)}
                    disabled={layoutMode !== 'grid'}
                    value={columns}
                    onChange={(e) => setColumns(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900 disabled:bg-gray-100"
                  />
                </div>

                <div>
                  <label htmlFor="gif-cell" className="block text-xs font-semibold text-gray-700">
                    Frame Size
                  </label>
                  <select
                    id="gif-cell"
                    value={cellSize}
                    onChange={(e) => setCellSize(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900"
                  >
                    <option value="original">Original ({sourceSize.width}x{sourceSize.height})</option>
                    <option value="64">64 x 64 px</option>
                    <option value="128">128 x 128 px</option>
                    <option value="256">256 x 256 px</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="gif-pad" className="block text-xs font-semibold text-gray-700">
                    Padding ({padding}px)
                  </label>
                  <input
                    id="gif-pad"
                    type="range"
                    min="0"
                    max="16"
                    value={padding}
                    onChange={(e) => setPadding(Number(e.target.value) || 0)}
                    className="mt-2.5 w-full accent-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="gif-step" className="block text-xs font-semibold text-gray-700">
                    Frame Step
                  </label>
                  <select
                    id="gif-step"
                    value={stepEvery}
                    onChange={(e) => setStepEvery(Number(e.target.value) || 1)}
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900"
                  >
                    <option value="1">Keep every frame</option>
                    <option value="2">Every 2nd frame</option>
                    <option value="3">Every 3rd frame</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-gray-200 p-4 lg:col-span-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-gray-900">Animation Preview</h2>
                    <div className="flex gap-1">
                      {['dark', 'checker', 'light'].map((bg) => (
                        <button
                          key={bg}
                          type="button"
                          onClick={() => setPreviewBg(bg)}
                          className={`rounded px-2 py-1 text-xs font-medium ${
                            previewBg === bg
                              ? 'bg-blue-600 text-white'
                              : 'border border-gray-200 bg-white text-gray-700'
                          }`}
                        >
                          {bg}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div
                    className={`mt-3 flex aspect-square items-center justify-center rounded-lg border border-gray-200 p-4 ${
                      previewBg === 'dark' ? 'bg-gray-900' : previewBg === 'light' ? 'bg-white' : ''
                    }`}
                    style={previewBg === 'checker' ? CHECKER_BG_STYLE : undefined}
                  >
                    <canvas
                      ref={playerCanvasRef}
                      className="max-h-52 max-w-full [image-rendering:pixelated]"
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPlaying((p) => !p)}
                      className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      {playing ? 'Pause' : 'Play'}
                    </button>
                    <label className="flex items-center gap-2 text-xs text-gray-600">
                      <span>{fps} FPS</span>
                      <input
                        type="range"
                        min="2"
                        max="24"
                        value={fps}
                        onChange={(e) => setFps(Number(e.target.value) || 12)}
                        className="w-24 accent-blue-600"
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-xs text-gray-600">
                    Active frames: {activeFrames.length} / {frames.length} &middot; Output: {gridMetrics.sheetW} x {gridMetrics.sheetH} px
                  </p>
                </div>

                <div className="rounded-xl border border-gray-200 p-4 lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-gray-900">
                      Sprite Sheet Output ({gridMetrics.cols}x{gridMetrics.rows})
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-testid="gif-dl-png"
                        onClick={handleDownloadPng}
                        disabled={!activeFrames.length || gridMetrics.tooLarge}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                      >
                        Download PNG Sprite Sheet
                      </button>
                      <button
                        type="button"
                        data-testid="gif-dl-json"
                        onClick={handleDownloadJson}
                        disabled={!activeFrames.length || gridMetrics.tooLarge}
                        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Download Atlas JSON
                      </button>
                    </div>
                  </div>
                  {gridMetrics.tooLarge ? (
                    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Sprite sheet size ({gridMetrics.sheetW}x{gridMetrics.sheetH} px) exceeds the safe browser canvas limit ({MAX_SHEET_SIDE} px max side). Reduce Cell Size, increase Frame Step, or switch to Grid layout.
                    </div>
                  ) : null}
                  <div
                    className={`mt-3 overflow-auto rounded-lg border border-gray-200 p-3 ${
                      previewBg === 'dark' ? 'bg-gray-900' : previewBg === 'light' ? 'bg-white' : ''
                    }`}
                    style={previewBg === 'checker' ? CHECKER_BG_STYLE : undefined}
                  >
                    <canvas
                      ref={sheetCanvasRef}
                      data-testid="gif-sheet-canvas"
                      className="mx-auto max-h-80 max-w-full [image-rendering:pixelated]"
                    />
                  </div>
                  <div className="mt-3">
                    <p className="mb-2 text-xs font-medium text-gray-600">
                      Click any frame number below to hide or include it in the sheet:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {frames.map((_, idx) => {
                        const skipped = excluded.has(idx) || idx % stepEvery !== 0
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => toggleFrame(idx)}
                            className={`rounded border px-2 py-1 text-xs font-mono ${
                              skipped
                                ? 'border-gray-200 bg-gray-100 text-gray-400 line-through'
                                : 'border-blue-200 bg-blue-50 text-blue-700'
                            }`}
                          >
                            #{idx + 1}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <aside
            data-testid="spritevillage-ai-callout"
            className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center"
          >
            <div>
              <p className="text-sm font-semibold text-gray-900">
                Only have a static character image instead of an animated GIF?
              </p>
              <p className="mt-0.5 text-sm text-gray-700">
                Turn 1 character image into looping walk, run, idle, jump, or attack sprite sheets automatically with SpriteVillage AI (1 free animation on sign-in).
              </p>
            </div>
            <a
              href="https://sprite.pixelartvillage.org/?utm_source=pixelartvillage&utm_medium=converter&utm_campaign=gif_to_sprite_sheet"
              target="_blank"
              rel="noopener"
              className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              Try AI Sprite Generator
            </a>
          </aside>
        </div>
      </div>
    </section>
  )
}
