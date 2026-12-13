import { useEffect, useRef, type RefObject } from 'react';

/**
 * Montañas tecnológicas de partículas para el panel institucional del login.
 * Dibuja un relieve de puntos naranjas con toques negros que "respira": sube y baja
 * lentamente y se desplaza; su base llega hasta el borde inferior. Al pasar el puntero
 * sobre el relieve, deja pequeñas ondas de agua con crestas perpendiculares a su trazo.
 * Es decorativo (aria-hidden) y respeta `prefers-reduced-motion` dibujando un único
 * fotograma estático.
 */

const PALETTE = ['#fdba74', '#fb923c', '#f97316', '#ea580c', '#ef3e3a', '#c2410c'];
const INKS = ['#0a0a0a', '#2b1d17', '#3a3a3a'];
/** Proporción de puntos negros entre los naranjas. */
const INK = 0.14;
/** Intensidad de la respiración (0 = quietas). */
const BREATH = 1;

// Ondas del puntero: trenes cortos de crestas perpendiculares al trazo que avanzan en su dirección.
/** Distancia (px) entre crestas. */
const WAVELENGTH = 18;
/** Semiancho (px) de cada cresta, medido a lo ancho del trazo. */
const CREST = 22;
/** Semilargo (px) del tren de crestas, medido a lo largo del trazo. */
const TRAIN = 20;
/** Velocidad (px/s) con que la onda avanza en la dirección del trazo. */
const WAVE_SPEED = 18;
/** Duración (s) de cada onda hasta apagarse. */
const WAVE_LIFE = 0.55;
/** Desplazamiento máximo (px) de un punto al paso de la onda. */
const WAVE_SHIFT = 2.4;
/** Color de los puntos en las crestas (borde y centro) y en los valles de la onda. */
const CREST_COLOR = '#c2410c';
const CREST_CORE = '#2b1d17';
const TROUGH_COLOR = '#fed7aa';
/** Recorrido (px) del puntero entre una onda y la siguiente. */
const SPACING = 14;
const MAX_WAVES = 80;
const WAVE_K = (2 * Math.PI) / WAVELENGTH;
const REACH = 3 * Math.max(CREST, TRAIN);
/** Ancho (px) de las columnas en que se mide la cima del relieve. */
const RIDGE_COL = 8;

const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const noise = (x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x: number, y: number) =>
  noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

type Wave = { x: number; y: number; dx: number; dy: number; born: number; power: number };

type TechMountainsProps = {
  className?: string;
  /** Elemento (el texto del panel) que las montañas no deben tapar: los picos quedan debajo. */
  clearanceRef?: RefObject<HTMLElement | null>;
};

const TechMountains = ({ className = '', clearanceRef }: TechMountainsProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    // Franja vertical del relieve: base del fondo (back), base del frente (front) y altura de picos.
    let back = 0;
    let frontBase = 0; // puede quedar fuera del lienzo
    let peak = 0;
    let raf = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();

    // Ondas activas y, por columna, la cima dibujada en el último fotograma (para saber si el
    // puntero está sobre la montaña).
    const waves: Wave[] = [];
    let ridge = new Float32Array(0);
    let pointer: { x: number; y: number } | null = null;
    let heading = { x: 1, y: 0 };
    let travel = 0;

    const draw = (now: number) => {
      if (width === 0 || height === 0) return;
      const t = still ? 0 : (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);
      ridge.fill(Infinity);

      let live = 0;
      for (const w of waves) if (t - w.born < WAVE_LIFE) waves[live++] = w;
      waves.length = live;

      const inhale = Math.sin(t * 0.85);
      const amp = peak * (1 + 0.12 * inhale * BREATH);
      const drift = t * 0.045 * BREATH;
      const rows = 64;
      const step = 3;

      for (let r = 0; r < rows; r++) {
        const z = r / (rows - 1);
        const persp = 0.55 + 0.45 * z;
        const base = back + z * (frontBase - back) - inhale * BREATH * 6 * persp;
        const size = 0.9 + persp * 1.3;
        for (let x = -6; x < width + 6; x += step) {
          const nx = ((x / width) * 2.4) / persp + 7.3;
          const nz = z * 1.7 + drift;
          const h = Math.pow(fbm(nx, nz), 1.5);
          const swell = Math.sin(nx * 1.4 + t * 0.6 + z * 3.2) * 0.035 * BREATH;
          const j = hash(x * 0.37 + 1.1, r * 1.73);
          const y = base - (h + swell) * amp * persp + (j - 0.5) * 5;
          if (y > height + 4 || j > 0.42 + 0.5 * z) continue;

          const col = Math.floor(x / RIDGE_COL);
          if (col >= 0 && col < ridge.length && y < ridge[col]) ridge[col] = y;

          // Cada onda empuja los puntos a lo largo del trazo: se agrupan en crestas cortas
          // perpendiculares a él, que se oscurecen y crecen. La fase depende de la posición
          // absoluta, así las ondas seguidas de un mismo trazo alinean sus crestas.
          let px = x;
          let py = y;
          let lift = 0;
          for (let w = 0; w < waves.length; w++) {
            const wave = waves[w];
            const age = t - wave.born;
            const front = age * WAVE_SPEED;
            const rx = x - (wave.x + wave.dx * front);
            const ry = y - (wave.y + wave.dy * front);
            if (rx > REACH || rx < -REACH || ry > REACH || ry < -REACH) continue;
            const along = rx * wave.dx + ry * wave.dy;
            const across = ry * wave.dx - rx * wave.dy;
            const env =
              Math.exp(-(along * along) / (TRAIN * TRAIN) - (across * across) / (CREST * CREST)) *
              wave.power *
              smooth(1 - age / WAVE_LIFE);
            const phase = (x * wave.dx + y * wave.dy - WAVE_SPEED * t) * WAVE_K;
            const push = Math.sin(phase) * env * WAVE_SHIFT;
            px += wave.dx * push;
            py += wave.dy * push;
            lift += Math.cos(phase) * env;
          }
          lift = clamp(lift, -1, 1);

          const k = hash(x * 1.31 + r, r * 0.71 + 3.7);
          let color: string;
          if (k < INK) {
            color = INKS[Math.floor(k * 97) % INKS.length];
          } else if (lift > 0.3) {
            color = lift > 0.85 ? CREST_CORE : CREST_COLOR;
          } else if (lift < -0.3) {
            color = TROUGH_COLOR;
          } else {
            const band = Math.floor(h * 8 + fbm(nx * 2.6, nz * 2.6 + 5) * 3 + t * 0.04);
            color = PALETTE[((band % PALETTE.length) + PALETTE.length) % PALETTE.length];
          }
          const dot = size * (1 + lift * 0.2);
          ctx.globalAlpha = Math.min(1, 0.5 + 0.5 * z + Math.max(0, lift) * 0.15);
          ctx.fillStyle = color;
          ctx.fillRect(px, py, dot, dot);
        }
      }

      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(loop);
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const clearEl = clearanceRef?.current;
      // offsetTop ignora el transform de la animación de entrada; ambos comparten el panel como offsetParent.
      // El padding inferior del texto es espacio libre: se descuenta para medir dónde acaba el contenido.
      const pad = clearEl ? parseFloat(getComputedStyle(clearEl).paddingBottom) || 0 : 0;
      const clear = clearEl ? clearEl.offsetTop + clearEl.offsetHeight - pad - canvas.offsetTop + 28 : 0;
      // Las filas delanteras nacen por debajo del borde: el relieve cubre el suelo sin cortes.
      frontBase = height * 1.15;
      peak = Math.max(0, Math.min(height * 0.24, (height * 0.92 - clear) * 0.75));
      back = Math.max(height * 0.7, clear + peak * 0.55 * 0.85);
      ridge = new Float32Array(Math.ceil(width / RIDGE_COL) + 2).fill(Infinity);
      waves.length = 0;
      if (still) draw(performance.now());
    };

    // El texto queda por encima del lienzo: se escucha en el panel y se ubica el puntero en el lienzo.
    const host = canvas.parentElement;
    const overMountain = (x: number, y: number) => {
      const col = Math.floor(x / RIDGE_COL);
      return col >= 0 && col < ridge.length && y <= height && y >= ridge[col] - 12;
    };
    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const p = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const prev = pointer;
      pointer = p;
      if (!prev || !overMountain(p.x, p.y)) return;
      const mx = p.x - prev.x;
      const my = p.y - prev.y;
      const dist = Math.hypot(mx, my);
      if (dist < 0.5) return;
      // Dirección suavizada para que las crestas no tiemblen con trazos cortos.
      const hx = heading.x * 0.3 + (mx / dist) * 0.7;
      const hy = heading.y * 0.3 + (my / dist) * 0.7;
      const hl = Math.hypot(hx, hy) || 1;
      heading = { x: hx / hl, y: hy / hl };
      // Una onda cada SPACING px de trazo; cuanto más rápido, más marcada.
      const power = clamp(0.55 + dist * 0.03, 0.55, 1);
      const born = (performance.now() - start) / 1000;
      let at = SPACING - travel;
      for (; at <= dist; at += SPACING) {
        const f = at / dist;
        waves.push({ x: prev.x + mx * f, y: prev.y + my * f, dx: heading.x, dy: heading.y, born, power });
      }
      travel = dist - (at - SPACING);
      if (waves.length > MAX_WAVES) waves.splice(0, waves.length - MAX_WAVES);
    };
    const onLeave = () => {
      pointer = null;
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    if (clearanceRef?.current) observer.observe(clearanceRef.current);
    if (!still) {
      raf = requestAnimationFrame(loop);
      host?.addEventListener('pointermove', onMove);
      host?.addEventListener('pointerleave', onLeave);
    }

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      host?.removeEventListener('pointermove', onMove);
      host?.removeEventListener('pointerleave', onLeave);
    };
  }, [clearanceRef]);

  return <canvas ref={canvasRef} aria-hidden="true" className={`block h-full w-full ${className}`} />;
};

export default TechMountains;
