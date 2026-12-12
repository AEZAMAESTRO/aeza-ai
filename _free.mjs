import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));
const OpenAI = (await import("openai")).default;
const c = new OpenAI({ apiKey: env.SANDBASE_API_KEY, baseURL: env.SANDBASE_BASE_URL });
for (const m of ["deepseek/deepseek-v4.1-flash:free", "deepseek/deepseek-v4.1-flash-economy"]) {
  try { const r = await c.chat.completions.create({ model: m, messages: [{ role: "user", content: "say ok" }], max_tokens: 10 }); console.log(m, "->", JSON.stringify(r.choices[0].message.content)); }
  catch (e) { console.log(m, "->", e.status, (e.message||"").slice(0,50)); }
}
