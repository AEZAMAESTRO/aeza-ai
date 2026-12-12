/*
 * Live news lookup for "what happened yesterday"-style questions.
 *
 * The model has no browsing and its training stops long before today, so any
 * question about a recent event was answered by invention — it once gave a
 * confident 2-1 Al-Hilal score for a match that was actually a 2-2 draw.
 *
 * Google News' RSS endpoint is free, keyless and fast (~400ms), so the API
 * route fetches the handful of headlines matching the user's question and
 * hands them to the model as facts. Everything fails soft: no network, no
 * news, no problem — the model just answers as before.
 */

export interface NewsItem {
  title: string;
  source: string;
  when: string;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/* Question filler — kept out of the search query so results stay relevant. */
const STOP = new Set(
  `a an the and or but if of to in on for with at by from is are was were be been being do does did
   what whats who whom whose when where why how which that this these those it its i you he she they
   we me my your our their there here today yesterday tonight now latest news any about tell show give
   please can could would should will just very really also more most some new happen happened`
    .split(/\s+/)
    .filter(Boolean)
);

/* Words that mean "this needs to be current". */
const RECENCY =
  /\b(yesterday|today|tonight|last night|this week|this morning|last week|latest|news|score|scores|result|results|match|matchday|fixture|who won|winner|standings|transfer|update|happened|happening|currently|right now|recent)\b/i;

/**
 * The search query for a question, or null when the question isn't about
 * anything recent (so ordinary chat pays no latency cost).
 */
export function newsQuery(text: string): string | null {
  if (!text || text.length > 300) return null;
  if (!RECENCY.test(text)) return null;
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
  if (!words.length) return null;
  /* Six words is the sweet spot: enough context, still a tight query. */
  return words.slice(0, 6).join(" ");
}

const cache = new Map<string, { at: number; items: NewsItem[] }>();
const TTL = 10 * 60_000;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const stripTags = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export async function fetchNews(query: string): Promise<NewsItem[]> {
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < TTL) return hit.items;

  try {
    const url =
      "https://news.google.com/rss/search?q=" +
      encodeURIComponent(`${query} when:3d`) +
      "&hl=en-US&gl=US&ceid=US:en";
    const res = await fetch(url, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(4500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const xml = await res.text();

    const items: NewsItem[] = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const block = m[1];
      const title = stripTags(/<title>([\s\S]*?)<\/title>/.exec(block)?.[1] ?? "");
      if (!title) continue;
      const source = stripTags(/<source[^>]*>([\s\S]*?)<\/source>/.exec(block)?.[1] ?? "");
      const pub = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(block)?.[1] ?? "";
      const date = pub ? new Date(pub) : null;
      const when =
        date && !isNaN(date.getTime())
          ? date.toLocaleString("en-GB", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Riyadh",
            })
          : "";
      /* The trailing " - Publisher" duplicates the source field. */
      items.push({ title: title.replace(/\s+-\s+[^-]{2,40}$/, ""), source, when });
      if (items.length >= 6) break;
    }

    cache.set(query, { at: Date.now(), items });
    return items;
  } catch {
    return [];
  }
}

/** The system-prompt block. Empty string when there is nothing to say. */
export function newsBlock(items: NewsItem[]): string {
  if (!items.length) return "";
  const lines = items
    .map((i) => `- ${i.title}${i.source ? ` [${i.source}]` : ""}${i.when ? ` — ${i.when}` : ""}`)
    .join("\n");
  return `LIVE NEWS — real headlines pulled from Google News seconds ago, newest first.
${lines}
`;
}
