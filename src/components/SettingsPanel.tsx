"use client";

import { DEFAULTS, POWER_PRESETS, type Power, type Settings } from "@/lib/settings";

interface Props {
  open: boolean;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onReset: () => void;
  onClearChats: () => void;
  onClose: () => void;
}

const POWERS: Power[] = ["light", "medium", "high", "max"];

function Slider({
  label, hint, min, max, step, value, format, onChange,
}: {
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="border-b py-4" style={{ borderColor: "var(--line)" }}>
      <div className="mb-2.5 flex items-start justify-between gap-4">
        <div>
          <div className="text-[13px] font-medium" style={{ color: "var(--ink)" }}>{label}</div>
          <div className="mt-0.5 text-[11px]" style={{ color: "var(--ink-faint)" }}>{hint}</div>
        </div>
        <span
          className="shrink-0 rounded-md px-2 py-0.5 text-[11px] tabular-nums"
          style={{ background: "var(--bg-2)", color: "var(--ink-soft)", border: "1px solid var(--line)" }}
        >
          {format(value)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
        className="w-full"
        aria-label={label}
      />
    </div>
  );
}

export default function SettingsPanel({ open, settings, onChange, onReset, onClearChats, onClose }: Props) {
  if (!open) return null;
  const preset = POWER_PRESETS[settings.power];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end a-in"
      style={{ background: "rgba(8,5,3,0.55)", backdropFilter: "blur(5px)" }}
      onClick={onClose}
    >
      <div
        className="relative h-full w-full max-w-md overflow-y-auto thin a-slide"
        style={{ background: "var(--surface-solid)", borderLeft: "1px solid var(--line)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="sticky top-0 z-10 flex items-center justify-between px-6 py-4"
          style={{ background: "var(--surface-solid)", borderBottom: "1px solid var(--line)" }}
        >
          <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: "var(--ink)" }}>
            Settings
          </h2>
          <button onClick={onClose} className="ibtn" aria-label="Close settings">
            <svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="px-6 pb-10">
          {/* ---------- AI power ---------- */}
          <section className="pt-5">
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="text-[13px] font-medium" style={{ color: "var(--ink)" }}>AI power</h3>
              <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>{preset.hint}</span>
            </div>
            <div className="seg">
              {POWERS.map((p) => (
                <button
                  key={p}
                  data-on={settings.power === p}
                  onClick={() => onChange({ power: p })}
                >
                  {POWER_PRESETS[p].label}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed" style={{ color: "var(--ink-faint)" }}>
              {preset.hint} · {preset.model} · {preset.price.toLocaleString()} A$
            </p>
          </section>

          {/* ---------- limits ---------- */}
          <section className="mt-6">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              Response
            </h3>

            <Slider
              label="Memory"
              hint={`Remembers your last ${settings.contextLimit} messages.`}
              min={2}
              max={100}
              step={1}
              value={settings.contextLimit}
              format={(v) => `${v}`}
              onChange={(v) => onChange({ contextLimit: v })}
            />

            <div className="flex items-center justify-between border-b py-4" style={{ borderColor: "var(--line)" }}>
              <div>
                <div className="text-[13px] font-medium" style={{ color: "var(--ink)" }}>Streaming</div>
                <div className="mt-0.5 text-[11px]" style={{ color: "var(--ink-faint)" }}>
                  Write the reply live as it&apos;s generated.
                </div>
              </div>
              <button
                onClick={() => onChange({ stream: !settings.stream })}
                role="switch"
                aria-checked={settings.stream}
                aria-label="Streaming"
                className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                style={{ background: settings.stream ? "var(--brown-2)" : "var(--line-strong)" }}
              >
                <span
                  className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200"
                  style={{ left: 2, transform: settings.stream ? "translateX(20px)" : "none" }}
                />
              </button>
            </div>
          </section>

          {/* ---------- appearance ---------- */}
          <section className="mt-6">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              Theme
            </h3>
            <div className="flex gap-2 py-3">
              {([
                ["dark", "Dark", "Warm brown"],
                ["light", "Off-white", "Cream"],
              ] as const).map(([key, label, sub]) => (
                <button
                  key={key}
                  onClick={() => onChange({ theme: key })}
                  className="flex-1 rounded-xl py-2.5 text-center transition"
                  style={
                    settings.theme === key
                      ? { background: "rgba(180,125,70,0.18)", border: "1px solid rgba(200,160,120,0.5)", color: "var(--ink)" }
                      : { background: "var(--bg-2)", border: "1px solid var(--line)", color: "var(--ink-soft)" }
                  }
                >
                  <span className="block text-[13px] font-medium">{label}</span>
                  <span className="mt-0.5 block text-[9.5px]" style={{ color: "var(--ink-faint)" }}>{sub}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="mt-6">
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              Text size
            </h3>
            <div className="flex gap-2 py-3">
              {([
                ["sm", "Small", "13px"],
                ["md", "Default", "15px"],
                ["lg", "Large", "17px"],
              ] as const).map(([key, label, px]) => (
                <button
                  key={key}
                  onClick={() => onChange({ fontSize: key })}
                  className="flex-1 rounded-xl py-2.5 text-center transition"
                  style={
                    settings.fontSize === key
                      ? { background: "rgba(180,125,70,0.18)", border: "1px solid rgba(200,160,120,0.5)", color: "var(--ink)" }
                      : { background: "var(--bg-2)", border: "1px solid var(--line)", color: "var(--ink-soft)" }
                  }
                >
                  <span
                    className="block font-medium"
                    style={{ fontSize: key === "sm" ? 11.5 : key === "md" ? 13 : 15 }}
                  >
                    {label}
                  </span>
                  <span className="mt-0.5 block text-[9.5px]" style={{ color: "var(--ink-faint)" }}>{px}</span>
                </button>
              ))}
            </div>
          </section>

          {/* ---------- data ---------- */}
          <section className="mt-6">
            <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              Data
            </h3>
            <button
              onClick={() => {
                if (confirm("Delete every chat? This cannot be undone.")) onClearChats();
              }}
              className="w-full rounded-xl border py-2.5 text-[12.5px] font-medium text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
              style={{ borderColor: "rgba(220,90,70,0.3)" }}
            >
              Clear all chats
            </button>
            <button
              onClick={() => {
                if (confirm("Restore settings to defaults?")) onReset();
              }}
              className="mt-2 w-full rounded-xl border py-2.5 text-[12.5px] font-medium transition hover:bg-white/5"
              style={{ borderColor: "var(--line-strong)", color: "var(--ink-soft)" }}
            >
              Reset settings
            </button>
          </section>

          <p className="mt-4 text-center text-[10.5px]" style={{ color: "var(--ink-faint)" }}>
            Defaults: {POWER_PRESETS[DEFAULTS.power].label} power ·{" "}
            {DEFAULTS.contextLimit} messages
          </p>
        </div>
      </div>
    </div>
  );
}
