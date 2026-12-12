import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)]}));
const H = { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` };
const u = await (await fetch("https://discord.com/api/v10/users/@me", { headers: H })).json();
console.log("bot identity:", u.username, u.id ? "ok" : "FAIL");
const cmds = await (await fetch(`https://discord.com/api/v10/applications/${env.DISCORD_APP_ID}/guilds/${env.DISCORD_GUILD_ID}/commands`, { headers: H })).json();
console.log("commands still registered:", cmds.length);
