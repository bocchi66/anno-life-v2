"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/providers";

/**
 * Glass light/dark switch ported from `doc/button.html`.
 * A WebGL canvas renders strictly inside the Appearance card (no document-level
 * portal) so the rest of the Settings page preserves the app's --bg canvas.
 */
const FRAGMENT_SHADER = `
precision highp float;

uniform vec2  uOrigin;
uniform float uDpr;
uniform float uS;
uniform vec2  uTrackH;
uniform float uTrackR;
uniform vec2  uKnobC;
uniform vec2  uKnobH;
uniform float uKnobR;
uniform float uTheme;
uniform float uTheta;
uniform vec2  uL;
uniform float uEnergy;
uniform vec3  uLB;
uniform vec3  uLD;
uniform float uPitch;
uniform float uTime;
uniform int   uN;
uniform vec4  uPix[64];

#define PI 3.14159265359

float px;

float sdRBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
vec2 nRBox(vec2 p, vec2 b, float r) {
  vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  vec2 w = abs(p) - b + r;
  vec2 g = (w.x > 0.0 && w.y > 0.0) ? normalize(w) : (w.x > w.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  return g * s;
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 glow(vec3 col, float g) {
  vec3 tgt = mix(uLB, uLD, smoothstep(0.12, 0.72, luma(col)));
  return mix(col, tgt, 1.0 - exp(-g));
}

float angMask(vec2 q, float sigma) {
  float d = mod(atan(q.y, q.x) - uTheta + PI, 2.0 * PI) - PI;
  return exp(-d * d / (sigma * sigma));
}

vec3 scene(vec2 p, float blur) {
  float w = px + blur;
  // Base background matches the Apple HIG surface-card tokens (#1c1c1e / #ffffff)
  // so the card matches the rest of the app cleanly; only the switch's glow tints around the knob.
  vec3 col = mix(vec3(0.1098, 0.1098, 0.1176), vec3(1.0, 1.0, 1.0), uTheme);

  float sdT = sdRBox(p, uTrackH, uTrackR);
  float inT = smoothstep(w, -w, sdT);
  vec3 tc = mix(vec3(0.052, 0.058, 0.080), vec3(0.835, 0.848, 0.872), uTheme);
  float ish = smoothstep(-13.0, 1.0, sdRBox(p - vec2(0.0, -4.0), uTrackH, uTrackR));
  tc *= 1.0 - mix(0.55, 0.14, uTheme) * ish;

  vec2 g = p / uPitch;
  vec2 f = (g - floor(g + 0.5)) * uPitch;
  float dm = smoothstep(w, -w, length(f) - 0.8) / (1.0 + blur * 0.7);
  dm *= smoothstep(-4.0, -7.0, sdT);
  tc = mix(tc, mix(vec3(0.115, 0.13, 0.175), vec3(0.73, 0.75, 0.79), uTheme), dm);
  col = mix(col, tc, inT);

  float rimL = 1.0 - smoothstep(0.0, w + 0.6, abs(sdT + 0.2));
  col = mix(col, mix(vec3(0.13, 0.14, 0.19), vec3(0.76, 0.78, 0.81), uTheme), rimL * 0.7);
  float lip = (1.0 - smoothstep(0.0, 3.0 + w, sdT)) * smoothstep(-w, 0.5, sdT) * smoothstep(0.0, -20.0, p.y);
  col = mix(col, vec3(1.0), lip * mix(0.03, 0.55, uTheme));

  float sk = sdRBox(p - uKnobC - vec2(0.0, -5.0), uKnobH, uKnobR);
  col *= 1.0 - (1.0 - smoothstep(-10.0, 18.0, sk)) * mix(0.6, 0.2, uTheme);

  vec2 lq = p - uL;
  float r = length(lq);
  vec2 dir = vec2(cos(uTheta), sin(uTheta));
  float fwd = 0.5 + 0.5 * dot(normalize(lq + dir * 10.0), dir);
  float spill = 0.42 * exp(-r / 32.0) + 0.30 / (1.0 + r * r / (95.0 * 95.0));
  float wash = (0.75 * exp(-r / 46.0) + 0.3 * exp(-r / 120.0)) * inT;
  float dg = dm * inT * 2.2 * exp(-r / 70.0);
  col = glow(col, uEnergy * ((spill + wash) * (0.35 + 0.65 * fwd) + dg));

  vec2 kq = p - uKnobC;
  if (dot(kq, kq) < 95.0 * 95.0) {
    float cs = 0.0, hs = 0.0;
    vec3 cc = vec3(0.0), hc = vec3(0.0);
    for (int i = 0; i < 64; i++) {
      if (i >= uN) break;
      vec4 P = uPix[i];
      float h = 2.05 * P.w;
      float d = sdRBox(kq - P.xy, vec2(h), min(0.9, h));
      float cov = smoothstep(w, -w, d) * min(1.0, h * h / ((h + blur * 0.5) * (h + blur * 0.5)));
      vec3 pc = mix(vec3(0.80, 0.87, 1.0), vec3(0.98, 0.42, 0.0), P.z);
      float hl = exp(-max(d, 0.0) * 0.42) * P.w;
      cs += cov; cc += cov * pc;
      hs += hl;  hc += hl * pc;
    }
    if (cs > 0.0) col = mix(col, cc / cs, min(cs, 1.0));
    if (hs > 0.0) col = mix(col, hc / hs, (1.0 - exp(-hs * 0.16)) * mix(0.7, 0.2, uTheme));
  }
  return col;
}

void main() {
  float k = uDpr * uS;
  px = 1.0 / k;
  vec2 p = (gl_FragCoord.xy - uOrigin) / k;
  vec2 q = p - uKnobC;
  float sdK = sdRBox(q, uKnobH, uKnobR);
  float aK = smoothstep(px, -px, sdK);

  vec3 outC = vec3(0.0), inC = vec3(0.0);
  if (aK < 1.0) outC = scene(p, 0.0);

  if (aK > 0.0) {
    float d = max(-sdK, 0.0);
    vec2 n = nRBox(q, uKnobH, uKnobR);
    float x = clamp(d / 21.0, 0.0, 1.0);
    float bend = (1.0 - x) * (1.0 - x);
    vec2 jit = (hash22(floor(gl_FragCoord.xy)) - 0.5) * 1.1;
    float blur = 0.55 + 3.4 * bend;
    vec2 base = uKnobC + q * 0.93 + jit;
    vec2 off = n * bend * 17.0;
    inC.r = scene(base + off * 0.84, blur).r;
    inC.g = scene(base + off,        blur).g;
    inC.b = scene(base + off * 1.18, blur).b;

    inC = mix(inC, mix(vec3(0.46, 0.52, 0.64), vec3(1.0), uTheme), mix(0.07, 0.04, uTheme) + 0.15 * bend);

    float mIn = angMask(q, 0.78);
    float gin = 1.6 * exp(-d / 9.0) * mIn + mix(0.5, 0.32, uTheme) * exp(-length(p - uL) / 38.0) + 0.25 * bend * angMask(q, 1.6);
    inC = glow(inC, uEnergy * gin);

    vec2 ld = normalize(vec2(-0.55, 0.85));
    float spec = pow(max(dot(n, ld), 0.0), 3.0);
    float spec2 = pow(max(dot(n, -ld), 0.0), 4.0);
    float rimBand = 1.0 - smoothstep(0.0, 1.6 + px, d);
    float edgeDark = smoothstep(0.5, 3.0, d) * (1.0 - smoothstep(3.0, 11.0, d));
    inC *= 1.0 - edgeDark * mix(0.10, 0.17, uTheme) * (1.0 - spec);
    inC += vec3(1.0) * bend * spec * mix(0.10, 0.06, uTheme);
    inC = mix(inC, vec3(1.0), rimBand * (0.16 + 0.6 * spec + 0.18 * spec2));
    inC = glow(inC, uEnergy * rimBand * mIn * 3.0);
  }

  vec3 col = mix(outC, inC, aK);

  float sb = sdK - 2.4;
  float core = exp(-sb * sb / 1.3) * angMask(q, 0.5);
  float halo = exp(-abs(sb) / 7.0) * angMask(q, 0.95);
  col = glow(col, uEnergy * (core * 6.0 + halo * 0.9));
  col = mix(col, vec3(1.0, 0.985, 0.965), core * 0.72);

  col += (hash12(gl_FragCoord.xy + fract(uTime) * 97.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

const TRACK_W = 214;
const TRACK_H = 104;
const TRACK_R = 34;
const KNOB = 88;
const KNOB_R = 26;
const PAD = 8;
const TRAVEL = TRACK_W - 2 * PAD - KNOB;
const PITCH = 5;
const HALF_T = TRAVEL / 2;
const WALL = TRACK_W / 2 - PAD;
const MAXD = 0.42;

const MOON = [
  "...##......",
  "..###...*..",
  ".###.......",
  ".###.......",
  "####...*...",
  "####.......",
  "#####......",
  ".#######...",
  ".#########.",
  "..#######..",
  "....###....",
];
const SUN = [
  ".....#.....",
  ".#...#...#.",
  "..#.....#..",
  "....###....",
  "...#####...",
  "##.#####.##",
  "...#####...",
  "....###....",
  "..#.....#..",
  ".#...#...#.",
  ".....#.....",
];

interface Pixel {
  mx: number;
  my: number;
  sx: number;
  sy: number;
  star: boolean;
  ray: boolean;
  delay: number;
  swirl: number;
  puff: number;
  k: number;
  z: number;
  ph: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  e: number;
}

function parse(rows: string[]) {
  const out: Array<{ x: number; y: number; star: boolean }> = [];
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== ".") out.push({ x: (x - 5) * PITCH, y: (5 - y) * PITCH, star: ch === "*" });
    }),
  );
  return out;
}

export function GlassThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const captionRef = useRef<HTMLParagraphElement | null>(null);
  const modeRef = useRef<HTMLSpanElement | null>(null);
  const setThemeRef = useRef(setTheme);
  setThemeRef.current = setTheme;
  const stateRef = useRef<{ p: number; v: number; target: number; dragging: boolean } | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep the knob in sync when the theme is changed elsewhere (e.g. sidebar).
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    st.target = theme === "light" ? 1 : 0;
    if (modeRef.current) modeRef.current.textContent = theme === "light" ? "DAY" : "NIGHT";
    wakeRef.current?.();
  }, [theme]);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    const box = boxRef.current;
    const sw = buttonRef.current;
    const cap = captionRef.current;
    const modeEl = modeRef.current;
    if (!canvas || !box || !sw || !cap || !modeEl) return;

    const gl = canvas.getContext("webgl", {
      antialias: false,
      alpha: false,
      powerPreference: "default",
    });
    if (!gl) {
      setFailed(true);
      return;
    }

    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ang = (p: { x: number; y: number }) => Math.atan2(p.y, p.x);
    const moon = parse(MOON).sort((a, b) => ang(a) - ang(b));
    const sun = parse(SUN).sort((a, b) => ang(a) - ang(b));
    const N = Math.max(moon.length, sun.length);
    const pix: Pixel[] = [];
    for (let i = 0; i < N; i += 1) {
      const m = moon[Math.floor((i * moon.length) / N)];
      const s = sun[Math.floor((i * sun.length) / N)];
      pix.push({
        mx: m.x,
        my: m.y,
        sx: s.x,
        sy: s.y,
        star: m.star,
        ray: Math.hypot(s.x, s.y) > 3.5 * PITCH,
        delay: 0.28 * (i / N) + 0.14 * rnd(),
        swirl: 1.4 + 1.5 * rnd(),
        puff: 0.12 + 0.3 * rnd(),
        k: 140 + 200 * rnd(),
        z: 0.3 + 0.22 * rnd(),
        ph: rnd() * 6.283,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        e: 0,
      });
    }
    const pixBuf = new Float32Array(64 * 4);

    const shader = (type: number, src: string) => {
      const handle = gl.createShader(type);
      if (!handle) throw new Error("shader");
      gl.shaderSource(handle, src);
      gl.compileShader(handle);
      if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(handle) ?? "shader compile failed");
      }
      return handle;
    };

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const uniformNames = [
      "uOrigin",
      "uDpr",
      "uS",
      "uTrackH",
      "uTrackR",
      "uKnobC",
      "uKnobH",
      "uKnobR",
      "uTheme",
      "uTheta",
      "uL",
      "uEnergy",
      "uLB",
      "uLD",
      "uPitch",
      "uTime",
      "uN",
    ] as const;
    const U: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniformNames) U[name] = gl.getUniformLocation(program, name);
    U.uPix = gl.getUniformLocation(program, "uPix[0]");

    const initialLight = document.documentElement.dataset.theme === "light";
    const st = { p: initialLight ? 1 : 0, v: 0, target: initialLight ? 1 : 0, dragging: false };
    stateRef.current = st;
    let side = 1;
    let theta = -Math.PI / 2 + Math.PI * st.p;

    const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
    const sstep = (a: number, b: number, x: number) => {
      const t = clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const lerp3 = (a: number[], b: number[], t: number) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const LB = [
      [0.56, 0.73, 1.0],
      [1.0, 0.52, 0.8],
      [1.0, 0.76, 0.34],
    ];
    const LD = [
      [0.1, 0.3, 1.0],
      [0.86, 0.1, 0.52],
      [1.0, 0.45, 0.02],
    ];
    const tri = (s: number[][], t: number) =>
      t < 0.5 ? lerp3(s[0], s[1], sstep(0, 1, t * 2)) : lerp3(s[1], s[2], sstep(0, 1, t * 2 - 1));

    const applyTheme = (value: number) => {
      st.target = value;
      const day = value > 0.5;
      modeEl.textContent = day ? "DAY" : "NIGHT";
      setThemeRef.current(day ? "light" : "dark");
      scheduleFrame();
    };
    modeEl.textContent = st.target > 0.5 ? "DAY" : "NIGHT";

    const pixTarget = (P: Pixel, pc: number) => {
      const lp = clamp((pc - P.delay) / (1 - MAXD), 0, 1);
      const e = lp * lp * lp * (lp * (lp * 6 - 15) + 10);
      const s = Math.sin(Math.PI * e);
      const bx = P.mx + (P.sx - P.mx) * e;
      const by = P.my + (P.sy - P.my) * e;
      const a = P.swirl * s;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const f = 1 + P.puff * s;
      return [(bx * c - by * sn) * f, (bx * sn + by * c) * f, e, s];
    };
    pix.forEach((P) => {
      const t = pixTarget(P, st.p);
      P.x = t[0];
      P.y = t[1];
    });

    let dpr = 1;
    let S = 1;
    let bw = 0;
    let bh = 0;
    let trackCx = 0;
    let trackCy = 0;

    let isVisible = true;
    let isDocVisible = typeof document === "undefined" ? true : document.visibilityState === "visible";
    const reducedMotionQuery =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let frameId = 0;

    const scheduleFrame = () => {
      if (frameId || !isVisible || !isDocVisible) return;
      last = performance.now();
      frameId = requestAnimationFrame(frame);
    };
    wakeRef.current = scheduleFrame;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      bw = Math.max(1, box.clientWidth);
      bh = Math.max(1, box.clientHeight);
      S = Math.max(0.7, Math.min(1.15, Math.min(bw / 360, bh / 240)));
      canvas.width = Math.max(1, Math.round(bw * dpr));
      canvas.height = Math.max(1, Math.round(bh * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);

      trackCx = bw / 2;
      trackCy = bh / 2 - 12 * S;
      Object.assign(sw.style, {
        left: `${trackCx - (TRACK_W * S) / 2}px`,
        top: `${trackCy - (TRACK_H * S) / 2}px`,
        width: `${TRACK_W * S}px`,
        height: `${TRACK_H * S}px`,
        borderRadius: `${TRACK_R * S}px`,
      });
      cap.style.top = `${trackCy + (TRACK_H / 2 + 26) * S}px`;
      scheduleFrame();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(box);
    window.addEventListener("resize", resize);

    let drag: { x0: number; p0: number; moved: boolean; lx: number; lt: number } | null = null;
    const rubber = (x: number) =>
      x < 0 ? -0.18 * Math.tanh(-x / 0.18) : x > 1 ? 1 + 0.18 * Math.tanh((x - 1) / 0.18) : x;

    const onPointerDown = (event: PointerEvent) => {
      sw.setPointerCapture(event.pointerId);
      drag = { x0: event.clientX, p0: st.p, moved: false, lx: st.p, lt: performance.now() };
      st.dragging = true;
      st.v = 0;
      scheduleFrame();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!drag) return;
      const dx = event.clientX - drag.x0;
      if (Math.abs(dx) > 3) drag.moved = true;
      if (!drag.moved) return;
      const now = performance.now();
      const np = rubber(drag.p0 + dx / (TRAVEL * S));
      const dt = Math.max(1, now - drag.lt) / 1000;
      st.v = st.v * 0.6 + ((np - drag.lx) / dt) * 0.4;
      drag.lx = np;
      drag.lt = now;
      st.p = np;
      scheduleFrame();
    };
    const endDrag = () => {
      if (!drag) return;
      if (!drag.moved) {
        applyTheme(st.target > 0.5 ? 0 : 1);
      } else {
        if (performance.now() - drag.lt > 80) st.v = 0;
        applyTheme(st.p + st.v * 0.12 > 0.5 ? 1 : 0);
      }
      drag = null;
      st.dragging = false;
    };
    const onClick = (event: MouseEvent) => {
      if (event.detail === 0) applyTheme(st.target > 0.5 ? 0 : 1);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        applyTheme(1);
        event.preventDefault();
      }
      if (event.key === "ArrowLeft") {
        applyTheme(0);
        event.preventDefault();
      }
    };

    sw.addEventListener("pointerdown", onPointerDown);
    sw.addEventListener("pointermove", onPointerMove);
    sw.addEventListener("pointerup", endDrag);
    sw.addEventListener("pointercancel", endDrag);
    sw.addEventListener("click", onClick);
    sw.addEventListener("keydown", onKeyDown);

    const sdRBox = (x: number, y: number, hx: number, hy: number, r: number) => {
      const qx = Math.abs(x) - hx + r;
      const qy = Math.abs(y) - hy + r;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };

    let last = performance.now();
    const frame = (now: number) => {
      frameId = 0;
      if (!isVisible || !isDocVisible) return;

      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const reduced = reducedMotionQuery?.matches ?? false;

      if (reduced) {
        st.p = st.target;
        st.v = 0;
      } else if (!st.dragging) {
        const K = 190;
        const C = 2 * Math.sqrt(K) * 0.66;
        const n = Math.ceil(dt / 0.004);
        const h = dt / n;
        for (let i = 0; i < n; i += 1) {
          st.v += (K * (st.target - st.p) - C * st.v) * h;
          st.p += st.v * h;
        }
      } else if (drag && now - drag.lt > 60) {
        st.v *= Math.exp(-dt * 12);
      }
      const pc = clamp(st.p, 0, 1);

      const stretch = Math.min(Math.abs(st.v) * 0.035, 0.13);
      const squash = Math.min(Math.abs(st.p - pc) * 1.1, 0.12);
      const hx = (KNOB / 2) * (1 + stretch - squash);
      const hy = (KNOB / 2) * (1 - stretch * 0.45 + squash * 0.7);
      const kx = clamp(-HALF_T + pc * TRAVEL, -WALL + hx, WALL - hx);

      if (Math.abs(st.v) > 0.05) side = Math.sign(st.v);
      const thT = side > 0 ? -Math.PI / 2 + Math.PI * pc : -Math.PI / 2 - Math.PI * pc;
      let dth = thT - theta;
      dth = Math.atan2(Math.sin(dth), Math.cos(dth));
      theta = reduced ? thT : theta + dth * (1 - Math.exp(-dt * 22));
      const dx = Math.cos(theta);
      const dy = Math.sin(theta);
      let lo = 0;
      let hi = 200;
      for (let i = 0; i < 24; i += 1) {
        const m = (lo + hi) / 2;
        if (sdRBox(dx * m, dy * m, hx, hy, KNOB_R) < 2.4) lo = m;
        else hi = m;
      }

      let maxPixDelta = 0;
      const ns = Math.ceil(dt / 0.004);
      const h = dt / ns;
      pix.forEach((P, i) => {
        const [tx, ty, e, s] = pixTarget(P, pc);
        if (reduced) {
          P.x = tx;
          P.y = ty;
          P.vx = 0;
          P.vy = 0;
        } else {
          const C = 2 * Math.sqrt(P.k) * P.z;
          for (let j = 0; j < ns; j += 1) {
            P.vx += (P.k * (tx - P.x) - C * P.vx) * h;
            P.vy += (P.k * (ty - P.y) - C * P.vy) * h;
            P.x += P.vx * h;
            P.y += P.vy * h;
          }
          const delta = Math.abs(tx - P.x) + Math.abs(ty - P.y) + Math.abs(P.vx) + Math.abs(P.vy);
          if (delta > maxPixDelta) maxPixDelta = delta;
        }
        let sc = 1 - 0.34 * s;
        if (!reduced) {
          if (P.star) sc *= 1 - (1 - e) * 0.35 * (0.5 + 0.5 * Math.sin(t * 2.1 + P.ph));
          if (P.ray) sc *= 1 - e * 0.08 * (0.5 + 0.5 * Math.sin(t * 1.6 - Math.hypot(P.sx, P.sy) * 0.08));
        }
        pixBuf[i * 4] = P.x;
        pixBuf[i * 4 + 1] = P.y;
        pixBuf[i * 4 + 2] = e;
        pixBuf[i * 4 + 3] = sc;
      });

      const shaderTheme = sstep(0.18, 0.82, pc);
      cap.classList.toggle("glass-toggle-dark", shaderTheme > 0.5);

      gl.uniform2f(U.uOrigin, trackCx * dpr, (bh - trackCy) * dpr);
      gl.uniform1f(U.uDpr, dpr);
      gl.uniform1f(U.uS, S);
      gl.uniform2f(U.uTrackH, TRACK_W / 2, TRACK_H / 2);
      gl.uniform1f(U.uTrackR, TRACK_R);
      gl.uniform2f(U.uKnobC, kx, 0);
      gl.uniform2f(U.uKnobH, hx, hy);
      gl.uniform1f(U.uKnobR, KNOB_R);
      gl.uniform1f(U.uTheme, shaderTheme);
      gl.uniform1f(U.uTheta, theta);
      gl.uniform2f(U.uL, kx + dx * lo, dy * lo);
      gl.uniform1f(U.uEnergy, 1 + (0.22 * Math.min(Math.abs(st.v), 4)) / 4 + 0.04 * Math.sin(t * 1.3));
      gl.uniform3fv(U.uLB, tri(LB, pc));
      gl.uniform3fv(U.uLD, tri(LD, pc));
      gl.uniform1f(U.uPitch, PITCH);
      gl.uniform1f(U.uTime, t);
      gl.uniform1i(U.uN, N);
      gl.uniform4fv(U.uPix, pixBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const settled =
        !st.dragging &&
        Math.abs(st.v) < 1e-3 &&
        Math.abs(st.p - st.target) < 1e-3 &&
        Math.abs(dth) < 1e-3 &&
        maxPixDelta < 0.05;
      if (!reduced && !settled) {
        frameId = requestAnimationFrame(frame);
      }
    };

    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver((entries) => {
            isVisible = entries[0]?.isIntersecting ?? true;
            if (isVisible) scheduleFrame();
          })
        : null;
    io?.observe(box);

    const onVisibilityChange = () => {
      isDocVisible = document.visibilityState === "visible";
      if (isDocVisible) scheduleFrame();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    resize();
    scheduleFrame();

    return () => {
      cancelAnimationFrame(frameId);
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      sw.removeEventListener("pointerdown", onPointerDown);
      sw.removeEventListener("pointermove", onPointerMove);
      sw.removeEventListener("pointerup", endDrag);
      sw.removeEventListener("pointercancel", endDrag);
      sw.removeEventListener("click", onClick);
      sw.removeEventListener("keydown", onKeyDown);
      stateRef.current = null;
      wakeRef.current = null;
    };
  }, [mounted]);

  return (
    <div ref={boxRef} className="surface-card relative h-[220px] overflow-hidden">
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden
      />
      {failed ? (
        <div className="absolute inset-0 grid place-items-center px-6 text-center text-xs text-muted">
          当前浏览器不支持 WebGL，暂时无法显示玻璃开关。请使用侧边栏底部的主题切换。
        </div>
      ) : null}
      {!failed ? (
        <>
          <button
            ref={buttonRef}
            type="button"
            role="switch"
            aria-checked={theme === "light"}
            aria-label="切换深色 / 浅色主题"
            className="absolute cursor-grab touch-none rounded-[34px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-4 focus-visible:ring-offset-[#08090d] active:cursor-grabbing"
          />
          <p
            ref={captionRef}
            className="glass-toggle-caption pointer-events-none absolute inset-x-0 text-center font-mono text-[11px] uppercase tracking-[0.28em] text-[#d6dae4] transition-colors duration-300"
          >
            <span ref={modeRef}>NIGHT</span>
            <small className="mt-1.5 block text-[10px] normal-case tracking-[0.12em] opacity-50">
              点击、拖动或按 ← → 切换
            </small>
          </p>
        </>
      ) : null}
      <style>{`.glass-toggle-caption.glass-toggle-dark { color: #2a2d36; }`}</style>
    </div>
  );
}
