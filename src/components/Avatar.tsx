"use client";

import { useId } from "react";

interface Props {
  size?: number;
  /** adds the edge sweep + halo; off for tiny inline uses */
  animated?: boolean;
  className?: string;
}

/*
 * AEZA mark: the letter A cut out of warm amber, sitting on the Tuwaiq ridge.
 * The "A" is the logo — not a placeholder initial placed next to it.
 */
export default function Avatar({ size = 34, animated = true, className = "" }: Props) {
  // useId is stable across SSR/hydration; Math.random() here would mismatch.
  const u = `a${useId().replace(/:/g, "")}`;
  const r = size * 0.29;

  return (
    <div
      className={`avatar ${className}`}
      style={{ width: size, height: size, borderRadius: r }}
    >
      {animated && <span className="halo" />}
      {animated && <span className="sweep" />}

      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <linearGradient id={`${u}-face`} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0%" stopColor="#3a2417" />
            <stop offset="55%" stopColor="#26160e" />
            <stop offset="100%" stopColor="#150c07" />
          </linearGradient>

          <linearGradient id={`${u}-letter`} x1="0.5" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#ffd9a3" />
            <stop offset="45%" stopColor="#e2a660" />
            <stop offset="100%" stopColor="#b06f33" />
          </linearGradient>

          <linearGradient id={`${u}-ridge`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c78a4e" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#7a4f28" stopOpacity="0.16" />
          </linearGradient>

          <radialGradient id={`${u}-glow`} cx="50%" cy="38%" r="55%">
            <stop offset="0%" stopColor="#ffb968" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#ffb968" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* base plate */}
        <rect width="64" height="64" rx={r * (64 / size)} fill={`url(#${u}-face)`} />

        {/* warm light behind the letter */}
        <circle cx="32" cy="27" r="24" fill={`url(#${u}-glow)`} />

        {/* Tuwaiq ridge, low in the frame */}
        <path
          d="M0 50 L11 50 L20 40 L35 40 L41 45 L48 51 L64 49 L64 64 L0 64 Z"
          fill={`url(#${u}-ridge)`}
        />

        {/*
          The letter A, drawn as a solid wedge with a triangular counter.
          Vertices: apex (32,15), left foot (17,49), right foot (47,49).
        */}
        <path d="M32 15 L47 49 L39.5 49 L32 30.5 L24.5 49 L17 49 Z" fill={`url(#${u}-letter)`} />
        <path
          d="M27.4 41.5 L36.6 41.5 L32 29.5 Z"
          fill={`url(#${u}-face)`}
        />
        {/* crossbar */}
        <rect x="25.6" y="37.4" width="12.8" height="3.1" rx="1.2" fill={`url(#${u}-letter)`} />

        {/* inner edge light */}
        <rect x="0.75" y="0.75" width="62.5" height="62.5" rx={r * (64 / size) - 0.75}
          fill="none" stroke="#e5b078" strokeOpacity="0.22" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
