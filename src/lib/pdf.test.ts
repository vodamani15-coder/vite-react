import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import {
  COMPRESSION_PRESETS,
  combinePdfs,
  compressionSavingsLabel,
  formatBytes,
  inspectPdf,
  removePdfPassword,
  sanitizePdfFilename,
  stripPdfExt,
  suffixFilename,
  zeroBytes,
} from './pdf'

async function makePdf(pageSizes: [number, number][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  for (const [w, h] of pageSizes) {
    doc.addPage([w, h])
  }
  return doc.save()
}

describe('pdf helpers', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1.00 KB')
    expect(formatBytes(15 * 1024)).toBe('15.0 KB')
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.50 MB')
  })

  it('handles PDF filenames', () => {
    expect(stripPdfExt('report.pdf')).toBe('report')
    expect(stripPdfExt('REPORT.PDF')).toBe('REPORT')
    expect(suffixFilename('report.pdf', 'unlocked')).toBe('report-unlocked.pdf')
    expect(sanitizePdfFilename('  my:file?.pdf  ')).toBe('myfile.pdf')
    expect(sanitizePdfFilename('   ')).toBe('combined.pdf')
  })

  it('formats compression savings', () => {
    expect(compressionSavingsLabel(1000, 250)).toBe('−75%')
    expect(compressionSavingsLabel(1000, 1000)).toBe('0%')
    expect(compressionSavingsLabel(1000, 1200)).toBe('+20%')
  })

  it('orders compression presets from strongest to lightest', () => {
    expect(COMPRESSION_PRESETS.high.scale).toBeLessThan(COMPRESSION_PRESETS.normal.scale)
    expect(COMPRESSION_PRESETS.normal.scale).toBeLessThan(COMPRESSION_PRESETS.low.scale)
    expect(COMPRESSION_PRESETS.high.quality).toBeLessThan(COMPRESSION_PRESETS.normal.quality)
    expect(COMPRESSION_PRESETS.normal.quality).toBeLessThan(COMPRESSION_PRESETS.low.quality)
  })
})

describe('pdf operations', () => {
  it('inspects unencrypted PDF page count', async () => {
    const bytes = await makePdf([
      [300, 400],
      [600, 800],
    ])
    const info = await inspectPdf(bytes)
    expect(info.encrypted).toBe(false)
    expect(info.pageCount).toBe(2)
  })

  it('combines multiple PDFs preserving order and page sizes', async () => {
    const a = await makePdf([[200, 300]])
    const b = await makePdf([
      [400, 500],
      [600, 700],
    ])
    const progress: [number, number][] = []
    const result = await combinePdfs(
      [
        { name: 'a.pdf', bytes: a },
        { name: 'b.pdf', bytes: b },
      ],
      (cur, total) => progress.push([cur, total]),
    )
    expect(result.pageCount).toBe(3)
    expect(progress).toEqual([
      [1, 2],
      [2, 2],
    ])

    const merged = await PDFDocument.load(result.bytes)
    expect(merged.getPageCount()).toBe(3)
    expect(merged.getPage(0).getSize()).toEqual({ width: 200, height: 300 })
    expect(merged.getPage(1).getSize()).toEqual({ width: 400, height: 500 })
    expect(merged.getPage(2).getSize()).toEqual({ width: 600, height: 700 })
  })

  it('rejects combining fewer than two files', async () => {
    const a = await makePdf([[200, 300]])
    await expect(combinePdfs([{ name: 'a.pdf', bytes: a }])).rejects.toThrow(/at least two/i)
  })

  it('rejects removing password on an unencrypted PDF', async () => {
    const a = await makePdf([[200, 300]])
    await expect(removePdfPassword(a, 'secret')).rejects.toThrow(/not password-protected/i)
  })

  it('zeroes in-memory byte buffers on purge', () => {
    const buf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55])
    zeroBytes(buf)
    expect([...buf]).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
    expect(() => zeroBytes(undefined)).not.toThrow()
    expect(() => zeroBytes(new Uint8Array())).not.toThrow()
  })
})
