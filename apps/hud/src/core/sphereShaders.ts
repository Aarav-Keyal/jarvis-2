/**
 * Custom GLSL shaders for J.A.R.V.I.S. 2.0 (Mark III Ultra) 10-Layer Cinema Sphere:
 * 1) Domain-warped 4-octave liquid solar plasma nucleus
 * 2) Refractive dual-Fresnel holographic glass containment shell with RGB chromatic dispersion
 * 3) Sculpted 3D arc ribbons with brushed concentric holographic scanline micro-texture
 * 4) 9,000 GPU-accelerated deep parallax stardust particles with depth bokeh softening
 */

const SIMPLEX_NOISE_3D = /* glsl */ `
vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}
vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * snoise(p);
    p = p * 2.05 + vec3(1.7, 9.2, 4.3);
    a *= 0.5;
  }
  return v;
}
`;

export const SOLAR_PLASMA_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uBass;

varying vec3 vNormal;
varying vec3 vPos;
varying vec3 vViewDir;

${SIMPLEX_NOISE_3D}

void main() {
  vNormal = normalize(normalMatrix * normal);
  float n = fbm(normal * 2.8 + vec3(uTime * 0.5, -uTime * 0.4, uTime * 0.32));
  float amp = 0.044 + uEnergy * 0.055 + uBass * 0.07;
  vec3 displaced = position + normal * (n * amp);
  vPos = displaced;
  vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const SOLAR_PLASMA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uMid;
uniform float uDim;
uniform vec3 uColorDeep;
uniform vec3 uColorPrimary;
uniform vec3 uColorBright;
uniform vec3 uColorHot;

varying vec3 vNormal;
varying vec3 vPos;
varying vec3 vViewDir;

${SIMPLEX_NOISE_3D}

void main() {
  float t = uTime * (0.55 + uMid * 0.45);
  // Double domain-warped FBM for true liquid solar plasma convection cells
  vec3 warp = vec3(
    fbm(vPos * 2.4 + vec3(t, -t * 0.65, t * 0.4)),
    fbm(vPos * 2.4 + vec3(-t * 0.5, t * 0.8, 3.1)),
    fbm(vPos * 2.4 + vec3(0.0, t * 0.55, -t * 0.7))
  );
  float boiling = fbm(vPos * 4.6 + warp * 1.45 - vec3(t * 0.6, 0.0, t * 0.4));

  float heat = clamp(0.38 + boiling * 0.58 + uEnergy * 0.18, 0.0, 1.0);

  vec3 col = mix(uColorDeep, uColorPrimary, smoothstep(0.08, 0.44, heat));
  col = mix(col, uColorBright, smoothstep(0.42, 0.76, heat));
  col = mix(col, uColorHot, smoothstep(0.80, 0.99, heat));

  float ndotv = max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
  float fresnel = pow(1.0 - ndotv, 2.4);
  col += uColorPrimary * fresnel * (0.62 + uEnergy * 0.52);

  float intensity = (0.84 + uEnergy * 0.30) * uDim;
  gl_FragColor = vec4(col * intensity, 1.0);
}
`;

export const GLASS_CONTAINMENT_VERTEX_SHADER = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  vNormal = normalize(normalMatrix * normal);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const GLASS_CONTAINMENT_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uDim;
uniform float uChromaticPulse;
uniform vec3 uColorRim;
uniform vec3 uColorBright;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  float ndotv = abs(dot(normalize(vNormal), normalize(vViewDir)));
  float fresnelOuter = pow(clamp(1.0 - ndotv, 0.0, 1.0), 3.1);
  float fresnelInner = pow(clamp(1.0 - ndotv, 0.0, 1.0), 1.6) * 0.25;

  // Subtle holographic optical scanline & chromatic grazing dispersion
  float scan = 0.92 + 0.08 * sin(vLocalPos.y * 55.0 - uTime * 2.8);
  vec3 disp = vec3(
    fresnelOuter * (1.0 + 0.14 + uChromaticPulse * 0.5),
    fresnelOuter,
    fresnelOuter * (1.0 - 0.12 + uChromaticPulse * 0.35)
  );

  vec3 col = mix(uColorRim, uColorBright, 0.38) * disp + uColorRim * fresnelInner;
  col *= scan;

  float alpha = clamp((fresnelOuter * 0.58 + fresnelInner) * (0.72 + uEnergy * 0.28) * uDim, 0.0, 0.78);
  gl_FragColor = vec4(col * (0.95 + uEnergy * 0.45), alpha);
}
`;

export const ARC_RIBBON_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const ARC_RIBBON_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uDim;
uniform vec3 uColorPrimary;
uniform vec3 uColorBright;
uniform vec3 uColorHot;

varying vec2 vUv;

void main() {
  float tailFade = pow(smoothstep(0.0, 0.78, vUv.x), 1.45);
  float headTip = smoothstep(1.0, 0.94, vUv.x);
  float ribbonFade = tailFade * headTip;

  float tubeEdge = sin(vUv.y * 3.14159265);
  float edgeGlow = pow(max(tubeEdge, 0.0), 0.72);

  // Brushed holographic scanline micro-texture across the ribbon surface
  float scanMicro = 0.84 + 0.16 * sin(vUv.y * 42.0 + vUv.x * 18.0 - uTime * 3.5);

  vec3 col = mix(uColorPrimary, uColorBright, smoothstep(0.22, 0.72, vUv.x));
  col = mix(col, uColorHot, smoothstep(0.74, 0.96, vUv.x));
  col *= scanMicro;

  float alpha = ribbonFade * edgeGlow * (0.68 + uEnergy * 0.28) * uDim;
  gl_FragColor = vec4(col * (1.10 + uEnergy * 0.38), alpha);
}
`;

export const STARDUST_VERTEX_SHADER = /* glsl */ `
attribute vec4 aSeed;     // x: radius, y: angle, z: orbitSpeed, w: baseSize
attribute float aColorMix;

uniform float uTime;
uniform float uEnergy;
uniform float uPull;
uniform float uDim;
uniform float uPixelRatio;
uniform vec3 uColorDeep;
uniform vec3 uColorPrimary;
uniform vec3 uColorBright;
uniform vec3 uColorHot;

varying vec3 vColor;
varying float vAlpha;
varying float vBokeh;

void main() {
  float angle = uTime * aSeed.z;
  float c = cos(angle);
  float s = sin(angle);

  vec3 pos = position;
  pos.xz = mat2(c, -s, s, c) * pos.xz;
  pos.y += sin(uTime * 1.2 + aSeed.y * 3.0) * 0.08;

  float radialMod = 1.0 + uEnergy * 0.08 - uPull * 0.10;
  pos *= radialMod;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  float dist = max(-mvPos.z, 1.0);
  // Closer particles soften slightly (depth bokeh), distant stars remain pinpoint crisp
  vBokeh = clamp((9.2 - dist) / 5.5, 0.0, 1.0);

  float twinkle = 0.52 + 0.48 * sin(uTime * 4.1 + aSeed.y * 11.0);
  gl_PointSize = clamp(
    aSeed.w * uPixelRatio * (18.5 / dist) * (0.85 + uEnergy * 0.35 + vBokeh * 0.28),
    1.2,
    26.0
  );

  vec3 c0 = mix(uColorDeep, uColorPrimary, clamp(aColorMix * 2.0, 0.0, 1.0));
  vec3 c1 = mix(uColorBright, uColorHot, clamp((aColorMix - 0.5) * 2.0, 0.0, 1.0));
  vColor = mix(c0, c1, step(0.42, aColorMix));

  vAlpha = twinkle * (0.50 + uEnergy * 0.35) * mix(0.45, 1.0, uDim);
}
`;

export const STARDUST_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vBokeh;

void main() {
  float d = length(gl_PointCoord - vec2(0.5));
  if (d > 0.5) discard;
  float sharpness = mix(2.4, 1.35, vBokeh);
  float soft = pow(1.0 - d * 2.0, sharpness);
  gl_FragColor = vec4(vColor, soft * vAlpha);
}
`;
