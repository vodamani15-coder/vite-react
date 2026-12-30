import {
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import { AnimatePresence, motion } from 'motion/react'
import NumberFlow from '@number-flow/react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  COMPRESSION_PRESETS,
  combinePdfs,
  compressPdf,
  compressionSavingsLabel,
  downloadBytes,
  formatBytes,
  inspectPdf,
  removePdfPassword,
  revokeAllDownloadUrls,
  sanitizePdfFilename,
  suffixFilename,
  zeroBytes,
  type CompressionLevel,
} from '../lib/pdf'
import {
  EASE_OUT_EXPO,
  NUMBER_FLOW_TIMING,
  SPRING_PILL,
  SPRING_SNAPPY,
} from '../lib/motion'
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

function GripIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="5.5" cy="3.5" r="1.3" />
      <circle cx="10.5" cy="3.5" r="1.3" />
      <circle cx="5.5" cy="8" r="1.3" />
      <circle cx="10.5" cy="8" r="1.3" />
      <circle cx="5.5" cy="12.5" r="1.3" />
      <circle cx="10.5" cy="12.5" r="1.3" />
    </svg>
  )
}

interface PdfItemRowProps {
  item: PdfItem
  index: number
  total: number
  activeTab: PdfTab
  isBusy: boolean
  showRowPw: boolean
  onToggleRowPw: () => void
  onChangePassword: (value: string) => void
  onMove: (delta: -1 | 1) => void
  onRemove: () => void
}

function PdfItemRowContent({
  item,
  index,
  total,
  activeTab,
  isBusy,
  showRowPw,
  onToggleRowPw,
  onChangePassword,
  onMove,
  onRemove,
  dragHandleProps,
}: PdfItemRowProps & {
  dragHandleProps?: ButtonHTMLAttributes<HTMLButtonElement>
}) {
  return (
    <>
      {item.status === 'processing' && <span className="pdf-progress-sheen" aria-hidden="true" />}
      <div className="pdf-item-main">
        {activeTab === 'combine' && dragHandleProps && (
          <button
            type="button"
            className="drag-handle"
            aria-label={`Drag to reorder ${item.name}`}
            title="Drag to reorder"
            disabled={isBusy}
            {...dragHandleProps}
          >
            <GripIcon />
          </button>
        )}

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
                onClick={() => onMove(-1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="pdf-mini-btn"
                aria-label={`Move ${item.name} down`}
                title="Move down"
                disabled={isBusy || index === total - 1}
                onClick={() => onMove(1)}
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
            onClick={onRemove}
          >
            ×
          </button>
        </div>
      </div>

      {activeTab === 'unlock' && item.encrypted && (
        <div className="pw-input-wrap pdf-row-pw">
          <input
            type={showRowPw ? 'text' : 'password'}
            value={item.password}
            placeholder="Override password (optional)"
            autoComplete="off"
            disabled={isBusy}
            onChange={(e) => onChangePassword(e.target.value)}
          />
          <button
            type="button"
            className="pw-toggle"
            onClick={onToggleRowPw}
            aria-label={showRowPw ? 'Hide password' : 'Show password'}
          >
            <EyeToggleIcon off={showRowPw} />
          </button>
        </div>
      )}

      {item.status === 'loading' && <span className="pdf-status">Reading file…</span>}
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
          {item.resultBytes.length >= item.size ? ' · Output was larger than original' : ''}
        </span>
      )}
      {activeTab === 'combine' && item.encrypted && (
        <span className="pdf-status pdf-error">
          Password-protected — unlock this file first in Remove Password.
        </span>
      )}
    </>
  )
}

function SortablePdfItem(props: PdfItemRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.item.id,
    disabled: props.isBusy,
  })

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition: transition ?? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
    zIndex: isDragging ? 20 : undefined,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`pdf-item${isDragging ? ' dragging' : ''}${
        props.item.status === 'processing' ? ' processing' : ''
      }`}
    >
      <PdfItemRowContent
        {...props}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </li>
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
  const [purgedMessage, setPurgedMessage] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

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
    setPurgedMessage('')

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
    updateTabItems(tab, (list) => {
      const target = list.find((item) => item.id === id)
      if (target) {
        zeroBytes(target.bytes)
        zeroBytes(target.resultBytes)
      }
      return list.filter((item) => item.id !== id)
    })
    if (tab === 'combine') {
      zeroBytes(combineResult?.bytes)
      setCombineResult(null)
      setCombineError('')
    }
  }

  const clearTab = (tab: PdfTab) => {
    updateTabItems(tab, (list) => {
      for (const item of list) {
        zeroBytes(item.bytes)
        zeroBytes(item.resultBytes)
      }
      return []
    })
    setNotice('')
    if (tab === 'combine') {
      zeroBytes(combineResult?.bytes)
      setCombineResult(null)
      setCombineError('')
      setCombineProgress('')
    }
  }

  const purgeAllData = () => {
    if (isBusy) return
    let sourceCount = 0
    let generatedCount = 0
    for (const tab of ['unlock', 'compress', 'combine'] as PdfTab[]) {
      for (const item of itemsByTab[tab]) {
        if (item.bytes.length > 0) sourceCount++
        if (item.resultBytes && item.resultBytes.length > 0) generatedCount++
        zeroBytes(item.bytes)
        zeroBytes(item.resultBytes)
      }
    }
    if (combineResult) {
      generatedCount++
      zeroBytes(combineResult.bytes)
    }
    revokeAllDownloadUrls()
    setItemsByTab({ unlock: [], compress: [], combine: [] })
    setSharedPassword('')
    setShowSharedPassword(false)
    setShowRowPassword({})
    setCombineName('combined.pdf')
    setCombineResult(null)
    setCombineError('')
    setCombineProgress('')
    setNotice('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    const deletedTotal = sourceCount + generatedCount
    setPurgedMessage(
      deletedTotal > 0
        ? `Purged ${sourceCount} source and ${generatedCount} generated ${
            generatedCount === 1 ? 'file' : 'files'
          } plus entered passwords from memory. Nothing is stored on any server.`
        : 'All local PDF data and passwords cleared. Nothing is stored on any server.',
    )
  }

  const moveCombineItem = (index: number, delta: -1 | 1) => {
    const next = index + delta
    updateTabItems('combine', (list) => {
      if (next < 0 || next >= list.length) return list
      return arrayMove(list, index, next)
    })
    setCombineResult(null)
    setCombineError('')
  }

  const handleCombineDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    updateTabItems('combine', (list) => {
      const oldIndex = list.findIndex((item) => item.id === active.id)
      const newIndex = list.findIndex((item) => item.id === over.id)
      if (oldIndex === -1 || newIndex === -1) return list
      return arrayMove(list, oldIndex, newIndex)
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
  const validCombineCount = itemsByTab.combine.filter(
    (i) => i.bytes.length > 0 && !i.encrypted,
  ).length
  const hasLoading = items.some((i) => i.status === 'loading')
  const totalQueuedFiles =
    itemsByTab.unlock.length + itemsByTab.compress.length + itemsByTab.combine.length
  const totalGeneratedFiles =
    itemsByTab.unlock.filter((i) => Boolean(i.resultBytes)).length +
    itemsByTab.compress.filter((i) => Boolean(i.resultBytes)).length +
    (combineResult ? 1 : 0)
  const hasAnyData =
    totalQueuedFiles > 0 || totalGeneratedFiles > 0 || sharedPassword.length > 0

  return (
    <section className="pdf-tools" aria-label="PDF Tools">
      <div className="pdf-privacy-bar">
        <span className="pdf-privacy-text">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          </svg>
          {hasAnyData ? (
            <span>
              In browser memory only · {totalQueuedFiles} source
              {totalGeneratedFiles > 0 ? `, ${totalGeneratedFiles} generated` : ''} · no server
              storage
            </span>
          ) : (
            <span>Processed locally in browser · no files stored on any server</span>
          )}
        </span>
        <motion.button
          type="button"
          className="pdf-purge-btn"
          whileTap={{ scale: 0.95 }}
          transition={SPRING_SNAPPY}
          disabled={isBusy || !hasAnyData}
          onClick={purgeAllData}
          title="Securely zero and delete all source PDFs, generated files, and passwords from memory"
        >
          Purge all
        </motion.button>
      </div>

      <AnimatePresence initial={false}>
        {purgedMessage && (
          <motion.p
            className="pdf-purged-banner"
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            {purgedMessage}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="pdf-tabs" role="tablist" aria-label="PDF operations">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`pdf-tab${isActive ? ' active' : ''}`}
              disabled={isBusy && !isActive}
              onClick={() => {
                setActiveTab(tab.id)
                setNotice('')
              }}
            >
              {isActive && (
                <motion.span
                  layoutId="pdf-active-tab"
                  className="pdf-tab-pill"
                  transition={SPRING_PILL}
                  aria-hidden="true"
                />
              )}
              <span className="pdf-tab-label">{tab.label}</span>
            </button>
          )
        })}
      </div>

      <div className="card">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          >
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
                        {selected && (
                          <motion.span
                            layoutId="pdf-level-pill"
                            className="level-pill"
                            transition={SPRING_PILL}
                            aria-hidden="true"
                          />
                        )}
                        <span className="level-content">
                          <strong>{preset.label}</strong>
                          <span>{preset.description}</span>
                        </span>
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
                  Add multiple PDFs, drag to arrange them in the order you want, and merge them into
                  a single file.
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
          </motion.div>
        </AnimatePresence>

        <motion.div
          className={`dropzone${dragging ? ' dragging' : ''}${isBusy ? ' disabled' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="Add PDF files"
          whileHover={isBusy ? undefined : { scale: 1.006 }}
          whileTap={isBusy ? undefined : { scale: 0.992 }}
          transition={SPRING_SNAPPY}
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
        </motion.div>

        {notice && (
          <p className="pdf-notice" role="status">
            {notice}
          </p>
        )}

        <AnimatePresence initial={false}>
          {items.length > 0 && (
            <motion.div
              className="pdf-list-wrap"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            >
              <div className="pdf-list-header">
                <span>
                  <NumberFlow value={items.length} {...NUMBER_FLOW_TIMING} />{' '}
                  {items.length === 1 ? 'file' : 'files'}
                  {activeTab === 'combine' && totalCombinePages > 0 && (
                    <>
                      {' · '}
                      <NumberFlow value={totalCombinePages} {...NUMBER_FLOW_TIMING} /> total{' '}
                      {totalCombinePages === 1 ? 'page' : 'pages'}
                    </>
                  )}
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

              {activeTab === 'combine' ? (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleCombineDragEnd}
                >
                  <SortableContext
                    items={items.map((item) => item.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <ul className="pdf-list">
                      {items.map((item, index) => (
                        <SortablePdfItem
                          key={item.id}
                          item={item}
                          index={index}
                          total={items.length}
                          activeTab={activeTab}
                          isBusy={isBusy}
                          showRowPw={Boolean(showRowPassword[item.id])}
                          onToggleRowPw={() =>
                            setShowRowPassword((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          onChangePassword={(value) =>
                            updateItem('unlock', item.id, { password: value })
                          }
                          onMove={(delta) => moveCombineItem(index, delta)}
                          onRemove={() => removeItem(activeTab, item.id)}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </DndContext>
              ) : (
                <ul className="pdf-list">
                  <AnimatePresence initial={false}>
                    {items.map((item, index) => (
                      <motion.li
                        key={item.id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: -12 }}
                        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                        className={`pdf-item${item.status === 'processing' ? ' processing' : ''}`}
                      >
                        <PdfItemRowContent
                          item={item}
                          index={index}
                          total={items.length}
                          activeTab={activeTab}
                          isBusy={isBusy}
                          showRowPw={Boolean(showRowPassword[item.id])}
                          onToggleRowPw={() =>
                            setShowRowPassword((prev) => ({
                              ...prev,
                              [item.id]: !prev[item.id],
                            }))
                          }
                          onChangePassword={(value) =>
                            updateItem('unlock', item.id, { password: value })
                          }
                          onMove={(delta) => moveCombineItem(index, delta)}
                          onRemove={() => removeItem(activeTab, item.id)}
                        />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {activeTab === 'unlock' && (
          <div className="pdf-footer-actions">
            <motion.button
              type="button"
              className="primary"
              whileTap={{ scale: 0.985 }}
              transition={SPRING_SNAPPY}
              disabled={isBusy || hasLoading || items.length === 0}
              onClick={() => void runUnlock()}
            >
              {busyTab === 'unlock'
                ? 'Removing passwords…'
                : items.length > 1
                  ? `Remove passwords (${items.length} PDFs)`
                  : 'Remove password'}
            </motion.button>
            {doneItems.length > 1 && (
              <motion.button
                type="button"
                className="pdf-secondary-btn"
                whileTap={{ scale: 0.985 }}
                transition={SPRING_SNAPPY}
                onClick={() => downloadAll(doneItems)}
              >
                Download all ({doneItems.length})
              </motion.button>
            )}
          </div>
        )}

        {activeTab === 'compress' && (
          <div className="pdf-footer-actions">
            <motion.button
              type="button"
              className="primary"
              whileTap={{ scale: 0.985 }}
              transition={SPRING_SNAPPY}
              disabled={isBusy || hasLoading || items.length === 0}
              onClick={() => void runCompress()}
            >
              {busyTab === 'compress'
                ? 'Compressing…'
                : items.length > 1
                  ? `Compress ${items.length} PDFs (${COMPRESSION_PRESETS[compressionLevel].label})`
                  : `Compress PDF (${COMPRESSION_PRESETS[compressionLevel].label})`}
            </motion.button>
            {doneItems.length > 1 && (
              <motion.button
                type="button"
                className="pdf-secondary-btn"
                whileTap={{ scale: 0.985 }}
                transition={SPRING_SNAPPY}
                onClick={() => downloadAll(doneItems)}
              >
                Download all ({doneItems.length})
              </motion.button>
            )}
          </div>
        )}

        {activeTab === 'combine' && (
          <div className="pdf-footer-actions">
            {combineError && <p className="pdf-error-box">{combineError}</p>}
            <motion.button
              type="button"
              className="primary"
              whileTap={{ scale: 0.985 }}
              transition={SPRING_SNAPPY}
              disabled={isBusy || hasLoading || validCombineCount < 2}
              onClick={() => void runCombine()}
            >
              {busyTab === 'combine'
                ? combineProgress || 'Combining…'
                : validCombineCount >= 2
                  ? `Combine ${validCombineCount} PDFs`
                  : 'Combine PDFs (add at least 2)'}
            </motion.button>
            <AnimatePresence initial={false}>
              {combineResult && (
                <motion.div
                  className="pdf-combine-result"
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                >
                  <div>
                    <strong>{combineResult.name}</strong>
                    <span>
                      <NumberFlow value={combineResult.pageCount} {...NUMBER_FLOW_TIMING} />{' '}
                      {combineResult.pageCount === 1 ? 'page' : 'pages'} ·{' '}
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
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </section>
  )
}
