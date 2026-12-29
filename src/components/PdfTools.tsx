import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  COMPRESSION_PRESETS,
  combinePdfs,
  compressPdf,
  compressionSavingsLabel,
  downloadBytes,
  formatBytes,
  inspectPdf,
  removePdfPassword,
  sanitizePdfFilename,
  suffixFilename,
  type CompressionLevel,
} from '../lib/pdf'
import './PdfTools.css'

type PdfTab = 'unlock' | 'compress' | 'combine'

interface PdfItem {
  id: string
  name: string
  size: number
  lastModified: number
  bytes: Uint8Array
  encrypted?: boolean
  algorithm?: string
  pageCount?: number
  password: string
  status: 'loading' | 'ready' | 'processing' | 'done' | 'error'
  progress?: string
  error?: string
  resultBytes?: Uint8Array
  resultName?: string
  resultPageCount?: number
}

const TABS: { id: PdfTab; label: string }[] = [
  { id: 'unlock', label: 'Remove Password' },
  { id: 'compress', label: 'Compress' },
  { id: 'combine', label: 'Combine' },
]

const COMPRESSION_LEVELS: CompressionLevel[] = ['high', 'normal', 'low']

let nextItemId = 1

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

function EyeToggleIcon({ off }: { off: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  )
}

export default function PdfTools() {
  const [activeTab, setActiveTab] = useState<PdfTab>('unlock')
  const [itemsByTab, setItemsByTab] = useState<Record<PdfTab, PdfItem[]>>({
    unlock: [],
    compress: [],
    combine: [],
  })
  const [sharedPassword, setSharedPassword] = useState('')
  const [showSharedPassword, setShowSharedPassword] = useState(false)
  const [showRowPassword, setShowRowPassword] = useState<Record<string, boolean>>({})
  const [compressionLevel, setCompressionLevel] = useState<CompressionLevel>('normal')
  const [combineName, setCombineName] = useState('combined.pdf')
  const [combineResult, setCombineResult] = useState<{
    bytes: Uint8Array
    name: string
    pageCount: number
  } | null>(null)
  const [combineError, setCombineError] = useState('')
  const [combineProgress, setCombineProgress] = useState('')
  const [busyTab, setBusyTab] = useState<PdfTab | null>(null)
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const items = itemsByTab[activeTab]
  const isBusy = busyTab !== null

  const updateTabItems = (tab: PdfTab, updater: (prev: PdfItem[]) => PdfItem[]) => {
    setItemsByTab((prev) => ({ ...prev, [tab]: updater(prev[tab]) }))
  }

  const updateItem = (tab: PdfTab, id: string, patch: Partial<PdfItem>) => {
    updateTabItems(tab, (list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const addFiles = async (fileList: FileList | File[]) => {
    const tab = activeTab
    const incoming = Array.from(fileList)
    const pdfs = incoming.filter(isPdfFile)
    if (pdfs.length === 0) {
      setNotice('Please select one or more PDF files (.pdf).')
      return
    }
    if (pdfs.length < incoming.length) {
      setNotice('Some non-PDF files were skipped.')
    } else {
      setNotice('')
    }

    if (tab === 'combine') {
      setCombineResult(null)
      setCombineError('')
    }

    const existingKeys = new Set(
      itemsByTab[tab].map((i) => `${i.name}:${i.size}:${i.lastModified}`),
    )
    const freshFiles = pdfs.filter((f) => {
      const key = `${f.name}:${f.size}:${f.lastModified}`
      if (existingKeys.has(key)) return false
      existingKeys.add(key)
      return true
    })

    if (freshFiles.length === 0) {
      setNotice('Those PDF files are already added.')
      return
    }

    const entries: { file: File; id: string }[] = freshFiles.map((file) => ({
      file,
      id: `pdf-${nextItemId++}`,
    }))

    const placeholders: PdfItem[] = entries.map(({ file, id }) => ({
      id,
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
      bytes: new Uint8Array(),
      password: '',
      status: 'loading',
    }))

    updateTabItems(tab, (prev) => [...prev, ...placeholders])

    await Promise.all(
      entries.map(async ({ file, id }) => {
        try {
          const buffer = await file.arrayBuffer()
          const bytes = new Uint8Array(buffer)
          const info = await inspectPdf(bytes)
          updateItem(tab, id, {
            bytes,
            encrypted: info.encrypted,
            algorithm: info.algorithm,
            pageCount: info.pageCount,
            status: 'ready',
            error: undefined,
          })
        } catch (err) {
          updateItem(tab, id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Could not read this PDF.',
          })
        }
      }),
    )
  }

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void addFiles(e.target.files)
    }
    e.target.value = ''
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    if (isBusy) return
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void addFiles(e.dataTransfer.files)
    }
  }

  const removeItem = (tab: PdfTab, id: string) => {
    updateTabItems(tab, (list) => list.filter((item) => item.id !== id))
    if (tab === 'combine') {
      setCombineResult(null)
      setCombineError('')
    }
  }

  const clearTab = (tab: PdfTab) => {
    updateTabItems(tab, () => [])
    setNotice('')
    if (tab === 'combine') {
      setCombineResult(null)
      setCombineError('')
      setCombineProgress('')
    }
  }

  const moveCombineItem = (index: number, delta: -1 | 1) => {
    const next = index + delta
    updateTabItems('combine', (list) => {
      if (next < 0 || next >= list.length) return list
      const copy = [...list]
      ;[copy[index], copy[next]] = [copy[next], copy[index]]
      return copy
    })
    setCombineResult(null)
    setCombineError('')
  }

  const runUnlock = async () => {
    const snapshot = itemsByTab.unlock
    if (snapshot.length === 0) return
    setBusyTab('unlock')
    setNotice('')
    try {
      for (const item of snapshot) {
        if (item.bytes.length === 0) continue
        updateItem('unlock', item.id, {
          status: 'processing',
          progress: 'Decrypting…',
          error: undefined,
          resultBytes: undefined,
        })
        try {
          const password = item.password || sharedPassword
          const unlocked = await removePdfPassword(item.bytes, password)
          updateItem('unlock', item.id, {
            status: 'done',
            progress: undefined,
            resultBytes: unlocked,
            resultName: suffixFilename(item.name, 'unlocked'),
          })
        } catch (err) {
          updateItem('unlock', item.id, {
            status: 'error',
            progress: undefined,
            error: err instanceof Error ? err.message : 'Failed to remove password.',
          })
        }
      }
    } finally {
      setBusyTab(null)
    }
  }

  const runCompress = async () => {
    const snapshot = itemsByTab.compress
    if (snapshot.length === 0) return
    setBusyTab('compress')
    setNotice('')
    try {
      for (const item of snapshot) {
        if (item.bytes.length === 0) continue
        updateItem('compress', item.id, {
          status: 'processing',
          progress: 'Starting…',
          error: undefined,
          resultBytes: undefined,
        })
        try {
          const { bytes, pageCount } = await compressPdf(
            item.bytes,
            compressionLevel,
            (current, total) => {
              updateItem('compress', item.id, { progress: `Page ${current} / ${total}` })
            },
          )
          updateItem('compress', item.id, {
            status: 'done',
            progress: undefined,
            resultBytes: bytes,
            resultName: suffixFilename(item.name, `compressed-${compressionLevel}`),
            resultPageCount: pageCount,
          })
        } catch (err) {
          updateItem('compress', item.id, {
            status: 'error',
            progress: undefined,
            error: err instanceof Error ? err.message : 'Failed to compress PDF.',
          })
        }
      }
    } finally {
      setBusyTab(null)
    }
  }

  const runCombine = async () => {
    const valid = itemsByTab.combine.filter((i) => i.bytes.length > 0)
    if (valid.length < 2) {
      setCombineError('Add at least two valid PDF files to combine.')
      return
    }
    setBusyTab('combine')
    setCombineError('')
    setCombineResult(null)
    setNotice('')
    try {
      const { bytes, pageCount } = await combinePdfs(
        valid.map((i) => ({ name: i.name, bytes: i.bytes })),
        (current, total) => setCombineProgress(`Merging ${current} / ${total}…`),
      )
      setCombineResult({
        bytes,
        name: sanitizePdfFilename(combineName),
        pageCount,
      })
    } catch (err) {
      setCombineError(err instanceof Error ? err.message : 'Failed to combine PDFs.')
    } finally {
      setCombineProgress('')
      setBusyTab(null)
    }
  }

  const doneItems = items.filter((i) => i.status === 'done' && i.resultBytes && i.resultName)

  const downloadAll = (list: PdfItem[]) => {
    list.forEach((item, idx) => {
      if (!item.resultBytes || !item.resultName) return
      const bytes = item.resultBytes
      const name = item.resultName
      setTimeout(() => downloadBytes(bytes, name), idx * 150)
    })
  }

  const totalCombinePages = itemsByTab.combine.reduce(
    (sum, item) => sum + (item.pageCount ?? 0),
    0,
  )
  const validCombineCount = itemsByTab.combine.filter((i) => i.bytes.length > 0 && !i.encrypted).length
  const hasLoading = items.some((i) => i.status === 'loading')

  return (
    <section className="pdf-tools" aria-label="PDF Tools">
      <div className="pdf-tabs" role="tablist" aria-label="PDF operations">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`pdf-tab${activeTab === tab.id ? ' active' : ''}`}
            disabled={isBusy && activeTab !== tab.id}
            onClick={() => {
              setActiveTab(tab.id)
              setNotice('')
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="card">
        {activeTab === 'unlock' && (
          <div className="pdf-panel-intro">
            <h2>Remove PDF Password</h2>
            <p className="pdf-hint">
              Decrypt one or more password-protected PDFs locally. Preserves text, vectors, and
              formatting.
            </p>
            <label className="text-field pdf-shared-pw">
              <span>Shared password (applies to all PDFs unless overridden below)</span>
              <div className="pw-input-wrap">
                <input
                  type={showSharedPassword ? 'text' : 'password'}
                  value={sharedPassword}
                  placeholder="Enter PDF password"
                  autoComplete="off"
                  onChange={(e) => setSharedPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="pw-toggle"
                  onClick={() => setShowSharedPassword((v) => !v)}
                  aria-label={showSharedPassword ? 'Hide password' : 'Show password'}
                >
                  <EyeToggleIcon off={showSharedPassword} />
                </button>
              </div>
            </label>
          </div>
        )}

        {activeTab === 'compress' && (
          <div className="pdf-panel-intro">
            <h2>Compress PDF</h2>
            <p className="pdf-hint">
              Reduce file size for one or more PDFs by re-rendering pages at your chosen quality
              level.
            </p>
            <div className="compression-levels" role="radiogroup" aria-label="Compression level">
              {COMPRESSION_LEVELS.map((level) => {
                const preset = COMPRESSION_PRESETS[level]
                const selected = compressionLevel === level
                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`level-btn${selected ? ' selected' : ''}`}
                    disabled={isBusy}
                    onClick={() => {
                      setCompressionLevel(level)
                      updateTabItems('compress', (list) =>
                        list.map((item) =>
                          item.status === 'done'
                            ? {
                                ...item,
                                status: 'ready',
                                resultBytes: undefined,
                                resultName: undefined,
                                resultPageCount: undefined,
                              }
                            : item,
                        ),
                      )
                    }}
                  >
                    <strong>{preset.label}</strong>
                    <span>{preset.description}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {activeTab === 'combine' && (
          <div className="pdf-panel-intro">
            <h2>Combine PDFs</h2>
            <p className="pdf-hint">
              Add multiple PDFs, arrange them in the order you want, and merge them into a single
              file.
            </p>
            <label className="text-field pdf-shared-pw">
              <span>Output filename</span>
              <input
                type="text"
                value={combineName}
                placeholder="combined.pdf"
                spellCheck={false}
                onChange={(e) => setCombineName(e.target.value)}
              />
            </label>
          </div>
        )}

        <div
          className={`dropzone${dragging ? ' dragging' : ''}${isBusy ? ' disabled' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="Add PDF files"
          onClick={() => !isBusy && fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isBusy) {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            if (!isBusy) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={handleFileChange}
          />
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="12" y1="18" x2="12" y2="12" />
            <line x1="9" y1="15" x2="15" y2="15" />
          </svg>
          <strong>Click to add PDFs or drag &amp; drop here</strong>
          <span>Multiple PDF files supported · processed locally in your browser</span>
        </div>

        {notice && (
          <p className="pdf-notice" role="status">
            {notice}
          </p>
        )}

        {items.length > 0 && (
          <div className="pdf-list-wrap">
            <div className="pdf-list-header">
              <span>
                {items.length} {items.length === 1 ? 'file' : 'files'}
                {activeTab === 'combine' && totalCombinePages > 0
                  ? ` · ${totalCombinePages} total ${totalCombinePages === 1 ? 'page' : 'pages'}`
                  : ''}
              </span>
              <button
                type="button"
                className="link-btn"
                disabled={isBusy}
                onClick={() => clearTab(activeTab)}
              >
                Clear all
              </button>
            </div>

            <ul className="pdf-list">
              {items.map((item, index) => (
                <li key={item.id} className="pdf-item">
                  <div className="pdf-item-main">
                    <div className="pdf-item-info">
                      <span className="pdf-item-name" title={item.name}>
                        {item.name}
                      </span>
                      <span className="pdf-item-meta">
                        {formatBytes(item.size)}
                        {item.pageCount !== undefined
                          ? ` · ${item.pageCount} ${item.pageCount === 1 ? 'page' : 'pages'}`
                          : ''}
                        {item.encrypted
                          ? ` · Locked${item.algorithm ? ` (${item.algorithm})` : ''}`
                          : item.status === 'ready' && activeTab === 'unlock'
                            ? ' · Not encrypted'
                            : ''}
                      </span>
                    </div>

                    <div className="pdf-item-actions">
                      {activeTab === 'combine' && (
                        <>
                          <button
                            type="button"
                            className="pdf-mini-btn"
                            aria-label={`Move ${item.name} up`}
                            title="Move up"
                            disabled={isBusy || index === 0}
                            onClick={() => moveCombineItem(index, -1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="pdf-mini-btn"
                            aria-label={`Move ${item.name} down`}
                            title="Move down"
                            disabled={isBusy || index === items.length - 1}
                            onClick={() => moveCombineItem(index, 1)}
                          >
                            ↓
                          </button>
                        </>
                      )}

                      {item.status === 'done' && item.resultBytes && item.resultName && (
                        <button
                          type="button"
                          className="small pdf-download-btn"
                          onClick={() => downloadBytes(item.resultBytes!, item.resultName!)}
                        >
                          Download
                        </button>
                      )}

                      <button
                        type="button"
                        className="pdf-mini-btn pdf-remove-btn"
                        aria-label={`Remove ${item.name}`}
                        title="Remove"
                        disabled={isBusy}
                        onClick={() => removeItem(activeTab, item.id)}
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  {activeTab === 'unlock' && item.encrypted && (
                    <div className="pw-input-wrap pdf-row-pw">
                      <input
                        type={showRowPassword[item.id] ? 'text' : 'password'}
                        value={item.password}
                        placeholder="Override password (optional)"
                        autoComplete="off"
                        disabled={isBusy}
                        onChange={(e) =>
                          updateItem('unlock', item.id, { password: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        className="pw-toggle"
                        onClick={() =>
                          setShowRowPassword((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }))
                        }
                        aria-label={showRowPassword[item.id] ? 'Hide password' : 'Show password'}
                      >
                        <EyeToggleIcon off={Boolean(showRowPassword[item.id])} />
                      </button>
                    </div>
                  )}

                  {item.status === 'loading' && (
                    <span className="pdf-status">Reading file…</span>
                  )}
                  {item.status === 'processing' && item.progress && (
                    <span className="pdf-status">{item.progress}</span>
                  )}
                  {item.status === 'error' && item.error && (
                    <span className="pdf-status pdf-error">{item.error}</span>
                  )}
                  {item.status === 'done' && item.resultBytes && activeTab === 'unlock' && (
                    <span className="pdf-status pdf-success">
                      Unlocked · {formatBytes(item.resultBytes.length)}
                    </span>
                  )}
                  {item.status === 'done' && item.resultBytes && activeTab === 'compress' && (
                    <span
                      className={`pdf-status ${
                        item.resultBytes.length < item.size ? 'pdf-success' : 'pdf-warn'
                      }`}
                    >
                      {formatBytes(item.size)} → {formatBytes(item.resultBytes.length)} (
                      {compressionSavingsLabel(item.size, item.resultBytes.length)})
                      {item.resultBytes.length >= item.size
                        ? ' · Output was larger than original'
                        : ''}
                    </span>
                  )}
                  {activeTab === 'combine' && item.encrypted && (
                    <span className="pdf-status pdf-error">
                      Password-protected — unlock this file first in Remove Password.
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === 'unlock' && (
          <div className="pdf-footer-actions">
            <button
              type="button"
              className="primary"
              disabled={isBusy || hasLoading || items.length === 0}
              onClick={() => void runUnlock()}
            >
              {busyTab === 'unlock'
                ? 'Removing passwords…'
                : items.length > 1
                  ? `Remove passwords (${items.length} PDFs)`
                  : 'Remove password'}
            </button>
            {doneItems.length > 1 && (
              <button
                type="button"
                className="pdf-secondary-btn"
                onClick={() => downloadAll(doneItems)}
              >
                Download all ({doneItems.length})
              </button>
            )}
          </div>
        )}

        {activeTab === 'compress' && (
          <div className="pdf-footer-actions">
            <button
              type="button"
              className="primary"
              disabled={isBusy || hasLoading || items.length === 0}
              onClick={() => void runCompress()}
            >
              {busyTab === 'compress'
                ? 'Compressing…'
                : items.length > 1
                  ? `Compress ${items.length} PDFs (${COMPRESSION_PRESETS[compressionLevel].label})`
                  : `Compress PDF (${COMPRESSION_PRESETS[compressionLevel].label})`}
            </button>
            {doneItems.length > 1 && (
              <button
                type="button"
                className="pdf-secondary-btn"
                onClick={() => downloadAll(doneItems)}
              >
                Download all ({doneItems.length})
              </button>
            )}
          </div>
        )}

        {activeTab === 'combine' && (
          <div className="pdf-footer-actions">
            {combineError && <p className="pdf-error-box">{combineError}</p>}
            <button
              type="button"
              className="primary"
              disabled={isBusy || hasLoading || validCombineCount < 2}
              onClick={() => void runCombine()}
            >
              {busyTab === 'combine'
                ? combineProgress || 'Combining…'
                : validCombineCount >= 2
                  ? `Combine ${validCombineCount} PDFs`
                  : 'Combine PDFs (add at least 2)'}
            </button>
            {combineResult && (
              <div className="pdf-combine-result">
                <div>
                  <strong>{combineResult.name}</strong>
                  <span>
                    {combineResult.pageCount} {combineResult.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                    {formatBytes(combineResult.bytes.length)}
                  </span>
                </div>
                <button
                  type="button"
                  className="small pdf-download-btn"
                  onClick={() => downloadBytes(combineResult.bytes, combineResult.name)}
                >
                  Download
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
