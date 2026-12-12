/*
 * Rebuilds the AEZA AI server: role hierarchy, emoji categories, channel
 * structure, and per-role permissions.
 *
 * Run: node bot/redesign.mjs
 * Safe to re-run — everything is matched by name.
 */

import fs from "node:fs";
import path from "node:path";
import { Client, GatewayIntentBits, ChannelType, PermissionsBitField } from "discord.js";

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

const P = PermissionsBitField.Flags;
const VIEW = P.ViewChannel;
const SEND = P.SendMessages;
const HIST = P.ReadMessageHistory;
const REACT = P.AddReactions;
const FILE = P.AttachFiles;
const EMBED = P.EmbedLinks;
const EXT = P.UseExternalEmojis;
const MANAGE_MSG = P.ManageMessages;
const THREADS = P.CreatePublicThreads | P.SendMessagesInThreads;

/* --------------------------------------------------------------- role plan
 * Order matters: Discord renders highest first. Colours run dark → light so
 * the member list looks deliberate instead of random.
 */
const ROLES = [
  { name: "Founder", color: 0xd8a24a, perms: [P.Administrator], hoist: true, mention: false },
  { name: "Admin", color: 0xb9803f, perms: [P.Administrator], hoist: true, mention: true },
  { name: "Moderator", color: 0x8a5426, perms: [VIEW, SEND, HIST, MANAGE_MSG, P.ModerateMembers, P.KickMembers, P.ManageThreads, THREADS, P.ViewAuditLog], hoist: true, mention: true },
  { name: "Support", color: 0x7a4f28, perms: [VIEW, SEND, HIST, MANAGE_MSG, P.ManageThreads, THREADS], hoist: true, mention: true },
  { name: "Designer", color: 0x9c6b3c, perms: [VIEW, SEND, HIST, FILE, EMBED, EXT, REACT], hoist: false, mention: true },
  { name: "Booster", color: 0xc9a06a, perms: [VIEW, SEND, HIST, FILE, EMBED, EXT, REACT, P.ChangeNickname], hoist: true, mention: true },
  { name: "Premium", color: 0xbfa37a, perms: [VIEW, SEND, HIST, FILE, EMBED, EXT, REACT, THREADS], hoist: true, mention: true },
  { name: "Verified", color: 0x6b4226, perms: [VIEW, SEND, HIST, REACT, EXT, FILE, EMBED, THREADS], hoist: true, mention: false },
  { name: "Unverified", color: 0x9c8b7c, perms: [], hoist: false, mention: false },
];

/* ------------------------------------------------------------ channel plan */
const LAYOUT = [
  {
    category: "🛡️ VERIFY",
    everyone: { allow: [VIEW, HIST], deny: [] },
    channels: [
      { name: "verify", topic: "Read the rules, then press the button.", verifyOnly: true },
      { name: "rules", topic: "The rules. Short.", readOnly: true },
    ],
  },
  {
    category: "📌 INFORMATION",
    channels: [
      { name: "announcements", topic: "Product news and updates.", readOnly: true },
      { name: "pricing", topic: "A$ packs and per-message costs.", readOnly: true },
      { name: "changelog", topic: "What changed, and when.", readOnly: true },
    ],
  },
  {
    category: "💬 COMMUNITY",
    channels: [
      { name: "general", topic: "Anything goes. Be decent." },
      { name: "aeza-clips", topic: "Post what you built with AEZA." },
      { name: "suggestions", topic: "One idea per message. React to vote." },
      { name: "off-topic", topic: "Not about AEZA. Still be decent." },
    ],
  },
  {
    category: "🎫 SUPPORT",
    channels: [
      { name: "ticket", topic: "Open a private ticket with staff.", ticketPanel: true, readOnly: true },
    ],
  },
  {
    category: "🔧 STAFF",
    staffOnly: true,
    channels: [
      { name: "staff-chat", topic: "Internal." },
      { name: "bot-cmds", topic: "Run /gen, /refill, /keyinfo, /servinfo here." },
      { name: "logs", topic: "Join/leave and mod actions.", staffReadOnly: true },
    ],
  },
];

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

const byName = (coll, n) => coll.find((x) => x.name === n);

async function ensureRole(guild, spec) {
  let role = byName(guild.roles.cache, spec.name);
  if (role) {
    await role.setPermissions(spec.perms).catch(() => {});
    await role.setColor(spec.color).catch(() => {});
    await role.setHoist(spec.hoist).catch(() => {});
    await role.setMentionable(spec.mention).catch(() => {});
    return role;
  }
  role = await guild.roles.create({
    name: spec.name,
    colors: { primaryColor: spec.color },
    hoist: spec.hoist,
    mentionable: spec.mention,
    permissions: spec.perms,
    reason: "AEZA redesign",
  });
  console.log(`  + role ${spec.name}`);
  return role;
}

async function ensureCategory(guild, name, overwrites) {
  let cat = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === name);
  if (cat) {
    await cat.permissionOverwrites.set(overwrites).catch(() => {});
    return cat;
  }
  cat = await guild.channels.create({ name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites });
  console.log(`  + ${name}`);
  return cat;
}

client.once("clientReady", async () => {
  const guild = client.guilds.cache.get(GUILD);
  if (!guild) {
    console.error("guild not found");
    process.exit(1);
  }
  console.log(`\nRedesigning ${guild.name}\n`);

  await guild.roles.fetch();
  const everyone = guild.roles.everyone;
  const me = guild.members.me;

  /* ---------------------------------------------------------------- roles */
  console.log("Roles:");
  const R = {};
  // Create lowest first so Discord's position ordering ends up correct.
  for (const spec of [...ROLES].reverse()) R[spec.name] = await ensureRole(guild, spec);

  // Position them so Founder is top, Unverified just above @everyone.
  try {
    await guild.roles.setPositions(
      [...ROLES].reverse().map((s) => ({ role: R[s.name].id, position: 1 }))
    );
  } catch {
    /* positions are cosmetic; ignore */
  }

  const ownerRole = guild.members.cache.get(OWNER);
  if (ownerRole) {
    for (const n of ["Founder", "Admin"]) {
      if (!ownerRole.roles.cache.has(R[n].id)) await ownerRole.roles.add(R[n], "server owner").catch(() => {});
    }
    console.log(`  · ${ownerRole.user.tag} → Founder`);
  } else {
    const m = await guild.members.fetch(OWNER).catch(() => null);
    if (m) {
      for (const n of ["Founder", "Admin"]) await m.roles.add(R[n], "server owner").catch(() => {});
      console.log(`  · ${m.user.tag} → Founder`);
    }
  }

  /* ----------------------------------------------------------- permissions */
  console.log("\nPermissions:");
  // @everyone sees nothing at base; Verified is granted access.
  await everyone.setPermissions([]).catch(() => {});
  await R.Unverified.setPermissions([]).catch(() => {});

  /* ------------------------------------------------------------- channels */
  console.log("\nChannels:");
  const created = {};

  for (const block of LAYOUT) {
    const staff = !!block.staffOnly;
    const catOW = [
      { id: everyone.id, deny: [VIEW] },
      { id: me.id, allow: [VIEW, SEND, HIST, MANAGE_MSG, P.ManageChannels] },
    ];
    if (staff) {
      catOW.push({ id: R.Founder.id, allow: [VIEW, SEND, HIST] });
      catOW.push({ id: R.Admin.id, allow: [VIEW, SEND, HIST] });
      catOW.push({ id: R.Moderator.id, allow: [VIEW, SEND, HIST] });
      catOW.push({ id: R.Support.id, allow: [VIEW, SEND, HIST] });
      catOW.push({ id: R.Verified.id, deny: [VIEW] });
    } else {
      catOW.push({ id: R.Verified.id, allow: [VIEW, HIST] });
      catOW.push({ id: R.Unverified.id, deny: [VIEW] });
    }

    const cat = await ensureCategory(guild, block.category, catOW);
    created[block.category] = cat;

    for (const spec of block.channels) {
      let ch = guild.channels.cache.find(
        (c) => c.type === ChannelType.GuildText && c.name === spec.name && c.parentId === cat.id
      );

      const ow = [{ id: me.id, allow: [VIEW, SEND, HIST, MANAGE_MSG] }];

      if (block.category.includes("VERIFY")) {
        if (spec.name === "verify") {
          ow.push({ id: everyone.id, allow: [VIEW, HIST] });
          ow.push({ id: R.Unverified.id, allow: [VIEW, HIST], deny: [SEND] });
          ow.push({ id: R.Verified.id, deny: [VIEW] });
        } else {
          // rules: readable but not writable by members
          ow.push({ id: R.Unverified.id, allow: [VIEW, HIST], deny: [SEND] });
          ow.push({ id: R.Verified.id, allow: [VIEW, HIST], deny: [SEND] });
        }
      } else if (staff) {
        ow.push({ id: R.Verified.id, deny: [VIEW] });
        const ro = !!spec.staffReadOnly;
        for (const n of ["Founder", "Admin", "Moderator", "Support"]) {
          ow.push({ id: R[n].id, allow: [VIEW, HIST, ...(ro ? [] : [SEND])], ...(ro ? { deny: [SEND] } : {}) });
        }
      } else if (spec.readOnly) {
        ow.push({ id: R.Verified.id, allow: [VIEW, HIST, REACT], deny: [SEND] });
        for (const n of ["Founder", "Admin", "Moderator", "Support"]) ow.push({ id: R[n].id, allow: [VIEW, SEND, HIST] });
      } else {
        ow.push({ id: R.Verified.id, allow: [VIEW, SEND, HIST, REACT, EXT, FILE, EMBED, THREADS] });
        ow.push({ id: R.Premium.id, allow: [VIEW, SEND, HIST, FILE, EMBED] });
        ow.push({ id: R.Booster.id, allow: [VIEW, SEND, HIST, FILE, EMBED] });
      }

      if (!ch) {
        ch = await guild.channels.create({
          name: spec.name,
          type: ChannelType.GuildText,
          parent: cat.id,
          topic: spec.topic ?? null,
          permissionOverwrites: ow,
        });
        console.log(`  + #${spec.name}`);
      } else {
        await ch.permissionOverwrites.set(ow).catch(() => {});
        if (spec.topic) await ch.setTopic(spec.topic).catch(() => {});
        console.log(`  · #${spec.name}`);
      }
      created[spec.name] = ch;
    }
  }

  /* ------------------------------------------------------ delete old ones */
  console.log("\nCleanup:");
  const keep = new Set(Object.values(created).map((c) => c.id));
  const dropChannels = ["welcome", "showcase", "help", "bug-reports", "open-a-ticket"];
  for (const n of dropChannels) {
    const ch = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === n);
    if (ch && !keep.has(ch.id)) {
      await ch.delete().catch(() => {});
      console.log(`  - #${n}`);
    }
  }
  for (const catName of ["INFORMATION", "COMMUNITY", "SUPPORT", "STAFF", "VERIFY"]) {
    const cat = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === catName);
    if (cat && cat.children.cache.size === 0) {
      await cat.delete().catch(() => {});
      console.log(`  - category ${catName}`);
    }
  }

  console.log("\nDone.\n");
  process.exit(0);
});

client.login(TOKEN);
