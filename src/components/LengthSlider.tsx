import { useId, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import NumberFlow from '@number-flow/react'
import type { StrengthLevel } from '../lib/password'
import { EASE_OUT_EXPO, NUMBER_FLOW_TIMING, SPRING_SNAPPY } from '../lib/motion'
import './LengthSlider.css'

interface LengthSliderProps {
  id?: string
  min: number
  max: number
  value: number
  strengthLevel: StrengthLevel
  onChange: (value: number) => void
}

const TICKS = [4, 16, 32, 64, 96, 128]

export function LengthSlider({
  id = 'length-range',
  min,
  max,
  value,
  strengthLevel,
  onChange,
}: LengthSliderProps) {
  const filterId = `liquid-glass-lens-${useId().replace(/:/g, '')}`
  const [dragging, setDragging] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)

  const range = Math.max(1, max - min)
  const ratio = Math.min(1, Math.max(0, (value - min) / range))
  const percent = ratio * 100
  const active = dragging || hovered || focused

  return (
    <div className={`lg-slider strength-${strengthLevel}${dragging ? ' is-dragging' : ''}`}>
      {/* SVG refraction filter for true Chromium liquid-glass lens distortion */}
      <svg className="lg-svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <filter
            id={filterId}
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
            colorInterpolationFilters="sRGB"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.018 0.045"
              numOctaves="2"
              seed="7"
              result="noise"
            />
            <feGaussianBlur in="noise" stdDeviation="1.4" result="smoothNoise" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="smoothNoise"
              scale={dragging ? '11' : '6'}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      <div className="lg-slider-stage">
        {/* Track background + strength-tinted active fill */}
        <div className="lg-track" aria-hidden="true">
          <div className="lg-track-fill" style={{ width: `${percent}%` }}>
            <span className="lg-track-sheen" />
          </div>
          <div className="lg-ticks">
            {TICKS.filter((t) => t >= min && t <= max).map((tick) => {
              const tickPct = ((tick - min) / range) * 100
              const passed = tick <= value
              return (
                <span
                  key={tick}
                  className={`lg-tick${passed ? ' passed' : ''}`}
                  style={{ left: `${tickPct}%` }}
                />
              )
            })}
          </div>
        </div>

        {/* Thumb rail inset by half thumb width so capsule stays flush at min/max */}
        <div className="lg-thumb-rail" aria-hidden="true">
          <div className="lg-thumb-anchor" style={{ left: `${percent}%` }}>
            <AnimatePresence>
              {active && (
                <div className="lg-bubble-anchor">
                  <motion.div
                    className="lg-bubble"
                    initial={{ opacity: 0, y: 6, scale: 0.85 }}
                    animate={{ opacity: 1, y: dragging ? -6 : -2, scale: dragging ? 1.04 : 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.88 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  >
                    <NumberFlow value={value} {...NUMBER_FLOW_TIMING} />
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            <motion.div
              className="lg-thumb-glow"
              animate={{
                opacity: dragging ? 0.65 : active ? 0.35 : 0.14,
                scale: dragging ? 1.35 : active ? 1.15 : 0.9,
              }}
              transition={SPRING_SNAPPY}
            />

            <motion.div
              className={`lg-thumb${focused ? ' is-focused' : ''}`}
              style={{
                backdropFilter: `url(#${filterId}) blur(5px) saturate(165%)`,
                WebkitBackdropFilter: 'blur(8px) saturate(160%)',
              }}
              animate={{
                scaleX: dragging ? 1.24 : hovered ? 1.08 : 1,
                scaleY: dragging ? 1.16 : hovered ? 1.06 : 1,
              }}
              transition={SPRING_SNAPPY}
            >
              <span className="lg-thumb-rim" />
              <span className="lg-thumb-spec" />
              <span className="lg-thumb-grip">
                <i />
                <i />
              </span>
            </motion.div>
          </div>
        </div>

        {/* Native accessible range input overlay */}
        <input
          id={id}
          type="range"
          className="lg-native-input"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(e.target.valueAsNumber)}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => {
            setHovered(false)
            setDragging(false)
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </div>

      {/* affectUI-style precision scale markers */}
      <div className="lg-scale-labels" aria-hidden="true">
        {TICKS.filter((t) => t >= min && t <= max).map((tick) => {
          const tickPct = ((tick - min) / range) * 100
          const isNear = Math.abs(tick - value) <= 4
          return (
            <button
              key={tick}
              type="button"
              tabIndex={-1}
              className={`lg-scale-btn${tick === value ? ' exact' : isNear ? ' near' : ''}`}
              style={{ left: `${tickPct}%` }}
              onClick={() => onChange(tick)}
            >
              {tick}
            </button>
          )
        })}
      </div>
    </div>
  )
}
