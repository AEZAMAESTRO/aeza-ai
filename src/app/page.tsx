"use client";

import { useEffect, useState } from "react";
import Login from "@/components/Login";
import Chat from "@/components/Chat";

export default function Home() {
  const [key, setKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // First paint is prerendered (no key). Read storage once, then settle.
    const stored = localStorage.getItem("aeza_key");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKey(stored);
    setReady(true);
  }, []);

  if (!ready) {
    return <div className="grid min-h-dvh place-items-center" style={{ background: "var(--bg)" }} />;
  }

  return key ? (
    <Chat accessKey={key} onLogout={() => { localStorage.removeItem("aeza_key"); setKey(null); }} />
  ) : (
    <Login onLogin={(k) => { localStorage.setItem("aeza_key", k); setKey(k); }} />
  );
}
