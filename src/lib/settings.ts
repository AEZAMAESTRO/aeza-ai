export type Power = "light" | "medium" | "high" | "max";

export type Theme = "dark" | "light";

export interface Settings {
  power: Power;
  theme: Theme;
  stream: boolean;
  contextLimit: number;
  fontSize: "sm" | "md" | "lg";
}

export const DEFAULTS: Settings = {
  power: "high",
  theme: "dark",
  stream: true,
  contextLimit: 30,
  fontSize: "md",
};

/*
 * Power presets — mirrored in the API route, which owns the real values.
 * Every level runs a reasoning model, so High and Max genuinely think longer.
 */
export const POWER_PRESETS: Record<Power, {
  label: string;
  hint: string;
  /** A$ charged per message by this level. */
  price: number;
  /** Which model family it runs (display only). */
  model: string;
}> = {
  light: { label: "Light", hint: "Quick, tight answers", price: 5_000, model: "v4-flash" },
  medium: { label: "Medium", hint: "Balanced detail", price: 15_000, model: "v4-flash" },
  high: { label: "High", hint: "Thinks first, then writes", price: 40_000, model: "v4-pro" },
  max: { label: "Max", hint: "Deep reasoning, longest", price: 75_000, model: "v4-pro" },
};

const PREFIX = "aeza_settings_";

export function loadSettings(key: string): Settings {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Settings> & { power?: string; temperature?: number };
    // "custom" used to exist; fold it into high.
    const rawPower: string | undefined = parsed.power;
    let power: Power = rawPower === "custom" || !rawPower ? "high" : (rawPower as Power);
    if (!(power in POWER_PRESETS)) power = DEFAULTS.power;
    return {
      power,
      theme: parsed.theme === "light" ? "light" : "dark",
      stream: typeof parsed.stream === "boolean" ? parsed.stream : DEFAULTS.stream,
      contextLimit: typeof parsed.contextLimit === "number" ? parsed.contextLimit : DEFAULTS.contextLimit,
      fontSize: parsed.fontSize ?? DEFAULTS.fontSize,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(key: string, s: Settings) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(s));
  } catch {
    /* quota */
  }
}

export function applyFontSize(fontSize: Settings["fontSize"]) {
  document.documentElement.dataset.font = fontSize;
}

/*
 * Theme: palettes live in :root (dark) and .theme-light (off-white). Applied
 * to <html> so the login screen inherits it too, before the user logs in.
 */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("theme-light", theme === "light");
  root.classList.toggle("theme-dark", theme === "dark");
  root.dataset.theme = theme;
}

/** Read the saved theme without a key, for the login page. */
export function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX)) {
      try {
        const v = JSON.parse(localStorage.getItem(k) || "{}");
        return v.theme === "light" ? "light" : "dark";
      } catch {
        /* keep looking */
      }
    }
  }
  return "dark";
}
