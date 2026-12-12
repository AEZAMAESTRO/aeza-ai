/*
 * Waits for the provider to come back, then runs the soak.
 * Keeps checking every 60s for up to 3 hours.
 */
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));
const OpenAI = (await import("openai")).default;
const c = new OpenAI({ apiKey: env.SANDBASE_API_KEY, baseURL: env.SANDBASE_BASE_URL });
const up = async () => {
  try { await c.chat.completions.create({ model: "deepseek/deepseek-v4-flash", messages: [{ role: "user", content: "ok" }], max_tokens: 2 }); return true; }
  catch { return false; }
};
const deadline = Date.now() + 3 * 60 * 60 * 1000;
for (;;) {
  if (await up()) { console.log(new Date().toISOString(), "provider UP - starting soak"); process.exit(0); }
  console.log(new Date().toISOString(), "still down");
  if (Date.now() > deadline) { console.log("gave up"); process.exit(1); }
  await new Promise(r => setTimeout(r, 60000));
}
