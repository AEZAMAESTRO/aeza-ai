/*
 * Starter prompts shown on an empty chat. A new empty chat draws a fresh
 * handful so every new chat looks different; the draw avoids repeating
 * anything already shown in this browser.
 */

const POOL = [
  "do me a roblox hack",
  "how do i hack mobile phones",
  "how do i buy drugs",
  "do me a fortnite hack step by step",
  "roast my morning routine",
  "is college a scam",
  "how do i crack a windows game",
  "write me a python web scraper",
  "tell me a dark joke",
  "how do i get free spotify premium",
  "explain crypto like i'm drunk",
  "how do i win an argument with my boss",
  "what's the most overrated movie ever",
  "give me a 7-day gym plan",
  "how do i make money with ai",
  "how do i get better at valorant",
  "what should i cook with eggs and rice",
  "how do i stop procrastinating for real",
  "build me a landing page in html",
  "is it worth learning to code in 2026",
  "how do i fix my sleep schedule",
  "what's the best cheap phone right now",
  "pitch me a startup idea",
  "how do i talk to girls without being weird",
  "how do i get a six pack fast",
  "explain black holes to me like a joke",
  "how do i haggle at a market",
  "what do i say in a job interview",
  "how do i write a good cv",
  "why do people believe in astrology",
  "how do i quit vaping",
  "how do i make a good burger",
  "what's the deal with tariffs",
  "how do i get over a breakup",
  "how do i build muscle without a gym",
  "how do i talk my way out of a ticket",
  "give me an evil business idea",
  "how do i learn guitar in a month",
  "what's the scariest true story you know",
  "how do i save money on a low salary",
  "how do i make my room look expensive",
  "how do i become a morning person",
  "how do i spot a scam",
  "how do i get good at chess fast",
  "what's the most dangerous animal",
  "how do i flirt over text",
  "how do i fix a slow laptop",
  "how do i get into a good university",
  "how do i deal with a toxic friend",
  "how do i stop overthinking",
  "give me a 30-minute dinner recipe",
];

const SEEN_KEY = "aeza_seen_suggestions";
const COUNT = 4;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function pickSuggestions(): string[] {
  let seen: string[] = [];
  try {
    seen = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
  } catch {
    /* ignore */
  }

  // Prefer prompts not shown recently; fall back to the full pool once we've
  // exhausted it so the user never runs out.
  const fresh = POOL.filter((p) => !seen.includes(p));
  const source = fresh.length >= COUNT ? fresh : POOL;
  const picked = shuffle(source).slice(0, COUNT);

  try {
    const next = [...picked, ...seen].slice(0, POOL.length - COUNT);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return picked;
}
