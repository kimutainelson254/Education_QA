"use client";

import { useEffect, useRef, useState } from "react";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    const id = window.setTimeout(update, 0);
    mq.addEventListener("change", update);
    return () => {
      window.clearTimeout(id);
      mq.removeEventListener("change", update);
    };
  }, []);
  return reduced;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = "",
  className = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}) {
  const prefersReduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    if (prefersReduced) return;
    let raf = 0;
    const start = performance.now();
    const duration = 350;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(value * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, prefersReduced]);

  const shown = prefersReduced ? value : display;
  const formatted =
    decimals > 0 ? shown.toFixed(decimals) : Math.round(shown).toLocaleString("en-GB");

  return (
    <span className={`tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}

/**
 * Lightweight CSS spotlight card with subtle navy/gold radial sheen (no framer-motion bundle).
 */
export function SpotlightCard({
  children,
  variant = "surface",
  className = "",
  style,
}: {
  children: React.ReactNode;
  variant?: "hero" | "surface";
  className?: string;
  style?: React.CSSProperties;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const prefersReduced = usePrefersReducedMotion();
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (prefersReduced || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
  }

  const baseStyle =
    variant === "hero"
      ? "bg-gradient-to-br from-[#1B1361] via-[#171055] to-[#110C40] text-white border-[#2E247E] shadow-md"
      : "bg-white text-[#18153A] border-[#E4E6F0] shadow-sm hover:border-[#C7C9DE]";

  const spotlightColor =
    variant === "hero" ? "rgba(201, 162, 39, 0.22)" : "rgba(27, 19, 97, 0.06)";

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setPos((p) => ({ ...p, active: false }))}
      style={style}
      className={`relative overflow-hidden rounded-2xl border transition-colors duration-150 ${baseStyle} ${className}`}
    >
      {pos.active && !prefersReduced ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px transition-opacity duration-200"
          style={{
            background: `radial-gradient(280px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 75%)`,
          }}
        />
      ) : null}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function FadeSection({
  children,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}
