"use client";

import { useEffect, useState } from "react";
import Avatar from "./Avatar";
import { applyTheme, readStoredTheme } from "@/lib/settings";

export default function Login({ onLogin }: { onLogin: (key: string) => void }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);

  /* The login screen follows whatever theme the user picked last time. */
  useEffect(() => {
    applyTheme(readStoredTheme());
  }, []);

  /*
   * Real validation: only keys issued by the Discord bot exist on disk, so a
   * random string gets "invalid key".
   */
  const handleLogin = async () => {
    if (!key.trim()) {
      setError("Please enter a key.");
      return;
    }
    setChecked(true);
    setError("");
    try {
      const r = await fetch("/api/keys/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: key.trim() }),
      });
      const j = await r.json();
      if (!r.ok || !j.valid) {
        setError(
          j.error === "revoked"
            ? "This key was revoked."
            : "Invalid key. Grab one from the Discord server."
        );
        setChecked(false);
        return;
      }
      onLogin(key.trim());
    } catch {
      setError("Couldn't reach the server. Try again.");
      setChecked(false);
    }
  };

  return (
    <div
      className="min-h-dvh flex items-center justify-center relative overflow-hidden"
      style={{
        backgroundImage: "url(/tuwaiq.jpg)",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {/* Warm brown overlay with slow zoom for depth */}
      <div
        className="absolute inset-0"
        style={{ background: "linear-gradient(to bottom, rgba(61,43,31,0.55), rgba(61,43,31,0.75))" }}
      />
      {/* floating brand glow */}
      <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full opacity-20 blur-3xl a-in" style={{ background: "#a0724a" }} />
      <div className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full opacity-15 blur-3xl a-in" style={{ background: "#6b4226" }} />
      <div className="relative z-10 mx-4 w-full max-w-sm a-up">
        <div className="gline rounded-3xl p-8 backdrop-blur-xl"
          style={{ background: "var(--surface-solid)", boxShadow: "0 24px 70px rgba(45,28,18,0.4)" }}>
          <div className="mb-4 flex justify-center">
            <Avatar size={64} />
          </div>
          <h1 className="text-4xl font-extrabold text-center mb-1 tracking-tight" style={{ color: "var(--ink)" }}>
            AEZA <span style={{ color: "var(--brown-2)" }}>AI</span>
          </h1>
          <p className="text-center text-sm mb-6" style={{ color: "var(--brown-2)" }}>
            No filters, no lectures.
          </p>
          <input
            type="password"
            value={key}
            onChange={(e) => { setKey(e.target.value); setError(""); }}
            onKeyDown={(e) => e.key === "Enter" && !checked && handleLogin()}
            placeholder="AEZA-XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            className="mb-2 w-full rounded-xl px-4 py-3 outline-none focus:ring-2"
            style={{
              background: "var(--bg-2)",
              border: "1px solid var(--line-strong)",
              color: "var(--ink)",
            }}
          />
          {error && <p className="text-red-600 text-sm mb-2">{error}</p>}
          <button
            onClick={handleLogin}
            disabled={checked}
            className="w-full rounded-xl py-3 font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
            style={{ background: "linear-gradient(140deg,#8b5a2b,#6b4226)", boxShadow: "0 8px 26px -8px rgba(139,90,43,0.6)" }}
          >
            {checked ? "Checking…" : "Log in"}
          </button>
          <p className="text-xs text-center mt-4" style={{ color: "var(--ink-faint)" }}>
            To get a key, join the Discord server:{" "}
            <a
              href="https://discord.gg/SWbUFCW8uT"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:opacity-70"
            >
              https://discord.gg/SWbUFCW8uT
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
