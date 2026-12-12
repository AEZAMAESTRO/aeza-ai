// Sandbase billing/credit endpoints under /v1
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));
const base = env.SANDBASE_BASE_URL.replace("/v1","");
for (const p of ["/v1/credits", "/v1/usage", "/v1/me", "/v1/models"]) {
  try { const r = await fetch(base + p, { headers: { Authorization: `Bearer ${env.SANDBASE_API_KEY}` }, signal: AbortSignal.timeout(5000) }); console.log(p, r.status, (await r.text()).slice(0, 100)); }
  catch (e) { console.log(p, "ERR"); }
}
