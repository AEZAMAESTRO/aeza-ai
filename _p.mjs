import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));
const OpenAI = (await import("openai")).default;
const c = new OpenAI({ apiKey: env.SANDBASE_API_KEY, baseURL: env.SANDBASE_BASE_URL });
try { const r = await c.chat.completions.create({ model: "deepseek/deepseek-v4-flash", messages: [{ role: "user", content: "ok" }], max_tokens: 3 }); console.log("UP"); }
catch (e) { console.log("DOWN", e.status); }
