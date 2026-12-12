"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import Markdown from "./Markdown";
import SettingsPanel from "./SettingsPanel";
import { pickSuggestions } from "@/lib/suggestions";
import {
  applyFontSize,
  applyTheme,
  DEFAULTS,
  loadSettings,
  POWER_PRESETS,
  saveSettings,
  type Power,
  type Settings,
} from "@/lib/settings";

interface Msg {
  role: "user" | "assistant";
  text: string;
  images?: string[];
  at: number;
  /** Chain-of-thought streamed from a reasoning model. */
  thinking?: string;
}

interface Session {
  id: string;
  title: string;
  messages: Msg[];
}

/*
 * The server frames chain-of-thought with a leading \u0001 byte. A single
 * network read can hold the tail of one frame plus the head of the next, so
 * split on the marker and tag each piece.
 */
/*
 * Framing protocol from the server:
 *   \u0001 = the text after it is chain-of-thought
 *   \u0002 = the text after it is the visible answer
 * Each marker switches mode, so one read may carry both.
 */
function createFrameParser() {
  let thinking = false;
  return (chunk: string): { thinking: boolean; text: string }[] => {
    const out: { thinking: boolean; text: string }[] = [];
    let buf = "";
    for (const ch of chunk) {
      if (ch === "\u0001") {
        if (buf) out.push({ thinking, text: buf });
        buf = "";
        thinking = true;
      } else if (ch === "\u0002") {
        if (buf) out.push({ thinking, text: buf });
        buf = "";
        thinking = false;
      } else {
        buf += ch;
      }
    }
    if (buf) out.push({ thinking, text: buf });
    return out;
  };
}

/*
 * Live reasoning panel.
 *
 * The thought exists only WHILE the model works: it streams in, then is gone
 * the moment the answer starts, so the finished reply is clean text with no
 * leftover panel above it. One small "show thinking" link below the answer
 * brings it back for anyone who wants to read the reasoning.
 */
function ThinkingPanel({
  text,
  live,
  reopened,
  onHide,
}: {
  text: string;
  live: boolean;
  reopened: boolean;
  onHide: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = live || reopened;

  useEffect(() => {
    if (shown && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, shown]);

  if (!text || !shown) return null;

  return (
    <div
      className="mb-2 overflow-hidden rounded-xl a-pop"
      style={{ border: "1px solid var(--line)", background: "var(--bg-2)" }}
    >
      <div className="flex items-center gap-2 px-3 py-1.5 text-[11px] font-medium" style={{ color: "var(--ink-soft)" }}>
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${live ? "animate-pulse" : ""}`}
          style={{ background: live ? "var(--brown-2)" : "var(--line-strong)" }}
        />
        <span>{live ? "Thinking" : "Thought"}</span>
        {!live && (
          <button
            onClick={onHide}
            className="ml-auto text-[10px] font-normal hover:underline"
            style={{ color: "var(--ink-faint)" }}
          >
            hide
          </button>
        )}
      </div>
      <div
        ref={box}
        className="thin max-h-52 overflow-y-auto px-3 pb-2.5 text-[12px] leading-relaxed whitespace-pre-wrap"
        style={{ color: "var(--ink-faint)" }}
      >
        <span className="thinking">{text}</span>
      </div>
    </div>
  );
}

const POWERS: Power[] = ["light", "medium", "high", "max"];
/* High is the best balance of thinking depth, speed and A$ cost. */
const RECOMMENDED_POWER: Power = "high";

export default function Chat({ accessKey, onLogout }: { accessKey: string; onLogout: () => void }) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeId, setActiveId] = useState("");
  const [input, setInput] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Lazy init so a mount-time save can't clobber stored preferences.
  const [settings, setSettings] = useState<Settings>(() =>
    typeof window === "undefined" ? DEFAULTS : loadSettings(accessKey)
  );
  const [showSettings, setShowSettings] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  /* Message whose stored reasoning is expanded after its answer finished. */
  const [showThought, setShowThought] = useState("");
  const [powerOpen, setPowerOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [outOfCredit, setOutOfCredit] = useState(false);
  /* Composer dims while the user scrolls up to read, so text behind it can't be
     misread through the translucent panel. */
  const [scrolledUp, setScrolledUp] = useState(false);

  const bottom = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const abort = useRef<AbortController | null>(null);

  const chatsKey = `aeza_chats_${accessKey}`;
  const active = sessions.find((s) => s.id === activeId);
  const isEmpty = !active || active.messages.length === 0;

  const blank = (): Session => ({ id: crypto.randomUUID(), title: "New chat", messages: [] });

  /* ---------- bootstrap ---------- */
  useEffect(() => {
    const raw = localStorage.getItem(chatsKey);
    let list: Session[] | null = null;
    if (raw) {
      try {
        list = JSON.parse(raw);
      } catch {
        /* corrupted store, start clean */
      }
    }
    if (!list || list.length === 0) list = [blank()];
    setSessions(list);
    setActiveId(list[0].id);
    setSuggestions(pickSuggestions());
  }, [chatsKey]);

  useEffect(() => {
    if (sessions.length) localStorage.setItem(chatsKey, JSON.stringify(sessions));
  }, [sessions, chatsKey]);

  useEffect(() => {
    applyFontSize(settings.fontSize);
  }, [settings.fontSize]);

  useEffect(() => {
    saveSettings(accessKey, settings);
  }, [settings, accessKey]);

  useEffect(() => {
    applyTheme(settings.theme);
  }, [settings.theme]);

  /* ---------- A$ balance ---------- */
  const refreshBalance = useCallback(async () => {
    try {
      const r = await fetch("/api/keys/balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: accessKey }),
      });
      const j = await r.json();
      if (j.ok) {
        setBalance(j.balance);
        setOutOfCredit(j.balance <= 0);
      }
    } catch {
      /* offline: keep the last known value */
    }
  }, [accessKey]);

  useEffect(() => {
    refreshBalance();
    const t = setInterval(refreshBalance, 30_000);
    return () => clearInterval(t);
  }, [refreshBalance]);

  /*
   * Follow the stream, but only while the reader is already at the bottom.
   * `sessions` changes on every token, so an unconditional scrollIntoView
   * dragged the page down every frame and made reading back impossible.
   */
  useEffect(() => {
    if (scrolledUp) return;
    bottom.current?.scrollIntoView({ behavior: busy ? "auto" : "smooth" });
  }, [sessions, activeId, busy, scrolledUp]);

  /*
   * Purely distance-based: dim the composer whenever the user is more than
   * ~200px above the bottom. Comparing scroll positions was racy because
   * scrollIntoView fires its own scroll events.
   */
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setScrolledUp(distanceFromBottom > 200);
  };

  // One finger-press of Escape closes whatever is open.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setPowerOpen(false);
      setDrawer(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, []);

  const patch = useCallback((p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })), []);

  const patchSession = (id: string, fn: (s: Session) => Session) =>
    setSessions((prev) => prev.map((s) => (s.id === id ? fn(s) : s)));

  /*
   * "New chat" reuses the current chat when it's already empty, instead of
   * stacking up blank "New chat" rows. Suggestions reshuffle on a real new
   * chat so the starters never look stale.
   */
  const newChat = () => {
    const current = sessions.find((s) => s.id === activeId);
    if (current && current.messages.length === 0) {
      setDrawer(false);
      setInput("");
      setImages([]);
      setSuggestions(pickSuggestions());
      textarea.current?.focus();
      return;
    }
    const s = blank();
    setSessions((prev) => [s, ...prev]);
    setActiveId(s.id);
    setDrawer(false);
    setInput("");
    setImages([]);
    setSuggestions(pickSuggestions());
    textarea.current?.focus();
  };

  const deleteChat = (id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) {
        const s = blank();
        setActiveId(s.id);
        setSuggestions(pickSuggestions());
        return [s];
      }
      if (id === activeId) setActiveId(next[0].id);
      return next;
    });
  };

  const pickImages = (files: FileList | null) => {
    if (!files) return;
    Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .forEach((f) => {
        const r = new FileReader();
        r.onload = () => typeof r.result === "string" && setImages((p) => [...p, r.result as string]);
        r.readAsDataURL(f);
      });
  };

  /* ---------- send ---------- */
  const send = async () => {
    if (busy || (!input.trim() && images.length === 0) || !active) return;
    const text = input.trim();
    const pics = [...images];
    const id = active.id;
    const first = active.messages.length === 0;

    const userMsg: Msg = { role: "user", text, images: pics.length ? pics : undefined, at: Date.now() };
    patchSession(id, (s) => ({
      ...s,
      title: first ? text.slice(0, 48) || "Image" : s.title,
      messages: [...s.messages, userMsg, { role: "assistant", text: "", at: Date.now() }],
    }));
    setInput("");
    setImages([]);
    /* Sending is an explicit "take me to the newest message". */
    setScrolledUp(false);
    if (textarea.current) textarea.current.style.height = "auto";
    setBusy(true);

    const put = (mut: (m: Msg[]) => Msg[]) => patchSession(id, (s) => ({ ...s, messages: mut(s.messages) }));

    try {
      abort.current = new AbortController();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.current.signal,
        body: JSON.stringify({
          messages: [...active.messages, userMsg].map(({ role, text, images }) => ({ role, text, images })),
          power: settings.power,
          contextLimit: settings.contextLimit,
          stream: settings.stream,
          key: accessKey,
        }),
      });

      /*
       * 402 means out of A$. Show the message in the bubble and surface the
       * refill state, rather than a generic error.
       */
      if (!res.ok) {
        const info = await res.json().catch(() => ({}));
        if (res.status === 402) {
          setOutOfCredit(true);
          if (typeof info.balance === "number") setBalance(info.balance);
        }
        throw new Error(info.message || `HTTP ${res.status}`);
      }

      const bal = res.headers.get("X-Aeza-Balance");
      if (bal) {
        const n = parseInt(bal, 10);
        if (!isNaN(n)) {
          setBalance(n);
          setOutOfCredit(n <= 0);
        }
      }

      if (!settings.stream) {
        const data = await res.json();
        put((m) => [...m.slice(0, -1), { ...m[m.length - 1], text: data.text ?? "" }]);
      } else {
        const reader = res.body!.getReader();
        const dec = new TextDecoder();
        let acc = "";
        let thought = "";
        const parse = createFrameParser();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = dec.decode(value, { stream: true });

          /*
           * Frames beginning with \u0001 carry chain-of-thought, the rest is the
           * visible answer. Split per chunk because one read can contain both.
           */
          for (const part of parse(chunk)) {
            if (part.thinking) thought += part.text;
            else acc += part.text;
          }
          put((m) => [
            ...m.slice(0, -1),
            { ...m[m.length - 1], text: acc, thinking: thought || undefined },
          ]);
        }
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      put((m) => [
        ...m.slice(0, -1),
        { ...m[m.length - 1], text: (m[m.length - 1].text || "") + `\n\n_Error: ${(e as Error).message}_` },
      ]);
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const stop = () => {
    abort.current?.abort();
    setBusy(false);
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const grow = () => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  };

  const copy = (k: string, t: string) => {
    navigator.clipboard.writeText(t);
    setCopied(k);
    setTimeout(() => setCopied(null), 1400);
  };

  const clearAll = () => {
    const s = blank();
    setSessions([s]);
    setActiveId(s.id);
    setSuggestions(pickSuggestions());
    localStorage.removeItem(chatsKey);
    setShowSettings(false);
  };

  const resetSettings = () => setSettings(DEFAULTS);

  const time = (at?: number) => {
    const d = at ? new Date(at) : null;
    if (!d || isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const fillSuggestion = (s: string) => {
    setInput(s);
    textarea.current?.focus();
  };

  const preset = POWER_PRESETS[settings.power];

  return (
    <div className="relative flex h-dvh overflow-hidden" style={{ background: "var(--bg)" }}>
      <div className="watermark" />
      <div className="grain" />

      {drawer && (
        <div className="fixed inset-0 z-30 bg-black/60 a-in md:hidden" onClick={() => setDrawer(false)} />
      )}

      {/* ================= sidebar ================= */}
      <aside
        className={`sidebar z-40 flex shrink-0 flex-col glass ${collapsed ? "w-[72px]" : "w-[272px]"}
          max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:w-[272px] max-md:transition-transform max-md:duration-300
          ${drawer ? "max-md:translate-x-0" : "max-md:-translate-x-full"}`}
      >
        {/*
          The rail toggle is the three-line button on the LEFT of the name.
          Collapsed, it becomes the only thing in the row, centred — the logo
          is still shown beside it when open.
        */}
        <div className={`flex items-center gap-1 ${collapsed ? "justify-center flex-col gap-2 px-2" : "px-2.5"} pt-4 pb-3`}>
          <button
            onClick={() => {
              if (window.matchMedia("(max-width: 767px)").matches) setDrawer(false);
              else setCollapsed((c) => !c);
            }}
            className="rail-toggle grid h-9 w-9 shrink-0 place-items-center rounded-lg transition hover:bg-black/5 dark:hover:bg-white/10 active:scale-90"
            style={{ color: "var(--ink-soft)" }}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            <span className="flex flex-col gap-[3.5px]">
              <span className="block h-[2px] w-[16px] rounded-full bg-current" />
              <span className="block h-[2px] w-[16px] rounded-full bg-current" />
              <span className="block h-[2px] w-[16px] rounded-full bg-current" />
            </span>
          </button>

          {collapsed ? (
            <Avatar size={30} />
          ) : (
            <>
              <Avatar size={32} />
              <div className="min-w-0 flex-1 a-in">
                <div className="text-[14px] font-bold leading-none tracking-tight" style={{ color: "var(--ink)" }}>
                  AEZA<span style={{ color: "var(--brown-2)" }}> AI</span>
                </div>
                <div className="mt-1 text-[10px] font-medium uppercase tracking-[0.13em]" style={{ color: "var(--ink-faint)" }}>
                  unfiltered
                </div>
              </div>
            </>
          )}
        </div>

        {/* new chat */}
        <div className="px-3 pb-2">
          <button
            onClick={newChat}
            className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-white transition hover:brightness-110 active:scale-[0.98] ${collapsed ? "justify-center px-0" : ""}`}
            style={{ background: "linear-gradient(145deg,#a06a33,#6b4226)", boxShadow: "0 6px 20px -8px var(--glow)" }}
            title="New chat"
            aria-label="Start new chat"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="transition-transform group-hover:rotate-90">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {!collapsed && <span className="max-md:inline">New chat</span>}
          </button>
        </div>

        {/* history */}
        <div className="thin flex-1 overflow-y-auto px-2 pb-2">
          {!collapsed && sessions.length > 0 && (
            <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
              Chats
            </div>
          )}
          {sessions.map((s) => (
            <div key={s.id} className="group/row relative mb-0.5">
              <button
                onClick={() => {
                  setActiveId(s.id);
                  setDrawer(false);
                }}
                className={`relative flex w-full items-center gap-2.5 rounded-lg text-[12.5px] transition ${
                  collapsed ? "justify-center py-2.5" : "py-2 pl-2.5 pr-8"
                }`}
                style={
                  s.id === activeId
                    ? { background: "color-mix(in srgb, var(--brown) 26%, transparent)", color: "var(--ink)" }
                    : { color: "var(--ink-soft)" }
                }
                title={s.title}
              >
                {collapsed ? (
                  <span className="text-[10px] font-bold uppercase" style={{ color: s.id === activeId ? "var(--brown-2)" : "var(--ink-faint)" }}>
                    {(s.title || "·").slice(0, 2)}
                  </span>
                ) : (
                  <>
                    <span
                      className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full opacity-0 transition-opacity"
                      style={{ background: "var(--brown-2)", opacity: s.id === activeId ? 1 : 0 }}
                    />
                    <span className="truncate">{s.title}</span>
                  </>
                )}
              </button>
              {!collapsed && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteChat(s.id);
                  }}
                  className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md opacity-0 transition group-hover/row:opacity-100 hover:bg-white/5 hover:text-red-400"
                  style={{ color: "var(--ink-faint)" }}
                  title="Delete chat"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          ))}
        </div>

        {/* footer */}
        <div className="border-t px-2 py-2.5" style={{ borderColor: "var(--line)" }}>
          <button
            onClick={() => setShowSettings(true)}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition hover:bg-white/5 ${collapsed ? "justify-center" : ""}`}
            style={{ color: "var(--ink-soft)" }}
            title="Settings"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v2.6M12 18.9v2.6M4.4 4.4l1.9 1.9M17.7 17.7l1.9 1.9M2.5 12h2.6M18.9 12h2.6M4.4 19.6l1.9-1.9M17.7 6.3l1.9-1.9" />
            </svg>
            {!collapsed && "Settings"}
          </button>
          <button
            onClick={onLogout}
            className={`mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] text-red-400 transition hover:bg-red-500/10 ${collapsed ? "justify-center" : ""}`}
            title="Log out"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            {!collapsed && "Log out"}
          </button>
        </div>
      </aside>

      {/* ================= main ================= */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 px-3 md:px-5">
          {/*
            Hamburger: three stacked bars, drawn with divs rather than a path so
            the spacing is exact and it matches the Discord-style icon.
          */}
          <button
            onClick={() => setDrawer(true)}
            className="ibtn md:hidden"
            aria-label="Open menu"
          >
            <span className="flex flex-col gap-[4px]">
              <span className="block h-[2px] w-[17px] rounded-full bg-current" />
              <span className="block h-[2px] w-[17px] rounded-full bg-current" />
              <span className="block h-[2px] w-[17px] rounded-full bg-current" />
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium leading-tight" style={{ color: "var(--ink)" }}>
              {isEmpty ? "New chat" : active?.title}
            </div>
            <div className="text-[10.5px] leading-tight" style={{ color: "var(--ink-faint)" }}>
              {busy ? "thinking…" : isEmpty ? "no filters, no lectures" : `${active?.messages.length ?? 0} messages`}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {/* A$ balance badge — live from the server, refills from Discord */}
            <button
              onClick={refreshBalance}
              className="mr-1 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition hover:brightness-110"
              style={{
                background: "color-mix(in srgb, var(--brown-2) 16%, transparent)",
                border: "1px solid var(--line-strong)",
                color: "var(--brown-2)",
              }}
              title="Your A$ balance — click to refresh"
            >
              <span className="text-[12px]">◈</span>
              <span className="tabular-nums">{balance === null ? "—" : balance.toLocaleString()}</span>
              <span className="opacity-60">A$</span>
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="ibtn setting-btn"
              aria-label="Settings"
              title="Settings"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                <path d="M4 7h16M4 12h16M4 17h16" />
                <circle cx="9" cy="7" r="2.1" fill="var(--bg)" />
                <circle cx="15" cy="12" r="2.1" fill="var(--bg)" />
                <circle cx="8" cy="17" r="2.1" fill="var(--bg)" />
              </svg>
            </button>
          </div>
        </header>

        {/* messages */}
        {/*
          pb is only as tall as the composer plus a small gap — previously 176px
          which left a large dead zone under the last message.
        */}
        <div ref={scrollRef} onScroll={onScroll} className="thin flex-1 overflow-y-auto px-4 md:px-6">
          {/*
            pb clears the composer plus a breath of air. The composer is ~61px
            and sits 12px off the bottom, so 72px lands the last line just above
            it — anything larger lets the page scroll into dead space.
          */}
          <div className="mx-auto flex max-w-[780px] flex-col gap-6 pb-[72px] pt-1">
            {isEmpty ? (
              <div className="mt-[10vh] a-rise">
                <div className="flex justify-center">
                  <Avatar size={72} />
                </div>
                <h1 className="mt-6 text-center text-[28px] font-semibold tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
                  What are we building?
                </h1>
                <p className="mt-2 text-center text-[13.5px]" style={{ color: "var(--ink-soft)" }}>
                  No filters, no lectures. Ask anything.
                </p>

                <div className="mx-auto mt-9 grid max-w-[620px] gap-2 sm:grid-cols-2">
                  {suggestions.map((s, i) => (
                    <button
                      key={s}
                      onClick={() => fillSuggestion(s)}
                      className="group/card flex items-start gap-3 rounded-2xl px-4 py-3.5 text-left transition duration-200 hover:-translate-y-0.5 glass a-rise"
                      style={{ color: "var(--ink-soft)", animationDelay: `${i * 55 + 70}ms` }}
                    >
                      <span
                        className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg transition"
                        style={{ background: "color-mix(in srgb, var(--brown) 22%, transparent)", color: "var(--brown-2)" }}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                          <path d="M5 12h14M13 6l6 6-6 6" />
                        </svg>
                      </span>
                      <span className="text-[12.5px] leading-snug">{s}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              active?.messages.map((m, i) => {
                const last = i === active.messages.length - 1;
                const key = `${active.id}-${i}`;
                if (m.role === "user") {
                  return (
                    <div key={key} className="flex justify-end a-bubble">
                      <div className="max-w-[82%]">
                        <div
                          className="rounded-[20px] rounded-br-lg px-4 py-2.5 text-[14px] leading-relaxed text-white"
                          style={{ background: "linear-gradient(150deg,#a06832,#6b4226)", boxShadow: "0 10px 26px -14px var(--glow)" }}
                        >
                          {m.images && (
                            <div className="mb-2 flex flex-wrap gap-2">
                              {m.images.map((src, j) => (
                                <img key={j} src={src} alt="" className="h-28 w-28 rounded-xl border border-white/25 object-cover" />
                              ))}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap">{m.text}</div>
                        </div>
                        <div className="mt-1 pr-1 text-right text-[10px]" style={{ color: "var(--ink-faint)" }}>
                          {time(m.at)}
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={key} className="group flex gap-3 a-bubble">
                    <Avatar size={28} animated={false} className="mt-0.5" />
                    {/*
                      The reply sits on its own soft panel rather than floating in
                      the page. Text alone over a watermark reads as loose; a block
                      gives it an edge and separates one answer from the next.
                    */}
                    <div
                      className="min-w-0 flex-1 rounded-2xl rounded-tl-md px-4 py-3"
                      style={{ background: "var(--surface)", border: "1px solid var(--line)" }}
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-[11px] font-semibold" style={{ color: "var(--brown-2)" }}>AEZA</span>
                        <span className="text-[10px]" style={{ color: "var(--ink-faint)" }}>{time(m.at)}</span>
                      </div>
                      {m.thinking && (
                        <ThinkingPanel
                          text={m.thinking}
                          /*
                           * Open for the whole generation, not just until the
                           * first token: the thought has to stay readable while
                           * the answer writes itself. It folds away when the
                           * stream ends and the "show thinking" link takes over.
                           */
                          live={busy && last}
                          reopened={showThought === key}
                          onHide={() => setShowThought("")}
                        />
                      )}

                      {m.text === "" && busy && last ? (
                        !m.thinking && <div className="thinking py-2"><span className="dots"><i /><i /><i /></span></div>
                      ) : (
                        <>
                          <Markdown text={m.text} />
                          {busy && last && <span className="caret" />}
                        </>
                      )}
                      {m.text && !(busy && last) && (
                        <div className="mt-1.5 flex items-center gap-3 text-[10px]">
                          <button
                            onClick={() => copy(key, m.text)}
                            className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100 hover:underline"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                              <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" />
                            </svg>
                            {copied === key ? "copied" : "copy"}
                          </button>
                          {m.thinking && (
                            <button
                              onClick={() => setShowThought((p) => (p === key ? "" : key))}
                              className="thought-toggle flex items-center gap-1 hover:underline"
                              style={{ color: showThought === key ? "var(--brown-2)" : "var(--ink-faint)" }}
                            >
                              <span className="text-[9px]">✦</span>
                              {showThought === key ? "hide thinking" : "show thinking"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottom} />
          </div>
        </div>

        {/* ================= composer ================= */}
        {/* A soft fade behind the composer so scrolled-up text dissolves into it. */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-3 pb-3 pt-7 transition-opacity duration-300 md:px-6 md:pb-4"
          style={{
            opacity: scrolledUp && !input && images.length === 0 ? 0.42 : 1,
            background:
              "linear-gradient(to top, color-mix(in srgb, var(--bg) 92%, transparent) 55%, transparent)",
          }}
        >
          <div className="pointer-events-auto mx-auto max-w-[780px]">
            {images.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2 a-pop">
                {images.map((src, i) => (
                  <div key={i} className="group/img relative">
                    <img src={src} alt="" className="h-14 w-14 rounded-xl border object-cover" style={{ borderColor: "var(--line-strong)" }} />
                    <button
                      onClick={() => setImages((p) => p.filter((_, j) => j !== i))}
                      className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-red-500 text-[10px] text-white opacity-0 transition-opacity group-hover/img:opacity-100"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="composer gline rounded-[24px] p-2 pl-2 transition-all duration-300 hover:!opacity-100 focus-within:!opacity-100">
              <div className="flex items-end gap-1">
                <button
                  onClick={() => fileInput.current?.click()}
                  title="Attach image"
                  className="ibtn mb-0.5"
                  style={{ color: "var(--brown-2)" }}
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    pickImages(e.target.files);
                    e.target.value = "";
                  }}
                />

                <textarea
                  ref={textarea}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    grow();
                  }}
                  onKeyDown={onKey}
                  rows={1}
                  placeholder="Message AEZA…"
                  className="max-h-[220px] flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[14.5px] leading-relaxed outline-none"
                  style={{ color: "var(--ink)" }}
                />

                {/* power selector */}
                <div className="relative mb-1">
                  <button
                    onClick={() => setPowerOpen((v) => !v)}
                    className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-semibold transition hover:bg-white/5"
                    style={{ color: "var(--brown-2)", border: "1px solid var(--line)" }}
                    title="AI power"
                  >
                    {preset.label}
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className={`transition-transform ${powerOpen ? "rotate-180" : ""}`}>
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {powerOpen && (
                    <>
                      <div className="fixed inset-0 z-30" onClick={() => setPowerOpen(false)} />
                      <div
                        className="absolute bottom-full right-0 z-40 mb-2 w-60 rounded-2xl border p-1.5 a-pop"
                        style={{ background: "var(--surface-solid)", borderColor: "var(--line-strong)", boxShadow: "0 22px 60px -16px rgba(0,0,0,0.8)" }}
                      >
                        {POWERS.map((p) => (
                          <button
                            key={p}
                            onClick={() => {
                              patch({ power: p });
                              setPowerOpen(false);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/5"
                          >
                            <span
                              className="grid h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ background: p === settings.power ? "var(--brown-2)" : "var(--line-strong)" }}
                            />
                            <span className="flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="text-[12px] font-medium" style={{ color: "var(--ink)" }}>{POWER_PRESETS[p].label}</span>
                                {p === RECOMMENDED_POWER && (
                                  <span
                                    className="rounded-full px-1.5 py-[1px] text-[8.5px] font-bold uppercase tracking-wide"
                                    style={{ background: "var(--brown-2)", color: "#fff" }}
                                  >
                                    Recommended
                                  </span>
                                )}
                              </span>
                              <span className="block text-[10px]" style={{ color: "var(--ink-faint)" }}>{POWER_PRESETS[p].hint}</span>
                            </span>
                            {p === settings.power && (
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#c99a5f" strokeWidth="3" strokeLinecap="round">
                                <path d="m5 13 4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {busy ? (
                  <button
                    onClick={stop}
                    title="Stop"
                    className="mb-1 grid h-9 w-9 place-items-center rounded-full text-white"
                    style={{ background: "linear-gradient(145deg,#a06a33,#6b4226)" }}
                  >
                    <span className="h-3 w-3 rounded-[3px] bg-white" />
                  </button>
                ) : (
                  <button
                    onClick={send}
                    disabled={!input.trim() && images.length === 0}
                    title="Send"
                    className="send-btn mb-1 grid h-9 w-9 place-items-center rounded-full text-white transition disabled:opacity-30 enabled:hover:brightness-110 enabled:active:scale-90"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 19V5M5 12l7-7 7 7" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 text-center text-[10px]" style={{ color: "var(--ink-faint)" }}>
              {outOfCredit ? (
                <a
                  href={process.env.NEXT_PUBLIC_DISCORD_INVITE || "https://discord.gg/SWbUFCW8uT"}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--brown-2)" }}
                >
                  Out of A$ — join the Discord to refill
                </a>
              ) : (
                "AEZA AI · no filters, no lectures"
              )}
            </p>
          </div>
        </div>
      </main>

      <SettingsPanel
        open={showSettings}
        settings={settings}
        onChange={patch}
        onReset={resetSettings}
        onClearChats={clearAll}
        onClose={() => setShowSettings(false)}
      />
    </div>
  );
}
