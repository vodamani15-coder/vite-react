import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import NumberFlow from '@number-flow/react'
import {
  CHARSETS,
  DEFAULT_OPTIONS,
  MAX_LENGTH,
  MIN_LENGTH,
  calculateEntropy,
  estimateCrackTime,
  generatePassword,
  getStrength,
  type CharsetKey,
  type PasswordOptions,
} from './lib/password'
import {
  EASE_OUT_EXPO,
  EASE_OUT_QUART,
  NUMBER_FLOW_TIMING,
  SPRING_SNAPPY,
  SPRING_SWITCH,
} from './lib/motion'
import { copyToClipboard } from './lib/clipboard'
import { LengthSlider } from './components/LengthSlider'
import './App.css'

const PdfTools = lazy(() => import('./components/PdfTools'))

const HISTORY_LIMIT = 10

const CHARSET_LABELS: Record<CharsetKey, string> = {
  uppercase: 'Uppercase (A-Z)',
  lowercase: 'Lowercase (a-z)',
  numbers: 'Numbers (0-9)',
  symbols: 'Symbols (!@#$…)',
}

function charClass(c: string): string {
  if (CHARSETS.numbers.includes(c)) return 'char-number'
  if (CHARSETS.symbols.includes(c)) return 'char-symbol'
  return ''
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  )
}

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  )
}

function CopyIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <motion.path
        d="M20 6 9 17l-5-5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
      />
    </svg>
  )
}

function PdfIcon() {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
    </svg>
  )
}

function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (checked: boolean) => void
}) {
  return (
    <label className={`switch-row${disabled ? ' disabled' : ''}`}>
      <input
        type="checkbox"
        className="switch-input"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={`switch-track${checked ? ' checked' : ''}`} aria-hidden="true">
        <motion.span
          className="switch-thumb"
          layout
          transition={SPRING_SWITCH}
        />
      </span>
      <span className="switch-label">{label}</span>
    </label>
  )
}

function tryGenerate(options: PasswordOptions): { password: string; error: string } {
  try {
    return { password: generatePassword(options), error: '' }
  } catch (e) {
    return { password: '', error: e instanceof Error ? e.message : String(e) }
  }
}

function App() {
  const [options, setOptions] = useState<PasswordOptions>(DEFAULT_OPTIONS)
  const [{ password, error }, setResult] = useState({ password: '', error: '' })
  const [history, setHistory] = useState<string[]>([])
  const [copied, setCopied] = useState<string | null>(null)
  const [visible, setVisible] = useState(true)
  const [regenCount, setRegenCount] = useState(0)
  const [view, setView] = useState<'password' | 'pdf'>('password')

  const regenerate = useCallback(() => setResult(tryGenerate(options)), [options])

  const handleRegenerate = () => {
    regenerate()
    setRegenCount((c) => c + 1)
  }

  useEffect(() => {
    regenerate()
  }, [regenerate])

  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(null), 1500)
    return () => clearTimeout(id)
  }, [copied])

  const entropy = useMemo(() => calculateEntropy(options), [options])
  const strength = getStrength(entropy)

  const update = <K extends keyof PasswordOptions>(key: K, value: PasswordOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }))

  const setLength = (value: number) => {
    if (Number.isNaN(value)) return
    update('length', Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.trunc(value))))
  }

  const copy = async (text: string) => {
    if (!text || !(await copyToClipboard(text))) return
    setCopied(text)
    setHistory((h) => [text, ...h.filter((p) => p !== text)].slice(0, HISTORY_LIMIT))
  }

  const enabledCount = (Object.keys(CHARSETS) as CharsetKey[]).filter((k) => options[k]).length
  const charStepMs = Math.min(28, 360 / Math.max(1, password.length))
  const isMainCopied = Boolean(password) && copied === password

  return (
    <MotionConfig reducedMotion="user">
      <div className="ambient-bg" aria-hidden="true" />
      <div className="ambient-dots" aria-hidden="true" />

      <div className="app-shell">
        <nav className="top-nav" aria-label="Tool switcher">
          <motion.button
            type="button"
            className="nav-tool-btn"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => setView((v) => (v === 'password' ? 'pdf' : 'password'))}
          >
            {view === 'password' ? (
              <>
                <PdfIcon /> PDF Tools
              </>
            ) : (
              '← Password Generator'
            )}
          </motion.button>
        </nav>

        <main className="app">
          <header className="header">
            <AnimatePresence mode="wait">
              <motion.div
                key={view}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              >
                <h1>
                  <span className="logo-glass">
                    <img src="/favicon.svg" alt="" className="logo" />
                  </span>
                  {view === 'password' ? 'Password Generator' : 'PDF Tools'}
                </h1>
                <p className="subtitle">
                  {view === 'password'
                    ? 'Strong, random passwords generated locally in your browser with the Web Crypto API. Nothing is sent or stored.'
                    : 'Remove passwords, compress, and combine PDFs locally in your browser. Files never leave your device.'}
                </p>
              </motion.div>
            </AnimatePresence>
          </header>

          <AnimatePresence mode="wait">
            {view === 'pdf' ? (
              <motion.div
                key="pdf-view"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              >
                <Suspense
                  fallback={
                    <section className="card">
                      <p className="pdf-loading">Loading PDF tools…</p>
                    </section>
                  }
                >
                  <PdfTools />
                </Suspense>
              </motion.div>
            ) : (
              <motion.div
                key="password-view"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              >
                <section className="card output-card" aria-label="Generated password">
                  <div className="output">
                    {regenCount > 0 && (
                      <span key={`flash-${regenCount}`} className="output-flash" aria-hidden="true" />
                    )}
                    <output
                      className={`password ${visible ? '' : 'masked'}`}
                      aria-live="polite"
                      data-testid="password"
                    >
                      {error ? (
                        <span className="error">{error}</span>
                      ) : (
                        <span key={regenCount} className="password-content">
                          {[...password].map((c, i) => (
                            <span
                              key={i}
                              className={`pw-char${visible ? ` ${charClass(c)}`.trimEnd() : ''}`}
                              style={{ animationDelay: `${(i * charStepMs).toFixed(1)}ms` }}
                            >
                              {visible ? c : '•'}
                            </span>
                          ))}
                        </span>
                      )}
                    </output>
                    <div className="output-actions">
                      <motion.button
                        type="button"
                        className="icon-btn"
                        whileTap={{ scale: 0.9 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => setVisible((v) => !v)}
                        aria-label={visible ? 'Hide password' : 'Show password'}
                        title={visible ? 'Hide' : 'Show'}
                      >
                        <EyeIcon off={visible} />
                      </motion.button>
                      <motion.button
                        type="button"
                        className="icon-btn"
                        whileTap={{ scale: 0.9 }}
                        transition={SPRING_SNAPPY}
                        onClick={handleRegenerate}
                        aria-label="Generate new password"
                        title="Regenerate"
                      >
                        <RefreshIcon
                          key={regenCount}
                          className={`regen-icon${regenCount > 0 ? ' regen-spin' : ''}`}
                        />
                      </motion.button>
                    </div>
                  </div>

                  <div className={`strength strength-${strength.level}`}>
                    <div className="strength-bars" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const filled = !error && n <= strength.score
                        return (
                          <motion.span
                            key={n}
                            className={filled ? 'filled' : ''}
                            animate={{
                              scaleY: filled ? 1.15 : 0.9,
                              opacity: filled ? 1 : 0.55,
                            }}
                            transition={{
                              duration: 0.28,
                              delay: (n - 1) * 0.03,
                              ease: EASE_OUT_QUART,
                            }}
                          />
                        )
                      })}
                    </div>
                    <div className="strength-meta">
                      <strong>{error ? '—' : strength.label}</strong>
                      {!error && (
                        <span>
                          <NumberFlow
                            value={Math.round(entropy)}
                            {...NUMBER_FLOW_TIMING}
                          />{' '}
                          bits of entropy · time to crack: {estimateCrackTime(entropy)}
                        </span>
                      )}
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    className={`primary copy-btn${isMainCopied ? ' copied' : ''}`}
                    whileTap={{ scale: 0.985 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => copy(password)}
                    disabled={!password}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={isMainCopied ? 'copied' : 'copy'}
                        className="copy-btn-content"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                      >
                        {isMainCopied ? (
                          <>
                            <CheckIcon /> Copied!
                          </>
                        ) : (
                          <>
                            <CopyIcon /> Copy password
                          </>
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </motion.button>
                </section>

                <section className="card" aria-label="Options">
                  <div className="length-row">
                    <label htmlFor="length-range" className="length-label">
                      Length
                      <span className="length-pill" aria-hidden="true">
                        <NumberFlow value={options.length} {...NUMBER_FLOW_TIMING} />
                      </span>
                    </label>
                    <input
                      type="number"
                      className="length-input"
                      min={MIN_LENGTH}
                      max={MAX_LENGTH}
                      value={options.length}
                      onChange={(e) => setLength(e.target.valueAsNumber)}
                      aria-label="Password length"
                    />
                  </div>
                  <LengthSlider
                    id="length-range"
                    min={MIN_LENGTH}
                    max={MAX_LENGTH}
                    value={options.length}
                    strengthLevel={strength.level}
                    onChange={setLength}
                  />

                  <fieldset className="options">
                    <legend>Include</legend>
                    {(Object.keys(CHARSET_LABELS) as CharsetKey[]).map((key) => (
                      <ToggleSwitch
                        key={key}
                        checked={options[key]}
                        disabled={options[key] && enabledCount === 1}
                        label={CHARSET_LABELS[key]}
                        onChange={(checked) => update(key, checked)}
                      />
                    ))}
                  </fieldset>

                  <fieldset className="options">
                    <legend>Exclude</legend>
                    <ToggleSwitch
                      checked={options.excludeAmbiguous}
                      label="Ambiguous characters (I, l, 1, O, 0, o, |, quotes)"
                      onChange={(checked) => update('excludeAmbiguous', checked)}
                    />
                    <label className="text-field">
                      <span>Custom characters to exclude</span>
                      <input
                        type="text"
                        value={options.excludeChars}
                        placeholder="e.g. {}[]"
                        spellCheck={false}
                        autoComplete="off"
                        onChange={(e) => update('excludeChars', e.target.value)}
                      />
                    </label>
                  </fieldset>
                </section>

                <AnimatePresence initial={false}>
                  {history.length > 0 && (
                    <motion.section
                      className="card"
                      aria-label="Recently copied passwords"
                      initial={{ opacity: 0, y: 12, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.985 }}
                      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                    >
                      <div className="history-header">
                        <h2>Recently copied (this session only)</h2>
                        <button type="button" className="link-btn" onClick={() => setHistory([])}>
                          Clear
                        </button>
                      </div>
                      <ul className="history">
                        <AnimatePresence initial={false}>
                          {history.map((p) => (
                            <motion.li
                              key={p}
                              layout
                              initial={{ opacity: 0, y: -8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, x: -12 }}
                              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                            >
                              <code>{visible ? p : '•'.repeat(p.length)}</code>
                              <motion.button
                                type="button"
                                className="small"
                                whileTap={{ scale: 0.93 }}
                                transition={SPRING_SNAPPY}
                                onClick={() => copy(p)}
                              >
                                {copied === p ? 'Copied!' : 'Copy'}
                              </motion.button>
                            </motion.li>
                          ))}
                        </AnimatePresence>
                      </ul>
                    </motion.section>
                  )}
                </AnimatePresence>

                <footer className="footer">
                  <span className="footer-glass">
                    Uses <code>crypto.getRandomValues</code> with unbiased rejection sampling.
                  </span>
                </footer>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  )
}

export default App
