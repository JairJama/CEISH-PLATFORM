import { useEffect, useRef, type RefObject } from 'react';

/**
 * Montañas tecnológicas de partículas para el panel institucional del login.
 * Dibuja un relieve de puntos naranjas con toques negros que "respira": sube y baja
 * lentamente, se desplaza y deja caer hilos de datos. Es decorativo (aria-hidden) y
 * respeta `prefers-reduced-motion` dibujando un único fotograma estático.
 */

const PALETTE = ['#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#ef3e3a', '#c2410c'];
const INKS = ['#0a0a0a', '#2b1d17', '#3a3a3a'];
/** Proporción de puntos negros entre los naranjas. */
const INK = 0.14;
/** Intensidad de la respiración (0 = quietas). */
const BREATH = 1;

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
    let frontBase = 0;
    let peak = 0;
    let raf = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();

    const draw = (now: number) => {
      if (width === 0 || height === 0) return;
      const t = still ? 0 : (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);

      const inhale = Math.sin(t * 0.85);
      const amp = peak * (1 + 0.12 * inhale * BREATH);
      const drift = t * 0.045 * BREATH;
      const rows = 46;
      const step = 3;
      const front: Array<[number, number]> = [];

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
          if (r === rows - 1) front.push([x, y]);
          if (j > 0.42 + 0.5 * z) continue;
          const k = hash(x * 1.31 + r, r * 0.71 + 3.7);
          let color: string;
          if (k < INK) {
            color = INKS[Math.floor(k * 97) % INKS.length];
          } else {
            const band = Math.floor(h * 8 + fbm(nx * 2.6, nz * 2.6 + 5) * 3 + t * 0.04);
            color = PALETTE[((band % PALETTE.length) + PALETTE.length) % PALETTE.length];
          }
          ctx.globalAlpha = 0.35 + 0.6 * z;
          ctx.fillStyle = color;
          ctx.fillRect(x, y, size, size);
        }
      }

      // Hilos de datos que caen desde la cresta frontal.
      for (let s = 0; s < 70; s++) {
        const pick = front[Math.floor(hash(s * 3.1, 9.2) * front.length)];
        if (!pick) continue;
        const len = height * (0.06 + hash(s, 4.4) * 0.22) * (1 + 0.15 * inhale * BREATH);
        const speed = 10 + hash(s, 7.7) * 26;
        const gap = 5;
        const k = hash(s * 2.2, 1.9);
        ctx.fillStyle = k < INK * 1.6 ? '#1a1a1a' : PALETTE[2 + (Math.floor(k * 5) % 5)];
        for (let d = (t * speed) % gap; d < len; d += gap) {
          ctx.globalAlpha = 0.75 * (1 - d / len);
          ctx.fillRect(pick[0], pick[1] + 4 + d, 1.5, 1.5);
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
      frontBase = height * 0.97;
      peak = Math.max(0, Math.min(height * 0.24, (frontBase - clear) * 0.75));
      back = Math.max(height * 0.7, clear + peak * 0.55 * 0.85);
      if (still) draw(performance.now());
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    if (clearanceRef?.current) observer.observe(clearanceRef.current);
    if (!still) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [clearanceRef]);

  return <canvas ref={canvasRef} aria-hidden="true" className={`block h-full w-full ${className}`} />;
};

export default TechMountains;
