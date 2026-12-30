/**
 * Shared motion tokens and calibrated easing curves.
 * Cubic-bezier tuples follow the [x1, y1, x2, y2] convention (Bézier Easing).
 */
export const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const
export const EASE_OUT_QUART = [0.22, 1, 0.36, 1] as const
export const EASE_IN_OUT_SMOOTH = [0.4, 0, 0.2, 1] as const

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 36,
  mass: 0.8,
}

export const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.85,
}

export const SPRING_SWITCH = {
  type: 'spring' as const,
  stiffness: 580,
  damping: 32,
  mass: 0.65,
}

export const SPRING_SOFT = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.9,
}

export const NUMBER_FLOW_TIMING = {
  transformTiming: { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  spinTiming: { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  opacityTiming: { duration: 240, easing: 'ease-out' },
} as const
