/*
 * Fixes the role hierarchy: explicit permission strings (the Flags-object form
 * silently produced wrong bits), correct ordering, and clean colours.
 *
 * Run: node bot/fix-roles.mjs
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

const TOKEN = env.DISCORD_BOT_TOKEN;
const GUILD = env.DISCORD_GUILD_ID;
const OWNER = env.DISCORD_OWNER_ID;

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

/* Base member rights, repeated in each tier so the role alone is sufficient. */
const MEMBER = ["ViewChannel", "SendMessages", "ReadMessageHistory", "AddReactions", "UseExternalEmojis", "AttachFiles", "EmbedLinks", "CreatePublicThreads", "SendMessagesInThreads"];

/* Highest first. Discord orders by position, so this array is the hierarchy. */
const PLAN = [
  { name: "Founder", color: 0xd8a24a, perms: ["Administrator"], hoist: true, mention: false },
  { name: "Admin", color: 0xc08a4c, perms: ["Administrator"], hoist: true, mention: true },
  { name: "Moderator", color: 0x8a5426, perms: [...MEMBER, "ManageMessages", "ModerateMembers", "KickMembers", "BanMembers", "ManageThreads", "ViewAuditLog"], hoist: true, mention: true },
  { name: "Support", color: 0x7a4f28, perms: [...MEMBER, "ManageMessages", "ManageThreads"], hoist: true, mention: true },
  { name: "Designer", color: 0x9c6b3c, perms: MEMBER, hoist: false, mention: true },
  { name: "Booster", color: 0xc9a06a, perms: [...MEMBER, "ChangeNickname"], hoist: true, mention: true },
  { name: "Premium", color: 0xbfa37a, perms: MEMBER, hoist: true, mention: true },
  { name: "Verified", color: 0x6b4226, perms: MEMBER, hoist: true, mention: false },
  { name: "Unverified", color: 0x9c8b7c, perms: [], hoist: false, mention: false },
];

client.once("clientReady", async () => {
  const g = client.guilds.cache.get(GUILD);
  await g.roles.fetch();
  console.log(`\nFixing roles in ${g.name}\n`);

  const ids = {};
  for (const spec of PLAN) {
    let role = g.roles.cache.find((r) => r.name === spec.name);
    if (!role) {
      role = await g.roles.create({ name: spec.name, colors: { primaryColor: spec.color }, reason: "AEZA roles" });
      console.log(`  + created ${spec.name}`);
    }
    await role.setPermissions(spec.perms, { reason: "AEZA roles" });
    await role.setColor(spec.color);
    await role.setHoist(spec.hoist);
    await role.setMentionable(spec.mention);
    ids[spec.name] = role.id;
    console.log(`  · ${spec.name.padEnd(12)} ${spec.perms.length ? spec.perms.join(",") : "none"}`);
  }

  /* Stack them in order: Founder on top, Unverified just above @everyone. */
  try {
    const positions = PLAN.map((s, i) => ({
      role: ids[s.name],
      position: PLAN.length - i,
    }));
    await g.roles.setPositions(positions);
    console.log("\n  positions set");
  } catch (e) {
    console.log("  ! positions: " + e.message);
  }

  /* Make sure the server owner carries Founder + Admin. */
  const owner = await g.members.fetch(OWNER).catch(() => null);
  if (owner) {
    for (const n of ["Founder", "Admin"]) {
      if (!owner.roles.cache.has(ids[n])) await owner.roles.add(ids[n], "server owner").catch(() => {});
    }
    console.log(`  · ${owner.user.tag} → Founder, Admin`);
  }

  /* Remove the stray "AEZA" role the old setup created. */
  const stray = g.roles.cache.find((r) => r.name === "AEZA");
  if (stray) {
    await stray.delete().catch(() => {});
    console.log("  - deleted stray role AEZA");
  }

  console.log("\nDone.\n");
  process.exit(0);
});

client.login(TOKEN);
