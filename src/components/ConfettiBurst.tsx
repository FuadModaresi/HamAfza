import React, { useEffect, useRef } from 'react';

interface ConfettiBurstProps {
  burstKey: number;
  colors?: string[];
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  angle: number;
  spin: number;
  tilt: number;
  tiltSpeed: number;
  color: string;
}

const DEFAULT_CONFETTI_COLORS = [
  '#0B6E4F',
  '#B47B2B',
  '#D97706',
  '#0D9488',
  '#B83B28',
  '#1E40AF',
  '#F59E0B',
];

const PARTICLE_COUNT = 64;
const MAX_BURST_MS = 2800;

export function ConfettiBurst({ burstKey, colors = DEFAULT_CONFETTI_COLORS }: ConfettiBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstKey <= 0) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = width * 0.5;
    const originY = Math.min(height * 0.36, 320);

    const pool: ConfettiParticle[] = Array.from({ length: PARTICLE_COUNT }, (_, idx) => {
      const spreadAngle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
      const speed = 260 + Math.random() * 480;
      return {
        x: originX + (Math.random() - 0.5) * 40,
        y: originY + (Math.random() - 0.5) * 20,
        vx: Math.cos(spreadAngle) * speed,
        vy: Math.sin(spreadAngle) * speed - 80,
        size: 6 + Math.random() * 5,
        aspect: 0.45 + Math.random() * 0.45,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 8,
        tilt: Math.random() * Math.PI * 2,
        tiltSpeed: 4 + Math.random() * 6,
        color: colors[idx % colors.length],
      };
    });

    const startTime = performance.now();
    let lastTime = startTime;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      const fade =
        elapsed > MAX_BURST_MS - 650
          ? Math.max(0, (MAX_BURST_MS - elapsed) / 650)
          : 1;

      let anyVisible = false;
      for (let i = 0; i < pool.length; i += 1) {
        const p = pool[i];
        p.vy += 680 * dt;
        p.vx *= 1 - 0.9 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        p.tilt += p.tiltSpeed * dt;

        if (p.y < height + 30) {
          anyVisible = true;
        }

        const scaleY = Math.cos(p.tilt);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(
          -p.size * 0.5,
          -p.size * p.aspect * scaleY * 0.5,
          p.size,
          Math.max(1.5, Math.abs(p.size * p.aspect * scaleY))
        );
        ctx.restore();
      }

      if (elapsed < MAX_BURST_MS && anyVisible) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [burstKey, colors]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 w-full h-full pointer-events-none"
    />
  );
}
