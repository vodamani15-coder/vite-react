import { PDFDocument } from 'pdf-lib'
import { decryptPDF, isEncrypted } from '@localonlytools/pdf-decrypt'

export type CompressionLevel = 'high' | 'normal' | 'low'

export interface CompressionPreset {
  level: CompressionLevel
  label: string
  description: string
  scale: number
  quality: number
}

export const COMPRESSION_PRESETS: Record<CompressionLevel, CompressionPreset> = {
  high: {
    level: 'high',
    label: 'High',
    description: 'Smallest file size (~72 DPI)',
    scale: 1.0,
    quality: 0.45,
  },
  normal: {
    level: 'normal',
    label: 'Normal',
    description: 'Balanced quality & size (~100 DPI)',
    scale: 1.35,
    quality: 0.68,
  },
  low: {
    level: 'low',
    label: 'Low',
    description: 'Best visual quality (~130 DPI)',
    scale: 1.8,
    quality: 0.85,
  },
}

export interface PdfInfo {
  encrypted: boolean
  algorithm?: string
  pageCount?: number
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[i]}`
}

export function stripPdfExt(filename: string): string {
  return filename.replace(/\.pdf$/i, '') || 'document'
}

export function suffixFilename(filename: string, suffix: string): string {
  return `${stripPdfExt(filename)}-${suffix}.pdf`
}

export function sanitizePdfFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\.pdf$/i, '')
    .trim()
  return `${cleaned || 'combined'}.pdf`
}

export function compressionSavingsLabel(originalBytes: number, resultBytes: number): string {
  if (originalBytes <= 0) return ''
  const pct = Math.round(((originalBytes - resultBytes) / originalBytes) * 100)
  if (pct > 0) return `−${pct}%`
  if (pct === 0) return '0%'
  return `+${Math.abs(pct)}%`
}

export async function inspectPdf(bytes: Uint8Array): Promise<PdfInfo> {
  const encryption = await isEncrypted(bytes.slice())
  if (encryption.encrypted) {
    return {
      encrypted: true,
      algorithm: encryption.algorithm,
    }
  }
  const doc = await PDFDocument.load(bytes.slice(), { ignoreEncryption: false })
  return {
    encrypted: false,
    pageCount: doc.getPageCount(),
  }
}

export async function removePdfPassword(
  bytes: Uint8Array,
  password: string,
): Promise<Uint8Array> {
  const encryption = await isEncrypted(bytes.slice())
  if (!encryption.encrypted) {
    throw new Error('This PDF is not password-protected.')
  }
  if (!password) {
    throw new Error('Enter the password for this PDF.')
  }
  try {
    return await decryptPDF(bytes.slice(), password)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/password/i.test(msg)) {
      throw new Error('Incorrect password. Please try again.')
    }
    throw new Error(msg || 'Could not decrypt this PDF.')
  }
}

export async function combinePdfs(
  files: { name: string; bytes: Uint8Array }[],
  onProgress?: (current: number, total: number) => void,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (files.length < 2) {
    throw new Error('Add at least two PDF files to combine.')
  }
  const merged = await PDFDocument.create()
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    onProgress?.(i + 1, files.length)
    const encryption = await isEncrypted(file.bytes.slice())
    if (encryption.encrypted) {
      throw new Error(`"${file.name}" is password-protected. Unlock it first in Remove Password.`)
    }
    const doc = await PDFDocument.load(file.bytes.slice())
    const pages = await merged.copyPages(doc, doc.getPageIndices())
    for (const page of pages) {
      merged.addPage(page)
    }
  }
  const bytes = await merged.save({ useObjectStreams: true })
  return { bytes, pageCount: merged.getPageCount() }
}

let pdfjsConfigured = false

async function loadPdfJs() {
  const [pdfjs, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  if (!pdfjsConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default
    pdfjsConfigured = true
  }
  return pdfjs
}

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode rendered PDF page.'))
          return
        }
        try {
          resolve(new Uint8Array(await blob.arrayBuffer()))
        } catch (err) {
          reject(err)
        }
      },
      'image/jpeg',
      quality,
    )
  })
}

export async function compressPdf(
  bytes: Uint8Array,
  level: CompressionLevel,
  onProgress?: (current: number, total: number) => void,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const encryption = await isEncrypted(bytes.slice())
  if (encryption.encrypted) {
    throw new Error('This PDF is password-protected. Unlock it first in Remove Password.')
  }

  const preset = COMPRESSION_PRESETS[level]
  const pdfjs = await loadPdfJs()
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() })
  const outDoc = await PDFDocument.create()
  const canvas = document.createElement('canvas')

  try {
    const srcDoc = await loadingTask.promise
    const total = srcDoc.numPages

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      onProgress?.(pageNum, total)
      const page = await srcDoc.getPage(pageNum)
      const baseViewport = page.getViewport({ scale: 1 })
      const renderViewport = page.getViewport({ scale: preset.scale })

      canvas.width = Math.max(1, Math.floor(renderViewport.width))
      canvas.height = Math.max(1, Math.floor(renderViewport.height))
      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) {
        throw new Error('Could not create canvas context for PDF compression.')
      }

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      await page.render({ canvasContext: ctx, viewport: renderViewport }).promise
      const jpegBytes = await canvasToJpegBytes(canvas, preset.quality)
      const image = await outDoc.embedJpg(jpegBytes)
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height])
      outPage.drawImage(image, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      })
      page.cleanup()
    }

    const compressedBytes = await outDoc.save({ useObjectStreams: true })
    return { bytes: compressedBytes, pageCount: total }
  } finally {
    canvas.width = 0
    canvas.height = 0
    await loadingTask.destroy()
  }
}

const activeDownloadUrls = new Set<string>()
const urlRevokeTimers = new Map<string, ReturnType<typeof setTimeout>>()

/** Overwrites an in-memory byte buffer with zeros before releasing references. */
export function zeroBytes(bytes?: Uint8Array): void {
  if (!bytes || bytes.length === 0) return
  bytes.fill(0)
}

/** Immediately revokes any active object URLs created for PDF downloads. */
export function revokeAllDownloadUrls(): number {
  let count = 0
  for (const timer of urlRevokeTimers.values()) {
    clearTimeout(timer)
  }
  urlRevokeTimers.clear()
  for (const url of activeDownloadUrls) {
    URL.revokeObjectURL(url)
    count++
  }
  activeDownloadUrls.clear()
  return count
}

export function downloadBytes(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.slice()], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  activeDownloadUrls.add(url)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  const timer = setTimeout(() => {
    URL.revokeObjectURL(url)
    activeDownloadUrls.delete(url)
    urlRevokeTimers.delete(url)
  }, 1500)
  urlRevokeTimers.set(url, timer)
}
