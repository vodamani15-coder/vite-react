import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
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
import { copyToClipboard } from './lib/clipboard'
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

  return (
    <>
      <nav className="top-nav" aria-label="Tool switcher">
        <button
          type="button"
          className="nav-tool-btn"
          onClick={() => setView((v) => (v === 'password' ? 'pdf' : 'password'))}
        >
          {view === 'password' ? (
            <>
              <PdfIcon /> PDF Tools
            </>
          ) : (
            '← Password Generator'
          )}
        </button>
      </nav>

      <main className="app">
        <header className="header">
          <h1>
            <img src="/favicon.svg" alt="" className="logo" />{' '}
            {view === 'password' ? 'Password Generator' : 'PDF Tools'}
          </h1>
          <p className="subtitle">
            {view === 'password'
              ? 'Strong, random passwords generated locally in your browser with the Web Crypto API. Nothing is sent or stored.'
              : 'Remove passwords, compress, and combine PDFs locally in your browser. Files never leave your device.'}
          </p>
        </header>

        {view === 'pdf' ? (
          <Suspense
            fallback={
              <section className="card">
                <p className="pdf-loading">Loading PDF tools…</p>
              </section>
            }
          >
            <PdfTools />
          </Suspense>
        ) : (
          <>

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
            <button
              type="button"
              className="icon-btn"
              onClick={() => setVisible((v) => !v)}
              aria-label={visible ? 'Hide password' : 'Show password'}
              title={visible ? 'Hide' : 'Show'}
            >
              <EyeIcon off={visible} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handleRegenerate}
              aria-label="Generate new password"
              title="Regenerate"
            >
              <RefreshIcon
                key={regenCount}
                className={`regen-icon${regenCount > 0 ? ' regen-spin' : ''}`}
              />
            </button>
          </div>
        </div>

        <div className={`strength strength-${strength.level}`}>
          <div className="strength-bars" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={n <= strength.score ? 'filled' : ''} />
            ))}
          </div>
          <div className="strength-meta">
            <strong>{error ? '—' : strength.label}</strong>
            {!error && (
              <span>
                {Math.round(entropy)} bits of entropy · time to crack: {estimateCrackTime(entropy)}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className="primary"
          onClick={() => copy(password)}
          disabled={!password}
        >
          {copied === password && password ? 'Copied!' : 'Copy password'}
        </button>
      </section>

      <section className="card" aria-label="Options">
        <div className="length-row">
          <label htmlFor="length-range">Length</label>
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
        <input
          id="length-range"
          type="range"
          min={MIN_LENGTH}
          max={MAX_LENGTH}
          value={options.length}
          onChange={(e) => setLength(e.target.valueAsNumber)}
        />

        <fieldset className="options">
          <legend>Include</legend>
          {(Object.keys(CHARSET_LABELS) as CharsetKey[]).map((key) => (
            <label key={key} className="checkbox">
              <input
                type="checkbox"
                checked={options[key]}
                disabled={options[key] && enabledCount === 1}
                onChange={(e) => update(key, e.target.checked)}
              />
              {CHARSET_LABELS[key]}
            </label>
          ))}
        </fieldset>

        <fieldset className="options">
          <legend>Exclude</legend>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={options.excludeAmbiguous}
              onChange={(e) => update('excludeAmbiguous', e.target.checked)}
            />
            Ambiguous characters (I, l, 1, O, 0, o, |, quotes)
          </label>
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

      {history.length > 0 && (
        <section className="card" aria-label="Recently copied passwords">
          <div className="history-header">
            <h2>Recently copied (this session only)</h2>
            <button type="button" className="link-btn" onClick={() => setHistory([])}>
              Clear
            </button>
          </div>
          <ul className="history">
            {history.map((p) => (
              <li key={p}>
                <code>{visible ? p : '•'.repeat(p.length)}</code>
                <button type="button" className="small" onClick={() => copy(p)}>
                  {copied === p ? 'Copied!' : 'Copy'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

            <footer className="footer">
              Uses <code>crypto.getRandomValues</code> with unbiased rejection sampling.
            </footer>
          </>
        )}
      </main>
    </>
  )
}

export default App
