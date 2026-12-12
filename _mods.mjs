import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));
const r = await fetch(env.SANDBASE_BASE_URL + "/models", { headers: { Authorization: `Bearer ${env.SANDBASE_API_KEY}` } });
const j = await r.json();
const ids = j.data.map(m => m.id);
console.log("total", ids.length);
console.log("deepseek:", ids.filter(i => i.includes("deepseek")).join(", "));
console.log("vision:", ids.filter(i => /vision|vl|image/.test(i)).join(", "));
