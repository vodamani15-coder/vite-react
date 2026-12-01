import { describe, expect, it } from 'vitest'
import {
  AMBIGUOUS,
  CHARSETS,
  DEFAULT_OPTIONS,
  buildPools,
  calculateEntropy,
  estimateCrackTime,
  generatePassword,
  getStrength,
  secureRandomInt,
  type PasswordOptions,
} from './password'

const opts = (o: Partial<PasswordOptions> = {}): PasswordOptions => ({ ...DEFAULT_OPTIONS, ...o })

describe('secureRandomInt', () => {
  it('stays within range', () => {
    for (let i = 0; i < 1000; i++) {
      const n = secureRandomInt(7)
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThan(7)
    }
  })

  it('rejects values in the biased tail', () => {
    const values = [2 ** 32 - 1, 5]
    const random = (a: Uint32Array) => {
      a[0] = values.shift()!
      return a
    }
    expect(secureRandomInt(3, random)).toBe(5 % 3)
  })

  it('throws on invalid max', () => {
    expect(() => secureRandomInt(0)).toThrow(RangeError)
    expect(() => secureRandomInt(1.5)).toThrow(RangeError)
  })

  it('is roughly uniform', () => {
    const counts = new Array(10).fill(0)
    const n = 50_000
    for (let i = 0; i < n; i++) counts[secureRandomInt(10)]++
    for (const c of counts) expect(Math.abs(c - n / 10)).toBeLessThan(n / 10 * 0.1)
  })
})

describe('generatePassword', () => {
  it('produces the requested length', () => {
    for (const length of [4, 12, 64, 128]) {
      expect(generatePassword(opts({ length }))).toHaveLength(length)
    }
  })

  it('includes at least one of every selected type', () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword(opts({ length: 4 }))
      for (const set of Object.values(CHARSETS)) {
        expect([...p].some((c) => set.includes(c))).toBe(true)
      }
    }
  })

  it('only uses selected types', () => {
    const p = generatePassword(opts({ length: 100, uppercase: false, symbols: false }))
    expect(p).toMatch(/^[a-z0-9]+$/)
  })

  it('respects exclusions', () => {
    const p = generatePassword(
      opts({ length: 128, excludeAmbiguous: true, excludeChars: 'abcXYZ!@' }),
    )
    for (const c of AMBIGUOUS + 'abcXYZ!@') expect(p).not.toContain(c)
  })

  it('generates distinct passwords', () => {
    const set = new Set(Array.from({ length: 100 }, () => generatePassword(opts())))
    expect(set.size).toBe(100)
  })

  it('validates input', () => {
    expect(() => generatePassword(opts({ length: 3 }))).toThrow(/between/)
    expect(() => generatePassword(opts({ length: 129 }))).toThrow(/between/)
    expect(() =>
      generatePassword(opts({ lowercase: false, uppercase: false, numbers: false, symbols: false })),
    ).toThrow(/at least one/)
    expect(() =>
      generatePassword(opts({ numbers: true, lowercase: false, uppercase: false, symbols: false, excludeChars: '0123456789' })),
    ).toThrow(/at least one/)
  })
})

describe('entropy and strength', () => {
  it('computes pool sizes', () => {
    expect(buildPools(opts()).join('')).toHaveLength(26 + 26 + 10 + CHARSETS.symbols.length)
  })

  it('computes entropy', () => {
    expect(calculateEntropy(opts({ length: 10, uppercase: false, symbols: false, lowercase: false }))).toBeCloseTo(
      10 * Math.log2(10),
    )
  })

  it('maps entropy to strength', () => {
    expect(getStrength(20).level).toBe('very-weak')
    expect(getStrength(30).level).toBe('weak')
    expect(getStrength(50).level).toBe('fair')
    expect(getStrength(80).level).toBe('strong')
    expect(getStrength(130).level).toBe('very-strong')
  })

  it('formats crack time', () => {
    expect(estimateCrackTime(10)).toBe('instantly')
    expect(estimateCrackTime(40)).toMatch(/second|minute/)
    expect(estimateCrackTime(256)).toBe('longer than the age of the universe')
  })
})
