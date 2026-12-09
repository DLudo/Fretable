/**
 * Shaders de l'orbe tourbillonnante (GLSL ES 1.00 : WebGL 1 comme WebGL 2).
 *
 * Deux passes, une seule surface :
 * - `orbFragment` peint un sort de fumée en volume. Un champ de déplacement
 *   tord d'abord toute l'orbe ; quelques pas de rayon traversent ensuite une
 *   sphère dont l'axe penche vers le joueur, et y lisent une fumée en bruit 3D,
 *   enroulée autour de la note par couches qui ne tournent pas à la même
 *   allure. La note l'éclaire de l'intérieur ; ses crêtes s'allument en
 *   filaments ; sa silhouette s'effiloche en vrilles. Sous le tout, le manche
 *   lui-même (un instantané) est happé par le tourbillon, et le grain des
 *   effets mord la fumée comme sur les canvas 2D.
 * - `PARTICLE_VERTEX` place chaque particule et chaque point de sa traînée
 *   d'après l'heure seule, dans le même volume incliné : aucune donnée par
 *   image côté JavaScript.
 *
 * Les couleurs sont émises en alpha prémultiplié, la lumière par-dessus la
 * fumée sombre : le violet s'ajoute au manche plutôt que de le recouvrir.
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

const clampInt = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(value)))

/** Le shader du vortex, à la mesure d'un palier de qualité. */
export function orbFragment(
  steps: number,
  octaves: number,
  warpOctaves: number,
  lightTap = true,
): string {
  return /* glsl */ `
#define STEPS ${clampInt(steps, 2, 16)}
#define OCTAVES ${clampInt(octaves, 1, 4)}
#define WARP_OCTAVES ${clampInt(warpOctaves, 1, 3)}
${lightTap ? '#define LIGHT_TAP 1' : ''}
${PRECISION}
uniform vec2 uRes;
uniform float uR;
uniform float uTime;
uniform float uNote;
uniform float uAppear;
uniform float uVanish;
uniform float uSpin;
uniform float uTwist;
uniform float uShear;
uniform float uTurb;
uniform float uDetail;
uniform float uFlow;
uniform float uRagged;
uniform float uDensity;
uniform float uVeil;
uniform float uWisps;
uniform float uCore;
uniform float uTilt;
uniform float uIntensity;
uniform float uRim;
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

float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  float total = 0.0;
  for (int i = 0; i < WARP_OCTAVES; i++) {
    v += a * noise2(p);
    total += a;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.31;
    a *= 0.5;
  }
  return v / total;
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  float total = 0.0;
  for (int i = 0; i < OCTAVES; i++) {
    v += a * noise3(p);
    total += a;
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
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
  float scale = mix(0.25, 1.0, uAppear) * (1.0 - 0.72 * uVanish);
  vec2 p = p0 / max(scale, 0.05);
  float r = length(p);
  float t = uTime;
  // L'apparition et l'implosion serrent le tourbillon, comme un sort qu'on referme.
  float extra = (1.0 - uAppear) * 4.0 + uVanish * 8.0;

  // Déplacement : un champ de bruit lent tord toute l'orbe, et ne se répète jamais.
  vec2 disp = vec2(
    fbm2(p * 1.4 + vec2(t * 0.23, -t * 0.17)),
    fbm2(p * 1.4 + vec2(3.1 - t * 0.19, 7.7 + t * 0.21))
  ) - 0.5;
  vec2 pw = p + disp * uTurb * 0.55;
  float rw = length(pw);

  // Silhouette déchiquetée : un rayon qui change avec la direction et le temps.
  vec2 dir = pw / max(rw, 0.0001);
  float tear = fbm2(dir * 1.6 + vec2(t * 0.31, -t * 0.12) + disp * 1.5) - 0.5;
  float env = clamp(0.8 + uRagged * tear * 0.9, 0.45, 1.06);

  // Fumée en volume : quelques pas de rayon à travers une sphère.
  vec3 acc = vec3(0.0);
  float T = 1.0;
  float zmax = sqrt(max(0.0, 1.21 - rw * rw));
  if (zmax > 0.0) {
    float dz = 2.0 * zmax / float(STEPS);
    // Départ légèrement décalé d'un pixel à l'autre : peu de pas, sans strates.
    float jitter = 0.5 + (hash(gl_FragCoord.xy) - 0.5) * 0.6;
    float ct = cos(uTilt);
    float st = sin(uTilt);
    for (int i = 0; i < STEPS; i++) {
      float z = zmax - (float(i) + jitter) * dz;
      // Repère du tourbillon : son axe penche vers le joueur.
      vec3 Q = vec3(pw.x, ct * pw.y - st * z, st * pw.y + ct * z);
      float rho = length(Q.xy);
      // Rotation d'ensemble, torsion vers la note, et des couches qui glissent
      // l'une sur l'autre puis se ressaisissent (sans s'enrouler sans fin).
      float swirl = uSpin * TAU * t
        + (uTwist + extra) * pow(max(0.0, 1.0 - rho), 2.0)
        + uShear * 0.8 * sin(t * 0.83 + rho * 4.0 + Q.z * 2.0);
      vec2 xy = rot(swirl) * Q.xy;
      vec3 S = vec3(xy * uDetail, Q.z * uDetail * 1.4 + t * uFlow * 0.45);
      float n = fbm3(S + vec3(disp * uTurb * 1.2, 0.0));
      // Enveloppe : un tore épais, aplati le long de l'axe, serré contre la note.
      float e = length(vec2(rho, Q.z * 1.7));
      float inside = smoothstep(env, env * 0.5, e) * smoothstep(uNote * 0.9, uNote * 2.4, rho);
      float d = clamp((n - mix(0.62, 0.4, inside)) * 3.4, 0.0, 1.0) * inside;
      if (d > 0.001) {
        // La note éclaire la fumée de l'intérieur ; devant, elle est plus claire.
        float lit = uCore * 1.25 * exp(-max(length(Q) - uNote * 1.1, 0.0) * 3.8) + 0.05;
#ifdef LIGHT_TAP
        // Ombre propre : la fumée plus dense du côté de la note fait écran ; les
        // volutes s'éclairent sur leur face tournée vers elle, et se creusent.
        vec3 toCore = -normalize(vec3(xy, Q.z) + 0.0001) * 0.3 * uDetail;
        float shade = clamp(0.55 + (n - fbm3(S + toCore + vec3(disp * uTurb * 1.2, 0.0))) * 3.5, 0.12, 1.0);
        lit *= shade;
#endif
        float front = 0.5 + 0.5 * z / 1.1;
        // Crêtes de la fumée : des filaments lumineux.
        float ridge = pow(1.0 - abs(2.0 * n - 1.0), 8.0);
        vec3 c = mix(uVeilColor, uDeep, smoothstep(0.0, 0.35, lit) * (0.6 + 0.4 * front));
        c = mix(c, uMid, smoothstep(0.25, 0.9, lit));
        c = mix(c, uLight, smoothstep(1.0, 2.0, lit + ridge * 0.6));
        float a = 1.0 - exp(-d * uDensity * 9.0 * dz);
        vec3 emit = c * (0.3 + 0.75 * lit) * uIntensity + uLight * ridge * uWisps * (0.3 + lit);
        acc += T * a * emit;
        T *= 1.0 - a;
        if (T < 0.03) break;
      }
    }
  }
  float smoke = 1.0 - T;

  // Liseré serré contre la note, qui vacille (à l'échelle réelle : il suit la note).
  float rimR = uNote * mix(1.2, 1.05, uVanish);
  float rim = exp(-pow((r0 - rimR) / max(0.03, uNote * 0.14), 2.0));
  rim *= uRim * (0.4 + 1.2 * fbm2(dir * 3.0 + vec2(t * 1.5, -t))) * uAppear;

  // Halo diffus qui épouse la silhouette.
  float halo = uGlow * exp(-pow(max(rw - env * 0.75, 0.0) / 0.28, 2.0));

  // Cercle de sort, brisé, à contresens.
  float sa = atan(p.y, p.x) - uSpin * TAU * t * 0.6;
  float ticks = fract(sa * 30.0 / TAU);
  float dash = smoothstep(0.0, 0.1, ticks) * (1.0 - smoothstep(0.45, 0.55, ticks));
  float broken = step(0.42, noise2(vec2(sa * 2.5, t * 0.6)));
  float sigil = exp(-pow((rw - 0.9) / 0.014, 2.0)) * dash * broken;
  sigil *= uSigil * smoothstep(0.55, 1.0, uAppear) * (1.0 - uVanish);

  float flash = 1.0 + 2.5 * uVanish * (1.0 - uVanish);
  vec3 light = (acc * uBreath + uDeep * halo * uBreath) * flash + uLight * (rim + sigil);

  // La note reste nette ; rien n'est tranché au bord du canvas.
  float keep = smoothstep(uNote * 0.92, uNote * 1.06, r0) * (1.0 - smoothstep(1.1, 1.24, r0));
  light *= keep;
  float lum = dot(light, vec3(0.2126, 0.7152, 0.0722));
  float alpha = clamp(smoke * uVeil * keep + lum * 0.5, 0.0, 1.0);
  vec3 rgb = light;

  // Grain : la même morsure que sur les canvas d'effets, épargnant les blancs.
  if (uGrain.x > 0.0) {
    float g = hash(floor(gl_FragCoord.xy / uGrain.y) + uGrainOffset);
    g *= g;
    float shown = lum / max(alpha, 0.001);
    float spare = uGrain.z >= 1.0
      ? 1.0
      : 1.0 - smoothstep(uGrain.z - uGrain.w, uGrain.z + uGrain.w + 0.0001, shown);
    float bite = 1.0 - uGrain.x * g * spare;
    rgb *= bite;
    alpha *= bite;
  }

  // Le manche sous l'orbe, happé par le tourbillon et secoué par le même
  // déplacement. Au bord de l'orbe, la déformation s'annule : l'image rejoint
  // le vrai manche sans couture.
  if (uHasBack > 0.5 && uLens > 0.0) {
    float pull = pow(max(0.0, 1.0 - r), 2.0);
    float bend = uLens * pull * (2.0 + 0.6 * sin(t * 1.3 + r * 5.0) + extra * 0.3);
    vec2 src = rot(bend) * (p + disp * uLens * 0.6 * pull) * (1.0 + 0.3 * uLens * pull) * scale;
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
// Particule, segment de sa traînée (0 : celui de la tête), coin du ruban (0 à 5).
attribute vec3 aIndex;
uniform vec2 uRes;
uniform float uR;
uniform float uTime;
uniform float uNote;
uniform float uCount;
uniform float uSamples;
uniform float uSpeed;
uniform float uSize;
uniform float uLag;
uniform float uInflow;
uniform float uEjecta;
uniform float uChaos;
uniform float uTilt;
uniform float uSpin;
uniform float uAppear;
uniform float uVanish;
varying float vAlpha;
varying float vHeat;
varying float vSoft;
varying float vSide;

const float TAU = 6.2831853;

float h(float n) {
  return fract(sin(n) * 43758.5453);
}

/**
 * Où est la particule à l'instant tt : position à l'écran (rayons d'orbe),
 * profondeur, opacité et chaleur. Les hasards de la particule arrivent en
 * deux paquets (ha, hb).
 */
void spot(float id, float tt, vec4 ha, vec3 hb, out vec2 pos, out float depth, out float fade, out float heat) {
  // Les particules suivent le sens du tourbillon.
  float dir = uSpin >= 0.0 ? -1.0 : 1.0;
  float pace = uSpeed * mix(0.7, 1.35, hb.y);
  float period = mix(1.4, 2.6, ha.y) / max(pace, 0.05);
  float cycle = tt / period + ha.z;
  float u = fract(cycle);
  float lap = floor(cycle);
  float a0 = h(id * 7.13 + lap * 3.71) * TAU;
  float seed = h(id * 3.3 + lap * 1.9);
  // Désordre : écarts et à-coups propres à chaque particule, jamais à l'unisson.
  float wob = uChaos * (0.6 * sin(tt * (2.1 + 3.0 * ha.w) + hb.x * TAU)
    + 0.4 * sin(tt * (5.3 + 4.0 * ha.y) + ha.x * 9.0));
  float jerk = uChaos * 0.7 * sin(tt * (1.2 + 1.8 * hb.x) + seed * TAU);

  vec3 Q;
  if (ha.x < uInflow) {
    // Aspirée : la spirale se resserre et accélère vers la note, en zigzaguant.
    float rad = mix(1.05, uNote * 1.15, pow(u, 1.2)) * (1.0 + 0.16 * wob);
    float ang = a0 + dir * TAU * (0.45 * u + 0.9 * u * u) * mix(0.8, 1.3, ha.w) + jerk * 0.6;
    Q = vec3(cos(ang) * rad, sin(ang) * rad, (hb.x - 0.5) * 0.5 * (1.0 - u) + 0.08 * wob);
    fade = smoothstep(0.0, 0.18, u) * (1.0 - smoothstep(0.82, 1.0, u));
    heat = u;
  } else if (ha.x < uInflow + uEjecta) {
    // Crachée par la note : elle s'échappe en vrille, ralentit et s'éteint.
    float spread = 1.0 - pow(1.0 - u, 2.2);
    float rad = mix(uNote * 1.25, 1.12 + 0.15 * ha.w, spread) * (1.0 + 0.1 * wob);
    float ang = a0 + dir * (1.8 * spread + 0.9 * jerk * spread) * mix(0.6, 1.2, ha.y);
    Q = vec3(cos(ang) * rad, sin(ang) * rad, (hb.y - 0.5) * 0.9 * spread);
    fade = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.55, 1.0, u));
    heat = 1.0 - 0.8 * u;
  } else {
    // En orbite irrégulière, sur des plans qui chavirent.
    float rad = mix(0.5, 0.98, ha.w) * (1.0 + 0.2 * wob);
    float ang = a0 + dir * TAU * u * mix(0.55, 1.05, ha.y) + jerk;
    float inc = (hb.x - 0.5) * 1.6 + 0.3 * wob;
    Q = vec3(cos(ang) * rad, sin(ang) * rad * cos(inc), sin(ang) * rad * sin(inc));
    fade = sin(3.14159 * u);
    heat = 0.4;
  }

  // Frémissement : de petits crochets rapides, qui rendent les traînées irrégulières.
  Q += uChaos * vec3(
    0.032 * sin(tt * (19.0 + 9.0 * ha.y) + hb.x * 40.0) + 0.018 * sin(tt * (31.0 + 7.0 * hb.y) + ha.w * 17.0),
    0.032 * cos(tt * (17.0 + 8.0 * hb.x) + ha.y * 30.0) + 0.018 * cos(tt * (29.0 + 6.0 * ha.w) + hb.y * 23.0),
    0.03 * sin(tt * (13.0 + 5.0 * ha.z) + hb.z * 11.0)
  );

  // Du repère du tourbillon à l'écran : l'axe penche vers le joueur.
  float ct = cos(uTilt);
  float st = sin(uTilt);
  vec3 P = vec3(Q.x, ct * Q.y + st * Q.z, ct * Q.z - st * Q.y);
  depth = clamp(P.z, -1.0, 1.0);
  pos = P.xy * mix(0.25, 1.0, uAppear) * (1.0 - 0.75 * uVanish);
  // Derrière la note, la particule est cachée par elle.
  if (depth < 0.0 && length(pos) < uNote * 1.1) fade = 0.0;
  fade *= smoothstep(uNote * 0.9, uNote * 1.15, length(pos));
}

void main() {
  float id = aIndex.x;
  float k = aIndex.y;
  float corner = aIndex.z;
  vAlpha = 0.0;
  vHeat = 0.0;
  vSoft = 0.0;
  vSide = 0.0;
  if (id >= uCount) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  vec4 ha = vec4(h(id * 12.9898 + 1.0), h(id * 78.233 + 2.0), h(id * 37.719 + 3.0), h(id * 91.17 + 4.0));
  vec3 hb = vec3(h(id * 53.31 + 5.0), h(id * 27.43 + 6.0), h(id * 61.97 + 7.0));

  // Un segment de ruban relie deux instants de la course : la traînée suit la
  // trajectoire, ses à-coups compris, au lieu d'un trait droit.
  vec2 a;
  vec2 b;
  float depthA;
  float depthB;
  float fadeA;
  float fadeB;
  float heatA;
  float heatB;
  spot(id, uTime - k * uLag, ha, hb, a, depthA, fadeA, heatA);
  spot(id, uTime - (k + 1.0) * uLag, ha, hb, b, depthB, fadeB, heatB);
  a *= uR;
  b *= uR;

  float far = (corner == 2.0 || corner == 3.0 || corner == 5.0) ? 1.0 : 0.0;
  float side = (corner == 1.0 || corner == 4.0 || corner == 5.0) ? 1.0 : -1.0;
  vec2 along = b - a;
  float len = length(along);
  vec2 tangent = len > 0.001 ? along / len : vec2(1.0, 0.0);
  vec2 normal = vec2(-tangent.y, tangent.x);

  // Quelques grosses braises floues parmi les étincelles ; la traînée s'affine.
  float big = hb.z * hb.z;
  float segments = max(1.0, uSamples - 1.0);
  float kk = k + far;
  float taper = 1.0 - kk / segments;
  float depth = mix(depthA, depthB, far);
  // La traînée s'effile jusqu'à rien : pas de bout coupé net.
  float width = 0.5 * uSize * mix(0.6, 1.8, big) * (0.04 + 0.96 * taper) * (1.0 + 0.35 * depth);
  vec2 at = mix(a, b, far);
  // La tête déborde un peu vers l'avant : une étincelle ronde, pas un trait coupé.
  if (k == 0.0 && far == 0.0) at -= tangent * width;
  at += normal * side * max(0.35, width);

  float flick = 0.7 + 0.3 * sin(uTime * (9.0 + 14.0 * hb.z) + ha.z * TAU);
  vAlpha = mix(fadeA, fadeB, far) * pow(taper, 1.6) * flick * (1.0 - 0.55 * big)
    * smoothstep(0.0, 0.5, uAppear) * (1.0 - uVanish);
  vHeat = mix(heatA, heatB, far) * (0.75 + 0.25 * depth);
  vSoft = big;
  vSide = side;
  gl_Position = vec4(at / (0.5 * uRes), 0.0, 1.0);
}
`

export const PARTICLE_FRAGMENT = /* glsl */ `
${PRECISION}
uniform vec3 uMid;
uniform vec3 uLight;
varying float vAlpha;
varying float vHeat;
varying float vSoft;
varying float vSide;

void main() {
  float x = abs(vSide);
  float a = 1.0 - smoothstep(0.0, 1.0, x);
  // Étincelle : cœur vif ; braise floue : ruban doux.
  a = mix(a * a, a, vSoft) * vAlpha;
  vec3 col = mix(uMid, uLight, (1.0 - x) * (0.35 + 0.65 * vHeat));
  gl_FragColor = vec4(col * a * 1.5, a * 0.5);
}
`
