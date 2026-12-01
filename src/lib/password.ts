export const CHARSETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~|',
} as const

export type CharsetKey = keyof typeof CHARSETS

export const AMBIGUOUS = 'Il1O0o|`\'"'

export const MIN_LENGTH = 4
export const MAX_LENGTH = 128

export interface PasswordOptions {
  length: number
  lowercase: boolean
  uppercase: boolean
  numbers: boolean
  symbols: boolean
  excludeAmbiguous: boolean
  excludeChars?: string
}

export const DEFAULT_OPTIONS: PasswordOptions = {
  length: 20,
  lowercase: true,
  uppercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: false,
  excludeChars: '',
}

type RandomSource = (array: Uint32Array) => Uint32Array

const defaultRandom: RandomSource = (array) => {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure random number generator (Web Crypto API) is not available.')
  }
  return globalThis.crypto.getRandomValues(array)
}

/** Unbiased random integer in [0, max) using rejection sampling over a CSPRNG. */
export function secureRandomInt(max: number, random: RandomSource = defaultRandom): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) {
    throw new RangeError(`max must be an integer in (0, 2^32], got ${max}`)
  }
  const limit = 2 ** 32 - (2 ** 32 % max)
  const buf = new Uint32Array(1)
  for (;;) {
    random(buf)
    if (buf[0] < limit) return buf[0] % max
  }
}

function shuffle<T>(items: T[], random: RandomSource): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1, random)
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

/** Returns the de-duplicated character pools for each enabled charset, after exclusions. */
export function buildPools(options: PasswordOptions): string[] {
  const excluded = new Set([
    ...(options.excludeAmbiguous ? AMBIGUOUS : ''),
    ...(options.excludeChars ?? ''),
  ])
  const seen = new Set<string>()
  const pools: string[] = []
  for (const key of Object.keys(CHARSETS) as CharsetKey[]) {
    if (!options[key]) continue
    const pool = [...CHARSETS[key]].filter((c) => !excluded.has(c) && !seen.has(c))
    pool.forEach((c) => seen.add(c))
    if (pool.length > 0) pools.push(pool.join(''))
  }
  return pools
}

export function generatePassword(
  options: PasswordOptions,
  random: RandomSource = defaultRandom,
): string {
  const length = Math.trunc(options.length)
  if (!Number.isFinite(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new RangeError(`Length must be between ${MIN_LENGTH} and ${MAX_LENGTH}.`)
  }
  const pools = buildPools(options)
  if (pools.length === 0) {
    throw new Error('Select at least one character type.')
  }
  if (pools.length > length) {
    throw new Error('Length is too short to include every selected character type.')
  }
  const all = pools.join('')
  const pick = (pool: string) => pool[secureRandomInt(pool.length, random)]

  // Guarantee at least one character from each selected type, then fill and shuffle.
  const chars = pools.map(pick)
  while (chars.length < length) chars.push(pick(all))
  return shuffle(chars, random).join('')
}

/** Entropy in bits, assuming uniform selection from the full character pool. */
export function calculateEntropy(options: PasswordOptions): number {
  const poolSize = buildPools(options).join('').length
  if (poolSize === 0 || options.length <= 0) return 0
  return options.length * Math.log2(poolSize)
}

export type StrengthLevel = 'very-weak' | 'weak' | 'fair' | 'strong' | 'very-strong'

export interface Strength {
  level: StrengthLevel
  label: string
  score: number
}

export function getStrength(entropy: number): Strength {
  if (entropy < 28) return { level: 'very-weak', label: 'Very weak', score: 1 }
  if (entropy < 36) return { level: 'weak', label: 'Weak', score: 2 }
  if (entropy < 60) return { level: 'fair', label: 'Fair', score: 3 }
  if (entropy < 128) return { level: 'strong', label: 'Strong', score: 4 }
  return { level: 'very-strong', label: 'Very strong', score: 5 }
}

/** Human-readable average time to brute-force at the given guesses per second. */
export function estimateCrackTime(entropy: number, guessesPerSecond = 1e10): string {
  const seconds = 2 ** (entropy - 1) / guessesPerSecond
  const year = 365.25 * 24 * 3600
  if (seconds < 1) return 'instantly'
  if (seconds / year > 1.4e10) return 'longer than the age of the universe'
  const units: [string, number][] = [
    ['century', 100 * year],
    ['year', year],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1],
  ]
  const [unit, size] = units.find(([, size]) => seconds >= size) ?? units[units.length - 1]
  const value = Math.floor(seconds / size)
  const plural = unit === 'century' ? 'centuries' : `${unit}s`
  return `${value.toLocaleString('en-US')} ${value === 1 ? unit : plural}`
}
