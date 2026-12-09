/**
 * Shaders de l'orbe tourbillonnante (GLSL ES 1.00 : WebGL 1 comme WebGL 2).
 *
 * Deux passes, une seule surface :
 * - `orbFragment` peint le vortex sur un carré plein (un triangle) : un bruit
 *   tordu en spirale (« twirl »), déformé par un second bruit, d'où sortent des
 *   bras logarithmiques, une coque, un voile sombre, le liseré de la note et le
 *   cercle de sort. Le grain des effets y est appliqué comme sur les canvas 2D.
 *   Sous le tout, le manche lui-même (un instantané) est happé par le tourbillon.
 * - `PARTICLE_VERTEX` place chaque particule et chaque point de sa traînée
 *   d'après l'heure seule : aucune donnée par image côté JavaScript.
 *
 * Les couleurs sont émises en alpha prémultiplié, la lumière par-dessus le
 * voile : le violet s'ajoute au manche plutôt que de le recouvrir.
 */

export const ORB_VERTEX = /* glsl */ `
attribute vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`

const PRECISION = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`

export function orbFragment(octaves: number, domainWarp: boolean): string {
  return /* glsl */ `
#define OCTAVES ${Math.max(1, Math.min(4, Math.round(octaves)))}
${domainWarp ? '#define WARP 1' : ''}
${PRECISION}
uniform vec2 uRes;
uniform float uR;
uniform float uTime;
uniform float uNote;
uniform float uAppear;
uniform float uVanish;
uniform float uSpin;
uniform float uTwist;
uniform float uArms;
uniform float uSharp;
uniform float uWarp;
uniform float uDetail;
uniform float uFlow;
uniform float uIntensity;
uniform float uVeil;
uniform float uRim;
uniform float uShell;
uniform float uGlow;
uniform float uSigil;
uniform float uBreath;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uLight;
uniform vec3 uVeilColor;
// Grain des effets : intensité, taille d'un grain (px), seuil des blancs, fondu.
uniform vec4 uGrain;
uniform vec2 uGrainOffset;
// Fond à déformer (instantané du manche sous l'orbe) et force de la déformation.
uniform sampler2D uBack;
uniform float uHasBack;
uniform float uLens;

const float TAU = 6.2831853;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  float total = 0.0;
  for (int i = 0; i < OCTAVES; i++) {
    v += a * noise(p);
    total += a;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.31;
    a *= 0.5;
  }
  return v / total;
}

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, s, -s, c);
}

void main() {
  // Coordonnées en rayons d'orbe, la note au centre.
  vec2 p0 = (gl_FragCoord.xy - 0.5 * uRes) / uR;
  float r0 = length(p0);

  // L'orbe se déploie depuis la note, puis s'y effondre quand la note est trouvée.
  float scale = mix(0.28, 1.0, uAppear) * (1.0 - 0.7 * uVanish);
  vec2 p = p0 / max(scale, 0.05);
  float r = length(p);
  float a = atan(p.y, p.x);
  float t = uTime;

  // Torsion : nulle au bord, maximale contre la note ; l'apparition et
  // l'implosion la redoublent, comme un sort qu'on serre.
  float extra = (1.0 - uAppear) * 3.5 + uVanish * 7.0;
  float swirl = (uTwist + extra) * pow(max(0.0, 1.0 - r), 1.5);
  float spinA = t * uSpin * TAU;
  float angle = a + spinA + swirl;
  vec2 q = vec2(cos(angle), sin(angle)) * r;
  // Seconde couche, plus rapide au cœur : le tourbillon semble accélérer en s'enroulant.
  vec2 q2 = rot(spinA * 0.8 + swirl * 0.4) * q;

  // Déformation tourbillonnante : un bruit lent qui tord le domaine.
  vec2 w = vec2(0.0);
#ifdef WARP
  w = vec2(
    fbm(q * uDetail * 0.8 + vec2(0.0, t * uFlow * 0.6)),
    fbm(q * uDetail * 0.8 + vec2(5.2, -t * uFlow * 0.5))
  ) - 0.5;
#endif
  float n1 = fbm(q * uDetail + w * uWarp * 2.6 + vec2(t * uFlow * 0.35, 0.0));
  float n2 = noise(q2 * uDetail * 2.2 - w * uWarp * 1.8 + 11.0);
  float inner = 1.0 - smoothstep(0.2, 0.75, r);
  float matter = mix(n1, n2, 0.25 + 0.35 * inner);

  // Bras du vortex, tordus par la matière.
  float arms = 0.5 + 0.5 * cos(uArms * angle + (matter - 0.5) * uWarp * 7.0);
  arms = pow(arms, uSharp);

  // Profil radial : dense contre la note, évanoui au bord de l'orbe.
  float falloff = 1.0 - smoothstep(0.3, 1.0, r);
  float hug = exp(-pow(max(r - uNote, 0.0) / 0.42, 2.0));
  float density = falloff * (0.25 + 0.75 * smoothstep(0.25, 0.8, matter));
  float streams = arms * falloff * smoothstep(0.2, 0.65, matter + 0.1);
  float v = (density * 0.45 + streams * 0.95 + hug * 0.25 * matter) * uBreath;

  // Cercle de sort : un anneau pointillé et un trait runique, à contresens.
  float sr = r + (matter - 0.5) * 0.04;
  float sa = a - spinA * 0.6;
  float ticks = fract(sa * 30.0 / TAU);
  float dash = smoothstep(0.0, 0.1, ticks) * (1.0 - smoothstep(0.45, 0.55, ticks));
  float runes = step(0.62, hash(vec2(floor(sa * 9.0 / TAU + 9.0), 3.0)));
  float sigil = exp(-pow((sr - 0.86) / 0.014, 2.0)) * dash
    + exp(-pow((sr - 0.78) / 0.01, 2.0)) * (0.35 + 0.65 * runes);
  sigil *= uSigil * smoothstep(0.55, 1.0, uAppear) * (1.0 - uVanish);

  // Liseré serré contre la note (à l'échelle réelle : il suit la note, pas l'orbe).
  float rimR = uNote * mix(1.2, 1.05, uVanish);
  float rim = exp(-pow((r0 - rimR) / max(0.03, uNote * 0.12), 2.0));
  rim *= uRim * (0.5 + 0.9 * n2) * uAppear;

  // Coque : le bord d'une sphère d'énergie, éclairée d'en haut à gauche.
  float limb = smoothstep(0.55, 0.93, r) * (1.0 - smoothstep(0.93, 1.0, r));
  float lit = 0.55 + 0.45 * dot(normalize(p + 0.0001), vec2(-0.6, 0.8));
  float shell = uShell * limb * limb * lit * (0.7 + 0.6 * matter);
  // Halo diffus au-delà de l'orbe, qui s'éteint avant le bord du canvas.
  float halo = uGlow * exp(-pow(max(r - 0.55, 0.0) / 0.3, 2.0)) * (1.0 - smoothstep(0.95, 1.22, r0));

  // Couleur de la lumière émise, de l'ombre violette aux crêtes pâles.
  vec3 col = mix(uDeep, uMid, smoothstep(0.12, 0.5, v));
  col = mix(col, uLight, smoothstep(0.55, 1.15, v));
  float flash = 1.0 + 2.5 * uVanish * (1.0 - uVanish);
  vec3 light = (col * v * uIntensity + uMid * shell + uDeep * halo * uBreath) * flash
    + uLight * (rim + sigil);

  // Voile sombre entre les bras : de la profondeur, et le violet tranche sur le manche.
  float veil = uVeil * pow(falloff, 0.8) * (0.55 + 0.45 * (1.0 - arms)) * smoothstep(0.0, 0.6, uAppear);
  veil *= 1.0 - uVanish;

  // La note reste nette : rien ne déborde sur elle.
  float clear = smoothstep(uNote * 0.92, uNote * 1.06, r0);
  light *= clear;
  veil *= clear;

  float lum = dot(light, vec3(0.2126, 0.7152, 0.0722));
  float alpha = clamp(veil + lum * 0.7, 0.0, 1.0);
  vec3 rgb = uVeilColor * veil + light;

  // Grain : la même morsure que sur les canvas d'effets, épargnant les blancs.
  if (uGrain.x > 0.0) {
    float g = hash(floor(gl_FragCoord.xy / uGrain.y) + uGrainOffset);
    g *= g;
    float shown = lum / max(alpha, 0.001);
    float keep = uGrain.z >= 1.0
      ? 1.0
      : 1.0 - smoothstep(uGrain.z - uGrain.w, uGrain.z + uGrain.w + 0.0001, shown);
    float bite = 1.0 - uGrain.x * g * keep;
    rgb *= bite;
    alpha *= bite;
  }

  // Le manche sous l'orbe, happé par le tourbillon. Au bord de l'orbe, la
  // déformation s'annule : l'image rejoint le vrai manche sans couture.
  if (uHasBack > 0.5 && uLens > 0.0) {
    float pull = pow(max(0.0, 1.0 - r), 2.0);
    float bend = uLens * pull * (2.2 + 0.35 * sin(t * 1.7) + extra * 0.3)
      + uLens * (n1 - 0.5) * 0.5 * pull;
    vec2 src = rot(bend) * p * (1.0 + 0.3 * uLens * pull) * scale;
    vec2 uv = clamp((src * uR + 0.5 * uRes) / uRes, 0.0, 1.0);
    vec4 back = texture2D(uBack, uv);
    float m = 1.0 - smoothstep(0.96, 1.0, r);
    rgb += back.rgb * m * (1.0 - alpha);
    alpha += back.a * m * (1.0 - alpha);
  }

  gl_FragColor = vec4(rgb, alpha);
}
`
}

export const PARTICLE_VERTEX = /* glsl */ `
precision highp float;
attribute vec2 aIndex;
uniform vec2 uRes;
uniform float uR;
uniform float uTime;
uniform float uNote;
uniform float uCount;
uniform float uSamples;
uniform float uSpeed;
uniform float uSize;
uniform float uTrail;
uniform float uInflow;
uniform float uTilt;
uniform float uSpin;
uniform float uAppear;
uniform float uVanish;
varying float vAlpha;
varying float vHeat;

const float TAU = 6.2831853;

float h(float n) {
  return fract(sin(n) * 43758.5453);
}

void main() {
  float id = aIndex.x;
  float k = aIndex.y;
  vAlpha = 0.0;
  vHeat = 0.0;
  if (id >= uCount) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    gl_PointSize = 0.0;
    return;
  }
  float h1 = h(id * 12.9898 + 1.0);
  float h2 = h(id * 78.233 + 2.0);
  float h3 = h(id * 37.719 + 3.0);
  float h4 = h(id * 91.17 + 4.0);
  float h5 = h(id * 53.31 + 5.0);
  // Les particules suivent le sens du vortex.
  float dir = uSpin >= 0.0 ? -1.0 : 1.0;
  // Chaque point de la traînée est la particule un peu plus tôt.
  float tt = uTime - k * uTrail * 0.045;
  float period = mix(1.3, 2.4, h2) / max(uSpeed, 0.05);
  float cycle = tt / period + h3;
  float u = fract(cycle);
  float a0 = h(id * 7.13 + floor(cycle) * 3.71) * TAU;

  vec2 pos;
  float depth = 0.0;
  float fade;
  if (h1 < uInflow) {
    // Aspirée : la spirale se resserre et accélère vers la note.
    float rad = mix(1.08, uNote * 1.12, pow(u, 1.25));
    float ang = a0 + dir * TAU * (0.5 * u + 0.95 * u * u) * mix(0.8, 1.3, h4);
    pos = vec2(cos(ang), sin(ang)) * rad;
    fade = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.82, 1.0, u));
    vHeat = u;
  } else {
    // En orbite sur un plan incliné : l'orbe prend du volume.
    float rad = mix(0.55, 0.98, h4);
    float ang = a0 + dir * TAU * u * mix(0.6, 1.1, h2);
    float tilt = radians(uTilt) * mix(0.75, 1.0, h5);
    vec3 o = vec3(cos(ang) * rad, sin(ang) * rad * cos(tilt), sin(ang) * rad * sin(tilt));
    float plane = h5 * 3.14159;
    float c = cos(plane);
    float s = sin(plane);
    pos = vec2(c * o.x - s * o.y, s * o.x + c * o.y);
    depth = o.z / rad;
    fade = sin(3.14159 * u) * (0.75 + 0.25 * depth);
    // Derrière la note, la particule est cachée par elle.
    if (depth < 0.0 && length(pos) < uNote * 1.1) fade = 0.0;
    vHeat = 0.35 + 0.35 * depth;
  }

  pos *= mix(0.28, 1.0, uAppear) * (1.0 - 0.75 * uVanish);
  float tail = 1.0 - k / uSamples;
  vAlpha = fade * tail * tail * smoothstep(0.0, 0.5, uAppear) * (1.0 - uVanish)
    * smoothstep(uNote * 0.9, uNote * 1.15, length(pos));
  gl_PointSize = max(1.0, uSize * (0.4 + 0.6 * tail) * (1.0 + 0.4 * depth));
  gl_Position = vec4(pos * uR / (0.5 * uRes), 0.0, 1.0);
}
`

export const PARTICLE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform vec3 uMid;
uniform vec3 uLight;
varying float vAlpha;
varying float vHeat;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.0, 1.0, d);
  a = a * a * vAlpha;
  vec3 col = mix(uMid, uLight, (1.0 - d) * (0.45 + 0.55 * vHeat));
  gl_FragColor = vec4(col * a * 1.5, a * 0.55);
}
`
