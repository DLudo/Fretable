import {
  ORB_MAX_FLYING,
  ORB_MAX_PARTICLES,
  type OrbQualityTier,
  type VortexOrbConfig,
} from './orb.config'
import { ORB_VERTEX, orbFragment, PARTICLE_FRAGMENT, PARTICLE_VERTEX } from './shaders'

/** Couleurs résolues (composantes 0 → 1), une fois au montage. */
export interface OrbColors {
  deep: [number, number, number]
  mid: [number, number, number]
  light: [number, number, number]
  veil: [number, number, number]
}

/** État d'une image : horloge, apparition et explosion. */
export interface OrbFrame {
  /** Secondes (repliées : la précision des shaders ne souffre pas des longues sessions). */
  time: number
  /** Apparition, 0 → 1 (adoucie). */
  appear: number
  /** Contraction avant le souffle, 0 → 1 (accélérée). */
  anticipation: number
  /** Secondes écoulées depuis le souffle (négatif avant lui). */
  blastSeconds: number
  /** Explosion, 0 → 1 (0 avant le souffle). */
  blast: number
  /** Graine de l'explosion en cours : chacune a sa silhouette. */
  seed: number
  /** Départ sans éclat (note manquée), 0 → 1 : l'orbe se dissipe. */
  fade: number
  /** Respiration (multiplicateur d'éclat, autour de 1). */
  breath: number
  /** Particules en vol : 0 pour une image figée (mouvement réduit). */
  particles: number
  /** Étincelles du souffle, en plus des particules en vol. */
  sparks: number
}

/** Géométrie d'une image, en pixels du canvas. */
export interface OrbGeometry {
  /** Rayon de l'orbe. */
  radius: number
  /** Rayon de la note, en rayons d'orbe. */
  note: number
  /** Taille des particules. */
  pointPx: number
  /**
   * Demi-côté de la zone dessinée, en rayons d'orbe : l'orbe seule au repos,
   * tout le canvas pendant l'explosion. Le reste du canvas n'est pas colorié.
   */
  edge: number
}

/** Grain des effets, converti pour le shader. */
export interface OrbGrain {
  intensity: number
  /** Taille d'un grain en pixels du canvas. */
  cell: number
  threshold: number
  feather: number
  offset: [number, number]
}

/** Côté de la zone dessinée au repos, en rayons d'orbe : les orbites et le fondu du bord. */
export const ORB_CANVAS_SPAN = 2.5

/** Part des pas de rayon gardés pendant l'explosion (fumée ténue, en mouvement rapide). */
const ORB_BURST_STEP_SHARE = 0.6

type GL = WebGLRenderingContext | WebGL2RenderingContext

function compile(gl: GL, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    console.warn('[orbe] shader :', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

interface Program {
  program: WebGLProgram
  uniforms: Map<string, WebGLUniformLocation | null>
}

function link(gl: GL, vertex: string, fragment: string): Program | null {
  const vs = compile(gl, gl.VERTEX_SHADER, vertex)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment)
  const program = gl.createProgram()
  if (!vs || !fs || !program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    console.warn('[orbe] programme :', gl.getProgramInfoLog(program))
    return null
  }
  return { program, uniforms: new Map() }
}

function uniform(gl: GL, p: Program, name: string): WebGLUniformLocation | null {
  let location = p.uniforms.get(name)
  if (location === undefined) {
    location = gl.getUniformLocation(p.program, name)
    p.uniforms.set(name, location)
  }
  return location
}

/**
 * Rendu WebGL de l'orbe : un programme pour le vortex, un pour les particules.
 * Compilé une fois par palier de qualité ; chaque image ne fait qu'écrire des
 * uniformes et lancer deux dessins. Aucune allocation par image.
 */
export class OrbRenderer {
  private readonly gl: GL
  private readonly orb: Program
  private readonly dots: Program
  private readonly quad: WebGLBuffer
  private readonly indices: WebGLBuffer
  private readonly samples: number
  private readonly segments: number
  private readonly steps: number
  private colors: OrbColors | null = null
  private backdrop: WebGLTexture | null = null

  private constructor(
    gl: GL,
    orb: Program,
    dots: Program,
    quad: WebGLBuffer,
    indices: WebGLBuffer,
    tier: OrbQualityTier,
  ) {
    this.gl = gl
    this.orb = orb
    this.dots = dots
    this.quad = quad
    this.indices = indices
    this.samples = tier.trailSamples
    this.segments = Math.max(1, tier.trailSamples - 1)
    this.steps = tier.steps
  }

  /** `null` sans WebGL (ou contexte refusé) : l'appelant se passe de l'orbe. */
  static create(canvas: HTMLCanvasElement, tier: OrbQualityTier): OrbRenderer | null {
    const options: WebGLContextAttributes = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    }
    const gl =
      (canvas.getContext('webgl2', options) as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl', options) as WebGLRenderingContext | null)
    if (!gl || gl.isContextLost()) return null
    const orb = link(
      gl,
      ORB_VERTEX,
      orbFragment(tier.steps, tier.octaves, tier.warpOctaves, tier.lightTap),
    )
    const dots = link(gl, PARTICLE_VERTEX, PARTICLE_FRAGMENT)
    const quad = gl.createBuffer()
    const indices = gl.createBuffer()
    if (!orb || !dots || !quad || !indices) return null

    // Un seul triangle couvre tout le canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)

    // Traînées en rubans : (particule, segment, coin) pour deux triangles par
    // segment, la tête en dernier.
    const segments = Math.max(1, tier.trailSamples - 1)
    const data = new Float32Array(ORB_MAX_PARTICLES * segments * 6 * 3)
    let i = 0
    for (let id = 0; id < ORB_MAX_PARTICLES; id++) {
      for (let s = segments - 1; s >= 0; s--) {
        for (let corner = 0; corner < 6; corner++) {
          data[i++] = id
          data[i++] = s
          data[i++] = corner
        }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, indices)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)

    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    // Alpha prémultiplié : la lumière (rgb au-delà de l'alpha) s'ajoute à ce qui est dessous.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    return new OrbRenderer(gl, orb, dots, quad, indices, tier)
  }

  setColors(colors: OrbColors): void {
    this.colors = colors
  }

  /**
   * Fond à déformer, à la taille du canvas (`null` : aucun). Envoyé une fois au
   * GPU, à chaque changement de taille ou de fond, jamais à chaque image.
   */
  setBackdrop(source: TexImageSource | null): void {
    const { gl } = this
    if (!source) {
      if (this.backdrop) gl.deleteTexture(this.backdrop)
      this.backdrop = null
      return
    }
    this.backdrop ??= gl.createTexture()
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.backdrop)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    // Taille quelconque (pas une puissance de 2) : ni mipmaps, ni répétition.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  /** Efface le canvas (orbe éteinte). */
  clear(): void {
    const { gl } = this
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  /** Dessine une image ; renvoie le nombre de pixels coloriés par le shader de la fumée. */
  draw(config: VortexOrbConfig, frame: OrbFrame, geometry: OrbGeometry, grain: OrbGrain): number {
    const { gl, colors } = this
    if (!colors || gl.isContextLost()) return 0
    const width = gl.drawingBufferWidth
    const height = gl.drawingBufferHeight
    gl.viewport(0, 0, width, height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)

    const { vortex, particles, burst } = config
    // Zone dessinée : un carré centré ; au repos, le shader ne touche pas au reste.
    const half = Math.min(width / 2, height / 2, Math.ceil(geometry.edge * geometry.radius))
    const x0 = Math.floor(width / 2 - half)
    const y0 = Math.floor(height / 2 - half)
    const side = Math.ceil(half * 2)
    const edge = half / Math.max(1, geometry.radius)
    gl.viewport(x0, y0, side, side)

    // Vortex.
    const orb = this.orb
    const u = (name: string) => uniform(gl, orb, name)
    gl.useProgram(orb.program)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
    const position = gl.getAttribLocation(orb.program, 'aPosition')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    gl.uniform2f(u('uRes'), width, height)
    gl.uniform1f(u('uR'), geometry.radius)
    gl.uniform1f(u('uTime'), frame.time)
    gl.uniform1f(u('uNote'), geometry.note)
    gl.uniform1f(u('uAppear'), frame.appear)
    gl.uniform1f(u('uAnti'), frame.anticipation)
    gl.uniform1f(u('uBlast'), frame.blast)
    gl.uniform1f(u('uReach'), burst.reach)
    gl.uniform1f(u('uFlash'), burst.flash)
    gl.uniform1f(u('uShock'), burst.shock)
    gl.uniform1f(u('uRays'), burst.rays)
    gl.uniform1f(u('uRecoil'), burst.recoil)
    gl.uniform1f(u('uSeed'), frame.seed)
    gl.uniform1f(u('uFade'), frame.fade)
    // L'explosion couvre bien plus de pixels : moins de pas, pour un coût contenu.
    gl.uniform1f(
      u('uSteps'),
      frame.blast > 0 ? Math.max(2, Math.ceil(this.steps * ORB_BURST_STEP_SHARE)) : this.steps,
    )
    gl.uniform1f(u('uEdge'), edge)
    gl.uniform1f(u('uSpin'), vortex.spin)
    gl.uniform1f(u('uTwist'), vortex.twist)
    gl.uniform1f(u('uShear'), vortex.shear)
    gl.uniform1f(u('uTurb'), vortex.turbulence)
    gl.uniform1f(u('uDetail'), vortex.detail)
    gl.uniform1f(u('uFlow'), vortex.flow)
    gl.uniform1f(u('uRagged'), vortex.ragged)
    gl.uniform1f(u('uDensity'), vortex.density)
    gl.uniform1f(u('uVeil'), vortex.veil)
    gl.uniform1f(u('uWisps'), vortex.wisps)
    gl.uniform1f(u('uCore'), vortex.core)
    gl.uniform1f(u('uTilt'), (vortex.tilt * Math.PI) / 180)
    gl.uniform1f(u('uIntensity'), vortex.intensity)
    gl.uniform1f(u('uRim'), vortex.rim)
    gl.uniform1f(u('uGlow'), vortex.glow)
    gl.uniform1f(u('uSigil'), vortex.sigil)
    gl.uniform1f(u('uBreath'), frame.breath)
    gl.uniform3fv(u('uDeep'), colors.deep)
    gl.uniform3fv(u('uMid'), colors.mid)
    gl.uniform3fv(u('uLight'), colors.light)
    gl.uniform3fv(u('uVeilColor'), colors.veil)
    gl.uniform4f(u('uGrain'), grain.intensity, grain.cell, grain.threshold, grain.feather)
    gl.uniform2f(u('uGrainOffset'), grain.offset[0], grain.offset[1])
    gl.uniform1f(u('uLens'), vortex.lens)
    gl.uniform1f(u('uHasBack'), this.backdrop ? 1 : 0)
    if (this.backdrop) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.backdrop)
      gl.uniform1i(u('uBack'), 0)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.disableVertexAttribArray(position)
    const pixels = side * side

    // Particules, puis les étincelles du souffle.
    const flying = Math.min(ORB_MAX_FLYING, Math.max(0, Math.round(frame.particles)))
    const count = Math.min(ORB_MAX_PARTICLES, flying + Math.max(0, Math.round(frame.sparks)))
    if (count <= 0) return pixels
    gl.viewport(0, 0, width, height)
    const dots = this.dots
    const d = (name: string) => uniform(gl, dots, name)
    gl.useProgram(dots.program)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.indices)
    const index = gl.getAttribLocation(dots.program, 'aIndex')
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 0, 0)
    gl.uniform2f(d('uRes'), width, height)
    gl.uniform1f(d('uR'), geometry.radius)
    gl.uniform1f(d('uTime'), frame.time)
    gl.uniform1f(d('uNote'), geometry.note)
    gl.uniform1f(d('uCount'), count)
    gl.uniform1f(d('uSamples'), this.samples)
    gl.uniform1f(d('uSpeed'), particles.speed)
    gl.uniform1f(d('uSize'), geometry.pointPx)
    // Retard entre deux points d'une traînée : sa longueur ne dépend pas de la qualité.
    gl.uniform1f(d('uLag'), this.samples > 1 ? (particles.trail * 0.36) / (this.samples - 1) : 0)
    gl.uniform1f(d('uInflow'), particles.inflow)
    gl.uniform1f(d('uEjecta'), particles.ejecta)
    gl.uniform1f(d('uChaos'), particles.chaos)
    gl.uniform1f(d('uTilt'), (vortex.tilt * Math.PI) / 180)
    gl.uniform1f(d('uSpin'), vortex.spin)
    gl.uniform1f(d('uAppear'), frame.appear)
    gl.uniform1f(d('uAnti'), frame.anticipation)
    gl.uniform1f(d('uFade'), frame.fade)
    gl.uniform1f(d('uBlastS'), frame.blastSeconds)
    gl.uniform1f(d('uBlastDur'), burst.durationMs / 1000)
    gl.uniform1f(d('uDebris'), burst.debris)
    gl.uniform1f(d('uCountBase'), flying)
    // Les traînées ont tout le canvas : elles s'éteignent avant son bord.
    gl.uniform1f(d('uEdge'), Math.min(width, height) / 2 / Math.max(1, geometry.radius))
    gl.uniform3fv(d('uMid'), colors.mid)
    gl.uniform3fv(d('uLight'), colors.light)
    gl.drawArrays(gl.TRIANGLES, 0, count * this.segments * 6)
    gl.disableVertexAttribArray(index)
    return pixels
  }

  /**
   * Libère programmes et tampons. Le contexte, lui, reste attaché au canvas
   * (le navigateur le libère avec lui) : le forcer à se perdre empêcherait de
   * le reprendre sur ce même canvas, comme le fait le double montage de React
   * en développement.
   */
  dispose(): void {
    const { gl } = this
    gl.deleteBuffer(this.quad)
    gl.deleteBuffer(this.indices)
    gl.deleteProgram(this.orb.program)
    gl.deleteProgram(this.dots.program)
    if (this.backdrop) gl.deleteTexture(this.backdrop)
  }

  isLost(): boolean {
    return this.gl.isContextLost()
  }
}
