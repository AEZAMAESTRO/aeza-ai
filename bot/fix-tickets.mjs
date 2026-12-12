/*
 * Repairs ticket threads opened before the staff-membership fix.
 *
 * Old threads only contain the opener and the bot: thread.members.add() was
 * given ROLE ids, which Discord answers with 404 "Unknown User", and the
 * `.catch(() => {})` swallowed it. This walks every active ticket thread and
 * adds the real members of each staff role.
 *
 *   node bot/fix-tickets.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { Client, GatewayIntentBits } from "discord.js";

const ROOT = process.cwd();
const env = {
  ...Object.fromEntries(
    (fs.existsSync(path.join(ROOT, ".env.local"))
      ? fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)
      : []
    )
      .filter(Boolean)
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i), l.slice(i + 1)];
      })
  ),
  ...process.env,
};

const STAFF_ROLES = ["Founder", "Admin", "Head Moderator", "Moderator", "Support Lead", "Support"];

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
});

client.once("clientReady", async () => {
  const g = client.guilds.cache.get(env.DISCORD_GUILD_ID);
  await g.members.fetch();
  await g.roles.fetch();

  const ticket = g.channels.cache.find((c) => c.name === "ticket");
  const active = await ticket.threads.fetchActive().catch(() => ({ threads: new Map() }));
  const archived = await ticket.threads.fetchArchived({ limit: 50 }).catch(() => ({ threads: new Map() }));
  const threads = [...active.threads.values(), ...archived.threads.values()];
  console.log(`\n${threads.length} ticket thread(s)\n`);

  for (const thread of threads) {
    const before = await thread.members.fetch().catch(() => new Map());
    const have = new Set(before.keys());
    let added = 0;
    for (const name of STAFF_ROLES) {
      const role = g.roles.cache.find((r) => r.name === name);
      if (!role) continue;
      for (const member of role.members.values()) {
        if (have.has(member.id)) continue;
        have.add(member.id);
        await thread.members.add(member.id).catch(() => {});
        added++;
      }
    }
    console.log(`  ${thread.name} — ${before.size} → ${have.size} (added ${added})${thread.archived ? " [archived]" : ""}`);
  }

  console.log("\nDone.\n");
  process.exit(0);
});

client.login(env.DISCORD_BOT_TOKEN);
