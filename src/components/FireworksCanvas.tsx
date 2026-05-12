import { useEffect, useRef } from "react";

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  size: number;
  color: string;
};

type FireworksCanvasProps = {
  trigger: number;
};

export function FireworksCanvas({ trigger }: FireworksCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    resize();
    window.addEventListener("resize", resize);

    let animationFrame = 0;

    const animate = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      particlesRef.current = particlesRef.current.filter((particle) => particle.alpha > 0.02);

      for (const particle of particlesRef.current) {
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.02;
        particle.alpha *= 0.97;
        context.globalAlpha = particle.alpha;
        context.fillStyle = particle.color;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        context.fill();
      }

      context.globalAlpha = 1;
      animationFrame = window.requestAnimationFrame(animate);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  useEffect(() => {
    if (!trigger) {
      return;
    }

    const palette = ["#ffcc4d", "#ff7d5a", "#8ef0c8", "#8bc5ff"];
    const burstCenters = [
      { x: window.innerWidth * 0.32, y: window.innerHeight * 0.24 },
      { x: window.innerWidth * 0.68, y: window.innerHeight * 0.19 },
      { x: window.innerWidth * 0.52, y: window.innerHeight * 0.14 },
    ];

    for (const center of burstCenters) {
      for (let index = 0; index < 45; index += 1) {
        const angle = (Math.PI * 2 * index) / 45;
        const speed = 1.5 + Math.random() * 4.2;
        particlesRef.current.push({
          x: center.x,
          y: center.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          size: 1.5 + Math.random() * 2.5,
          color: palette[index % palette.length],
        });
      }
    }
  }, [trigger]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" />;
}
