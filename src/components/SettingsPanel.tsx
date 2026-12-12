"use client";

import { useState } from "react";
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

/** Section heading + hairline, so the panel reads as grouped rather than a list. */
function Section({ title, children, first }: { title: string; children: React.ReactNode; first?: boolean }) {
  return (
    <section className={first ? "pb-1" : "mt-6 border-t pt-5"} style={{ borderColor: "var(--line)" }}>
      <h3
        className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em]"
        style={{ color: "var(--ink-faint)" }}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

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
    <div className="pb-4">
      <div className="mb-2.5 flex items-start justify-between gap-4">
        <div>
          <div className="text-[13px] font-medium" style={{ color: "var(--ink)" }}>{label}</div>
          <div className="mt-0.5 text-[11px] leading-snug" style={{ color: "var(--ink-faint)" }}>{hint}</div>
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

function Toggle({ label, hint, on, onToggle }: { label: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-start justify-between gap-4 pb-4">
      <div>
        <div className="text-[13px] font-medium" style={{ color: "var(--ink)" }}>{label}</div>
        <div className="mt-0.5 text-[11px] leading-snug" style={{ color: "var(--ink-faint)" }}>{hint}</div>
      </div>
      <button
        onClick={onToggle}
        role="switch"
        aria-checked={on}
        aria-label={label}
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors"
        style={{ background: on ? "var(--brown-2)" : "var(--line-strong)" }}
      >
        <span
          className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200"
          style={{ left: 2, transform: on ? "translateX(20px)" : "none" }}
        />
      </button>
    </div>
  );
}

/** Segmented picker used by theme and text size. */
function Choice<T extends string>({
  value, options, onPick,
}: {
  value: T;
  options: { key: T; label: string; sub: string; size?: number }[];
  onPick: (v: T) => void;
}) {
  return (
    <div className="flex gap-2">
      {options.map((o) => {
        const on = value === o.key;
        return (
          <button
            key={o.key}
            onClick={() => onPick(o.key)}
            className="flex-1 rounded-xl py-2.5 text-center transition active:scale-[0.98]"
            style={
              on
                ? { background: "rgba(180,125,70,0.18)", border: "1px solid rgba(200,160,120,0.5)", color: "var(--ink)" }
                : { background: "var(--bg-2)", border: "1px solid var(--line)", color: "var(--ink-soft)" }
            }
          >
            <span className="block font-medium" style={{ fontSize: o.size ?? 13 }}>{o.label}</span>
            <span className="mt-0.5 block text-[9.5px]" style={{ color: "var(--ink-faint)" }}>{o.sub}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function SettingsPanel({ open, settings, onChange, onReset, onClearChats, onClose }: Props) {
  const [advanced, setAdvanced] = useState(false);
  if (!open) return null;
  const preset = POWER_PRESETS[settings.power];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end a-in"
      style={{ background: "rgba(8,5,3,0.55)", backdropFilter: "blur(5px)" }}
      onClick={onClose}
    >
      <div
        className="thin relative flex h-full w-full max-w-md flex-col overflow-y-auto a-slide"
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

        <div className="flex-1 px-6 pb-8 pt-5">
          {/* ---------- power ---------- */}
          <Section title="AI power" first>
            <div className="seg">
              {POWERS.map((p) => (
                <button key={p} data-on={settings.power === p} onClick={() => onChange({ power: p })} className="relative">
                  {POWER_PRESETS[p].label}
                  {/* "Rec" only on the recommended tier — a nudge, not a maze. */}
                  {p === "high" && (
                    <span
                      className="absolute -top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-1.5 text-[7.5px] font-bold uppercase tracking-wide"
                      style={{ background: "#8a5426", color: "#fff" }}
                    >
                      Rec
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed" style={{ color: "var(--ink-faint)" }}>
              <span style={{ color: "var(--brown-2)", fontWeight: 600 }}>{preset.price.toLocaleString()} A$</span>
              {" "}per message · {preset.hint}
            </p>
          </Section>

          {/* ---------- behaviour ---------- */}
          <Section title="Response">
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
            <Toggle
              label="Streaming"
              hint="Write the reply live as it is generated."
              on={settings.stream}
              onToggle={() => onChange({ stream: !settings.stream })}
            />
          </Section>

          {/* ---------- appearance ---------- */}
          <Section title="Appearance">
            <div className="mb-4">
              <div className="mb-2 text-[13px] font-medium" style={{ color: "var(--ink)" }}>Theme</div>
              <Choice
                value={settings.theme}
                onPick={(v) => onChange({ theme: v })}
                options={[
                  { key: "dark", label: "Dark", sub: "Warm brown" },
                  { key: "light", label: "Off-white", sub: "Cream" },
                ]}
              />
            </div>
            <div>
              <div className="mb-2 text-[13px] font-medium" style={{ color: "var(--ink)" }}>Text size</div>
              <Choice
                value={settings.fontSize}
                onPick={(v) => onChange({ fontSize: v })}
                options={[
                  { key: "sm", label: "Small", sub: "13px", size: 11.5 },
                  { key: "md", label: "Default", sub: "15px", size: 13 },
                  { key: "lg", label: "Large", sub: "17px", size: 15 },
                ]}
              />
            </div>
          </Section>

          {/* ---------- advanced ---------- */}
          <Section title="Advanced">
            <button
              onClick={() => setAdvanced((a) => !a)}
              className="flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-[12.5px] transition"
              style={{ background: "var(--bg-2)", border: "1px solid var(--line)", color: "var(--ink-soft)" }}
            >
              <span>Engine details</span>
              <svg
                width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"
                className="transition-transform"
                style={{ transform: advanced ? "rotate(180deg)" : "none" }}
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {advanced && (
              <dl
                className="mt-2 space-y-1.5 rounded-xl px-3.5 py-3 text-[11.5px] a-pop"
                style={{ background: "var(--bg-2)", border: "1px solid var(--line)" }}
              >
                {[
                  ["Provider", "Sandbase.ai"],
                  ["Endpoint", "OpenAI-compatible /chat/completions"],
                  ["Text model", "deepseek/deepseek-chat"],
                  ["Vision model", "deepseek-v4-flash-vision"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt style={{ color: "var(--ink-faint)" }}>{k}</dt>
                    <dd className="text-right tabular-nums" style={{ color: "var(--ink-soft)" }}>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Section>

          {/* ---------- data ---------- */}
          <Section title="Data">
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
          </Section>

          <p className="mt-4 text-center text-[10.5px]" style={{ color: "var(--ink-faint)" }}>
            Defaults: {POWER_PRESETS[DEFAULTS.power].label} power · {DEFAULTS.contextLimit} messages
          </p>
        </div>
      </div>
    </div>
  );
}
