"use client";

import { useState } from "react";

/*
 * Deliberately small markdown renderer: fences, headings, lists, inline code,
 * bold/italic, links. No third-party dependency, no HTML injection.
 */

/*
 * The model occasionally fuses a word to a number ("about7-10 days"). Splitting
 * it at render time is safer than at stream time, where a partial token can
 * change on the next chunk. A word boundary plus three lowercase letters keeps
 * identifiers ("myVar2"), units ("mp3") and code ("lua_pcall") intact.
 */
const unfuse = (s: string) => s.replace(/(\b[a-z]{3,})(?=\d)/g, "$1 ");

function inline(text: string, keyBase: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;

  while ((m = re.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const key = `${keyBase}-i${i++}`;
    if (m[1]) nodes.push(<code key={key}>{m[1].slice(1, -1)}</code>);
    else if (m[2]) nodes.push(<strong key={key}>{m[2].slice(2, -2)}</strong>);
    else if (m[3]) nodes.push(<em key={key}>{m[3].slice(1, -1)}</em>);
    else if (m[4]) {
      const label = m[4].slice(1, m[4].indexOf("]"));
      nodes.push(<a key={key} href={m[5]} target="_blank" rel="noreferrer">{label}</a>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) nodes.push(unfuse(text.slice(last)));
  return nodes;
}

function CodeFence({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-white/10" style={{ background: "#221a13" }}>
      <div className="flex items-center justify-between px-3.5 py-1.5 text-[11px]" style={{ color: "#a8927a" }}>
        <span className="font-mono" style={{ color: "#a8927a" }}>{lang || "code"}</span>
        <button
          onClick={() => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1300); }}
          className="rounded px-1.5 py-0.5 opacity-60 hover:opacity-100 hover:bg-white/10"
        >
          {copied ? "copied" : "copy"}
        </button>
      </div>
      <pre className="!m-0 !rounded-none !border-0"><code>{code}</code></pre>
    </div>
  );
}

function Block({ text, k }: { text: string; k: string }) {
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    out.push(
      <Tag key={`${k}-l${out.length}`}>
        {list.items.map((it, idx) => <li key={idx}>{inline(it, `${k}-li${idx}`)}</li>)}
      </Tag>
    );
    list = null;
  };

  lines.forEach((line, idx) => {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    const ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);

    if (h) { flush(); const Tag = (`h${h[1].length}`) as "h1"; out.push(<Tag key={`${k}-h${idx}`}>{inline(h[2], `${k}-h${idx}`)}</Tag>); return; }
    if (ol) { if (!list || !list.ordered) { flush(); list = { ordered: true, items: [] }; } list.items.push(ol[2]); return; }
    if (ul) { if (!list || list.ordered) { flush(); list = { ordered: false, items: [] }; } list.items.push(ul[1]); return; }
    if (!line.trim()) { flush(); return; }
    flush();
    out.push(<p key={`${k}-p${idx}`}>{inline(line, `${k}-p${idx}`)}</p>);
  });
  flush();
  return <>{out}</>;
}

export default function Markdown({ text }: { text: string }) {
  const parts = text.split(/```(\w*)\n?([\s\S]*?)(?:```|$)/g);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]?.trim()) out.push(<Block key={`b${i}`} text={parts[i]} k={`b${i}`} />);
    if (parts[i + 2] !== undefined && parts[i + 2] !== "") {
      out.push(<CodeFence key={`f${i}`} lang={parts[i + 1]} code={parts[i + 2].replace(/\n$/, "")} />);
    }
  }
  return <div className="msg">{out}</div>;
}
