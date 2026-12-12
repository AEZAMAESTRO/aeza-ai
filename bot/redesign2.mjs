/*
 * Full server rebuild: role hierarchy, category/channel structure, permission
 * overwrites, topics, slowmodes, and the two giveaway roles.
 *
 * Run: node bot/redesign2.mjs
 *
 * Idempotent — roles and channels are looked up by name and updated in place,
 * so running it twice does not duplicate anything. Channels the user asked to
 * drop are removed on the way through.
 *
 * Permission strings are explicit on purpose: the Flags-object form silently
 * produced wrong bits in an earlier pass and left Moderator unable to moderate.
 */

import fs from "node:fs";
import path from "node:path";
import { Client, GatewayIntentBits, PermissionsBitField, ChannelType } from "discord.js";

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

/* Everything a normal member can do in a channel they can already see. */
const MEMBER = [
  "ViewChannel",
  "SendMessages",
  "ReadMessageHistory",
  "AddReactions",
  "UseExternalEmojis",
  "UseExternalStickers",
  "EmbedLinks",
  "CreatePublicThreads",
  "SendMessagesInThreads",
];

/*
 * Images are a paid perk.
 *
 * `AttachFiles` is granted to Premium and above only, so Verified members type
 * and link but cannot post pictures. Discord cannot scope a permission to
 * "images only", so this gates every attachment — which is the intent: media is
 * the thing people upgrade for.
 */
const UPLOAD = "AttachFiles";

/*
 * Hierarchy, highest first. `sees` describes the audience in plain words so
 * /servinfo can explain the server without anyone reading a bitfield.
 */
const ROLES = [
  { name: "Founder", color: 0xe8b96b, perms: ["Administrator"], hoist: true, mention: true, sees: "everything, no limits" },
  { name: "Admin", color: 0xd8a24a, perms: ["Administrator"], hoist: true, mention: true, sees: "everything, no limits" },
  {
    name: "Head Moderator",
    color: 0xc08a4c,
    perms: [...MEMBER, UPLOAD, "ManageMessages", "ModerateMembers", "KickMembers", "BanMembers", "ManageThreads", "ViewAuditLog", "MentionEveryone"],
    hoist: true, mention: true,
    sees: "all public + staff, can ban and manage staff",
  },
  {
    name: "Moderator",
    color: 0xa8763f,
    perms: [...MEMBER, UPLOAD, "ManageMessages", "ModerateMembers", "KickMembers", "ManageThreads", "ViewAuditLog"],
    hoist: true, mention: true,
    sees: "all public + staff, can kick and time out",
  },
  {
    name: "Trial Mod",
    color: 0x96683a,
    perms: [...MEMBER, UPLOAD, "ManageMessages", "ModerateMembers"],
    hoist: true, mention: true,
    sees: "all public + staff, can delete and time out",
  },
  {
    name: "Support Lead",
    color: 0x9c6b3c,
    perms: [...MEMBER, UPLOAD, "ManageMessages", "ManageThreads"],
    hoist: true, mention: true,
    sees: "all public + staff, runs tickets",
  },
  {
    name: "Support",
    color: 0x8f6135,
    perms: [...MEMBER, UPLOAD, "ManageThreads"],
    hoist: true, mention: true,
    sees: "all public + staff, answers tickets",
  },
  /* Designer and Clipper post work, so they keep uploads like Premium. */
  { name: "Designer", color: 0xb98a52, perms: [...MEMBER, UPLOAD], hoist: true, mention: true, sees: "all public, posts art" },
  { name: "Clipper", color: 0xc9a06a, perms: [...MEMBER, UPLOAD], hoist: true, mention: true, sees: "all public, posts clips" },
  { name: "Booster", color: 0xff9d6b, perms: [...MEMBER, UPLOAD, "ChangeNickname"], hoist: true, mention: true, sees: "all public, uploads" },
  { name: "Premium", color: 0xbfa37a, perms: [...MEMBER, UPLOAD], hoist: true, mention: true, sees: "all public, uploads" },
  { name: "Verified", color: 0x6b4226, perms: [...MEMBER], hoist: true, mention: false, sees: "all public" },
  { name: "Muted", color: 0x7d7166, perms: ["ViewChannel", "ReadMessageHistory"], hoist: true, mention: false, sees: "all public, cannot talk" },
  { name: "Unverified", color: 0x9c8b7c, perms: [], hoist: true, mention: false, sees: "#verify and #rules only" },
];

const STRUCTURE = [
  {
    category: "START HERE",
    emoji: "📌",
    channels: [
      { name: "welcome", topic: "New members land here. Say hi.", readonly: true },
      { name: "verify", topic: "Press the button. One click, no captcha.", readonly: true },
      { name: "rules", topic: "Six lines. Read them once.", readonly: true },
    ],
  },
  {
    category: "NEWS",
    emoji: "📢",
    channels: [
      { name: "announcements", topic: "Model updates, new features, downtime.", readonly: true },
      { name: "changelog", topic: "Every shipped change, newest first.", readonly: true },
      { name: "pricing", topic: "A$ packs and per-message costs.", readonly: true },
    ],
  },
  {
    category: "COMMUNITY",
    emoji: "💬",
    channels: [
      { name: "general", topic: "Anything goes. Be decent." },
      { name: "aeza-clips", topic: "Post what you built with AEZA — one clip, one line about the prompt.", slow: 45 },
      { name: "suggestions", topic: "One idea per message. React to vote.", slow: 20 },
      { name: "off-topic", topic: "Not about AEZA." },
    ],
  },
  {
    category: "SUPPORT",
    emoji: "🎫",
    channels: [{ name: "ticket", topic: "Pick a category. A private thread opens for you and staff.", readonly: true, thread: true }],
  },
  {
    category: "STAFF",
    emoji: "🔒",
    channels: [
      { name: "staff-chat", topic: "Internal. Members never see this." },
      { name: "bot-cmds", topic: "/gen, /refill, /servinfo. Owner only.", ownerOnly: true },
      { name: "logs", topic: "Joins, leaves, kicks, bans.", readonly: true },
    ],
  },
];

const DROP = ["help", "showcase", "bug-reports", "open-a-ticket", "create-a-ticket"];

/*
 * Overwrite helper. Discord stores one overwrite per role, so adding the same
 * role twice silently drops one of them — this merges allow/deny per id first.
 */
function ow(build) {
  const map = new Map();
  const add = (id, allow = [], deny = []) => {
    if (!id) return;
    const cur = map.get(id) ?? { allow: new Set(), deny: new Set() };
    allow.filter(Boolean).forEach((p) => cur.allow.add(p));
    deny.filter(Boolean).forEach((p) => cur.deny.add(p));
    map.set(id, cur);
  };
  build(add);
  return [...map.entries()].map(([id, v]) => ({
    id,
    allow: [...v.allow].filter((p) => !v.deny.has(p)),
    deny: [...v.deny],
  }));
}

client.once("clientReady", async () => {
  const g = client.guilds.cache.get(GUILD);
  await g.roles.fetch();
  await g.channels.fetch();
  console.log(`\nRebuilding ${g.name}\n`);

  /* ---------------- 1. roles ---------------- */
  const ids = {};
  for (const spec of ROLES) {
    let role = g.roles.cache.find((r) => r.name === spec.name);
    if (!role) {
      role = await g.roles.create({ name: spec.name, colors: { primaryColor: spec.color }, reason: "AEZA hierarchy" });
      console.log(`  + role ${spec.name}`);
    }
    await role.setPermissions(spec.perms, { reason: "AEZA hierarchy" }).catch(() => {});
    await role.setColors({ primaryColor: spec.color }).catch(() => {});
    await role.setHoist(spec.hoist).catch(() => {});
    await role.setMentionable(spec.mention).catch(() => {});
    ids[spec.name] = role.id;
  }
  /*
   * Order the hierarchy. Discord needs the full role list in one call and the
   * bot's own role has to outrank everything it touches, so the bot is moved
   * to the top first — that is what "Missing Permissions" was about.
   */
  const botRole = g.roles.cache.find((r) => r.managed && r.tags?.botId === client.user.id);
  if (botRole) {
    await botRole.setPosition(g.roles.cache.size).catch((e) => console.log("  ! bot position: " + e.message));
    await g.roles.fetch();
  }
  try {
    await g.roles.setPositions(
      [...ROLES.map((s, i) => ({ role: ids[s.name], position: ROLES.length - i })), { role: g.roles.everyone.id, position: 0 }]
    );
    console.log("  · roles ordered");
  } catch (e) {
    console.log("  ! positions: " + e.message);
  }

  /* ---------------- 2. everyone / verified baseline ---------------- */
  const everyone = g.roles.everyone;
  /* No category is public by default; Verified grants the public sections. */
  await everyone.setPermissions([], { reason: "verified gate" }).catch(() => {});

  /* ---------------- 3. drop stale channels ---------------- */
  for (const name of DROP) {
    const ch = g.channels.cache.find((c) => c.name === name);
    if (ch) {
      await ch.delete().catch(() => {});
      console.log(`  - channel ${name}`);
    }
  }

  /* ---------------- 4. categories + channels ---------------- */
  const verified = g.roles.cache.get(ids.Verified);
  const muted = g.roles.cache.get(ids.Muted);
  const unverified = g.roles.cache.get(ids.Unverified);
  const support = g.roles.cache.get(ids.Support);
  const supportLead = g.roles.cache.get(ids["Support Lead"]);
  const trial = g.roles.cache.get(ids["Trial Mod"]);
  const mod = g.roles.cache.get(ids.Moderator);
  const headMod = g.roles.cache.get(ids["Head Moderator"]);
  const admin = g.roles.cache.get(ids.Admin);

  const staffRoles = [support, supportLead, trial, mod, headMod].filter(Boolean);
  const seeAll = [verified, ...staffRoles].filter(Boolean);

  /* Existing old categories get replaced, so their contents move first. */
  for (const c of g.channels.cache.filter((x) => x.type === ChannelType.GuildCategory).values()) {
    const wanted = STRUCTURE.some((s) => c.name.includes(s.category));
    if (!wanted) {
      await c.delete().catch(() => {});
      console.log(`  - category ${c.name}`);
    }
  }

  for (const [ci, block] of STRUCTURE.entries()) {
    let cat = g.channels.cache.find(
      (c) => c.type === ChannelType.GuildCategory && c.name.includes(block.category)
    );
    const catName = `${block.emoji} ${block.category}`;
    if (!cat) {
      cat = await g.channels.create({ name: catName, type: ChannelType.GuildCategory, position: ci });
      console.log(`  + category ${catName}`);
    } else if (cat.name !== catName) {
      await cat.setName(catName).catch(() => {});
    }

    const staffOnly = block.category === "STAFF";
    const gated = block.category !== "START HERE";

    /* Category-level overwrite: the whole section is hidden until verified. */
    await cat.permissionOverwrites
      .set(
        ow((add) => {
          if (gated || staffOnly) add(everyone.id, [], ["ViewChannel"]);
          if (gated && !staffOnly) add(verified.id, ["ViewChannel"]);
          if (staffOnly) for (const r of seeAll) add(r.id, ["ViewChannel"]);
        })
      )
      .catch(() => {});

    for (const [chi, spec] of block.channels.entries()) {
      let ch = g.channels.cache.find(
        (c) => c.type === ChannelType.GuildText && c.name.toLowerCase() === spec.name.toLowerCase()
      );
      if (!ch) {
        ch = await g.channels.create({
          name: spec.name,
          type: ChannelType.GuildText,
          parent: cat.id,
          position: chi,
          topic: spec.topic,
          ...(spec.slow ? { rateLimitPerUser: spec.slow } : {}),
        });
        console.log(`  + #${spec.name}`);
      } else {
        /* Rename to the requested casing (e.g. ticket -> Ticket). */
        if (ch.name !== spec.name) await ch.setName(spec.name).catch(() => {});
        await ch.setParent(cat.id, { lockPermissions: false }).catch(() => {});
        await ch.setTopic(spec.topic).catch(() => {});
        if (spec.slow !== undefined) await ch.setRateLimitPerUser(spec.slow).catch(() => {});
      }

      await ch.permissionOverwrites
        .set(
          ow((add) => {
            add(everyone.id, [], ["ViewChannel"]);

            if (staffOnly) {
              /*
               * Staff sections: Verified is explicitly OUT, otherwise the
               * category grant lets the whole server into #staff-chat.
               */
              add(verified.id, [], ["ViewChannel"]);
              for (const r of staffRoles) add(r.id, ["ViewChannel", "SendMessages"]);
              if (spec.ownerOnly) {
                /* #bot-cmds: staff can read it, only Admin writes in it. */
                for (const r of staffRoles) add(r.id, [], ["SendMessages"]);
                add(admin.id, ["ViewChannel", "SendMessages"]);
              }
              return;
            }

            /*
             * Only START HERE is readable before verification. A per-channel
             * allow beats the category deny, so granting Unverified everywhere
             * would hand the whole server to someone who never pressed Verify.
             */
            if (block.category === "START HERE") add(unverified.id, ["ViewChannel"]);
            add(verified.id, ["ViewChannel"]);
            if (!spec.readonly) add(verified.id, ["SendMessages", "CreatePublicThreads"]);
            if (spec.readonly) add(verified.id, [], ["SendMessages"]);
            /*
             * Uploads are decided by ROLE only, never by a channel overwrite.
             *
             * Discord unions the permissions of every role a member holds, then
             * applies channel overwrites on top. A `deny AttachFiles` on
             * Verified here would also strip the upload right from a Premium
             * member (who holds Verified too), because the deny comes later in
             * the merge. Leaving it unmentioned keeps Premium's grant intact.
             */
            for (const r of staffRoles) add(r.id, ["ViewChannel", "SendMessages"]);

            /* Muted loses the right to talk, everywhere. */
            add(muted.id, ["ViewChannel"], ["SendMessages", "CreatePublicThreads", "SendMessagesInThreads"]);
          })
        )
        .catch((e) => console.log(`  ! ${spec.name}: ${e.message}`));
    }
  }

  /* START HERE must stay visible to Unverified — verify would be unreachable. */
  const startCat = g.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name.includes("START HERE"));
  if (startCat) {
    await startCat.permissionOverwrites
      .set(
        ow((add) => {
          for (const r of [everyone, unverified, verified]) add(r.id, ["ViewChannel"]);
        })
      )
      .catch(() => {});
  }

  /* ---------------- 5. garbage collection ---------------- */
  /* Duplicate old categories with no children. */
  for (const c of g.channels.cache.filter((x) => x.type === ChannelType.GuildCategory).values()) {
    if (!g.channels.cache.some((x) => x.parentId === c.id)) {
      await c.delete().catch(() => {});
      console.log(`  - empty category ${c.name}`);
    }
  }

  /* ---------------- 6. owner + description + icon ---------------- */
  const owner = await g.members.fetch(OWNER).catch(() => null);
  if (owner) {
    for (const n of ["Founder", "Admin"]) {
      if (!owner.roles.cache.has(ids[n])) await owner.roles.add(ids[n], "server owner").catch(() => {});
    }
  }
  await g
    .edit({ description: "AEZA AI — no filters, no lectures. Uncensored AI chat: aeza.ai" })
    .catch(() => {});

  const iconPath = path.join(ROOT, "bot", "icon.png");
  if (fs.existsSync(iconPath)) {
    await g.setIcon(fs.readFileSync(iconPath)).catch(() => {});
    console.log("  · icon set");
  }

  /* ---------------- 7. report ---------------- */
  console.log("\n--- final structure ---");
  for (const c of g.channels.cache.sort((a, b) => a.rawPosition - b.rawPosition).values()) {
    console.log(`${"  ".repeat(c.parentId ? 1 : 0)}${c.type === 4 ? "[" + c.name + "]" : "#" + c.name}`);
  }
  console.log("\nDone.\n");
  process.exit(0);
});

client.login(TOKEN);
void PermissionsBitField;
