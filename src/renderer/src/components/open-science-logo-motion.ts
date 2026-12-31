import {
  SOMA_LOGO_GLYPH_BOUNDS,
  SOMA_LOGO_PATH_DATA,
  SOMA_LOGO_TARGET_POINTS
} from './soma-logo-targets'

export type LogoMotionFrame = {
  mode: 'gather' | 'hold'
  progress: number
}

export type LogoCanvasMetrics = {
  width: number
  height: number
  dpr: number
}

type Point3D = {
  x: number
  y: number
  z: number
}

export type LogoParticle = {
  targetX: number
  targetY: number
  source: Point3D
  radius: number
  phase: number
  delay: number
  alpha: number
}

const LOGO_HEIGHT_RATIO = 0.6
const DEFAULT_DURATION_MS = 4200
const GATHER_PORTION = 0.68
const SOLIDIFICATION_START_PROGRESS = 0.84

const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.max(minimum, Math.min(maximum, value))

const easeInOut = (progress: number): number => {
  const value = clamp(progress, 0, 1)
  return value * value * (3 - 2 * value)
}

const createRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const rotate3D = (point: Point3D, yaw: number, pitch: number): Point3D => {
  const cosYaw = Math.cos(yaw)
  const sinYaw = Math.sin(yaw)
  const cosPitch = Math.cos(pitch)
  const sinPitch = Math.sin(pitch)
  const x1 = point.x * cosYaw - point.z * sinYaw
  const z1 = point.x * sinYaw + point.z * cosYaw
  const y1 = point.y * cosPitch - z1 * sinPitch
  const z2 = point.y * sinPitch + z1 * cosPitch
  return { x: x1, y: y1, z: z2 }
}

let cachedLogoPath: Path2D | undefined

const resolveLogoPath = (): Path2D | undefined => {
  if (typeof Path2D === 'undefined') return undefined
  cachedLogoPath ??= new Path2D(SOMA_LOGO_PATH_DATA)
  return cachedLogoPath
}

const resolveLogoGeometry = (
  metrics: LogoCanvasMetrics
): {
  centerX: number
  centerY: number
  height: number
} => ({
  centerX: metrics.width / 2,
  centerY: metrics.height / 2,
  height: Math.min(metrics.width, metrics.height) * LOGO_HEIGHT_RATIO
})

export const resolveLogoFrame = (
  time: number,
  duration: number,
  prefersReducedMotion: boolean
): LogoMotionFrame => {
  if (prefersReducedMotion) return { mode: 'hold', progress: 1 }

  const safeDuration = duration > 0 ? duration : DEFAULT_DURATION_MS
  const elapsed = clamp(time, 0, safeDuration)
  const timeline = elapsed / safeDuration

  if (timeline < GATHER_PORTION) {
    return {
      mode: 'gather',
      progress: easeInOut(timeline / GATHER_PORTION) * SOLIDIFICATION_START_PROGRESS
    }
  }

  if (timeline < 1) {
    const solidification = easeInOut((timeline - GATHER_PORTION) / (1 - GATHER_PORTION))
    return {
      mode: 'gather',
      progress: SOLIDIFICATION_START_PROGRESS + solidification * (1 - SOLIDIFICATION_START_PROGRESS)
    }
  }

  return { mode: 'hold', progress: 1 }
}

export const createLogoParticles = (
  metrics: LogoCanvasMetrics,
  seed = 0x5c1e4ce
): LogoParticle[] => {
  const random = createRandom(seed)
  const randomBetween = (minimum: number, maximum: number): number =>
    minimum + random() * (maximum - minimum)
  const { centerX, centerY, height } = resolveLogoGeometry(metrics)
  const count = SOMA_LOGO_TARGET_POINTS.length / 2

  return Array.from({ length: count }, (_, index) => {
    const pointX = SOMA_LOGO_TARGET_POINTS[index * 2] as number
    const pointY = SOMA_LOGO_TARGET_POINTS[index * 2 + 1] as number
    const sphereRadius = Math.min(metrics.width, metrics.height) * randomBetween(0.24, 0.36)
    const longitude = index * 2.399963 + randomBetween(-0.18, 0.18)
    const latitude = Math.asin(randomBetween(-0.92, 0.92))
    const sourceRadius = sphereRadius * Math.pow(randomBetween(0.58, 1), 0.38)

    return {
      targetX: centerX + pointX * height,
      targetY: centerY + pointY * height,
      source: {
        x: Math.cos(latitude) * Math.cos(longitude) * sourceRadius,
        y: Math.sin(latitude) * sourceRadius * 0.92,
        z: Math.cos(latitude) * Math.sin(longitude) * sourceRadius
      },
      radius: randomBetween(0.68, 1.28) * metrics.dpr,
      phase: randomBetween(0, Math.PI * 2),
      delay: randomBetween(-0.02, 0.07),
      alpha: randomBetween(0.5, 1)
    }
  })
}

const drawSolidLogo = (
  context: CanvasRenderingContext2D,
  metrics: LogoCanvasMetrics,
  color: string,
  strength: number
): void => {
  if (strength <= 0) return

  const { centerX, centerY, height } = resolveLogoGeometry(metrics)
  const glyphHeight = SOMA_LOGO_GLYPH_BOUNDS.maxY - SOMA_LOGO_GLYPH_BOUNDS.minY
  const scale = height / glyphHeight
  const centerGlyphX = (SOMA_LOGO_GLYPH_BOUNDS.minX + SOMA_LOGO_GLYPH_BOUNDS.maxX) / 2
  const centerGlyphY = (SOMA_LOGO_GLYPH_BOUNDS.minY + SOMA_LOGO_GLYPH_BOUNDS.maxY) / 2
  const logoPath = resolveLogoPath()

  context.save()
  context.fillStyle = color
  context.globalAlpha = strength

  if (logoPath && typeof context.setTransform === 'function') {
    context.setTransform(
      scale,
      0,
      0,
      scale,
      centerX - centerGlyphX * scale,
      centerY - centerGlyphY * scale
    )
    context.fill(logoPath, 'evenodd')
  } else {
    const radius = Math.max(0.55 * metrics.dpr, height * 0.006)
    for (let index = 0; index < SOMA_LOGO_TARGET_POINTS.length; index += 2) {
      const pointX = SOMA_LOGO_TARGET_POINTS[index] as number
      const pointY = SOMA_LOGO_TARGET_POINTS[index + 1] as number
      context.beginPath()
      context.arc(centerX + pointX * height, centerY + pointY * height, radius, 0, Math.PI * 2)
      context.fill()
    }
  }

  context.restore()
}
export const drawOpenScienceLogoFrame = (
  context: CanvasRenderingContext2D,
  particles: readonly LogoParticle[],
  metrics: LogoCanvasMetrics,
  color: string,
  frame: LogoMotionFrame,
  time: number
): void => {
  context.clearRect(0, 0, metrics.width, metrics.height)
  context.save()
  context.globalCompositeOperation = 'source-over'
  context.fillStyle = color

  const solidStrength =
    frame.mode === 'hold' ? 1 : easeInOut(clamp((frame.progress - 0.84) / 0.16, 0, 1))
  const particleFade = 1 - solidStrength
  const { centerX, centerY } = resolveLogoGeometry(metrics)
  const minimumDimension = Math.min(metrics.width, metrics.height)

  for (const particle of particles) {
    const localProgress = clamp(frame.progress + particle.delay, 0, 1)
    const settle = Math.pow(localProgress, 3)
    const micro = (1 - settle) * 0.82 * metrics.dpr
    const yaw = time * 0.00034 + particle.phase * 0.03
    const pitch = Math.sin(time * 0.00022 + particle.phase) * 0.16
    const rotated = rotate3D(particle.source, yaw, pitch)
    const perspective = 1 + rotated.z / (minimumDimension * 1.6)
    const depth = clamp((rotated.z / (minimumDimension * 0.36) + 1) / 2, 0, 1)
    const sourceX = centerX + rotated.x * perspective
    const sourceY = centerY + rotated.y * perspective
    const spiral = Math.sin(localProgress * Math.PI) * (1 - settle)
    const spiralAngle = particle.phase + localProgress * Math.PI * 1.35
    const curveX = Math.cos(spiralAngle + time * 0.0011) * spiral * 17 * metrics.dpr
    const curveY = Math.sin(spiralAngle + time * 0.0013) * spiral * 11 * metrics.dpr
    const x =
      sourceX +
      (particle.targetX - sourceX) * localProgress +
      curveX +
      Math.cos(particle.phase + time * 0.0022) * micro
    const y =
      sourceY +
      (particle.targetY - sourceY) * localProgress +
      curveY +
      Math.sin(particle.phase + time * 0.002) * micro
    const depthScale = 0.68 + depth * 0.74
    const radius = particle.radius * depthScale * (0.84 + localProgress * 0.1)
    const opacity = (0.22 + depth * 0.56 + localProgress * 0.16) * particle.alpha * particleFade

    if (opacity < 0.01) continue

    context.globalAlpha = opacity
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    context.fill()
  }

  drawSolidLogo(context, metrics, color, solidStrength)
  context.restore()
}
