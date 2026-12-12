/*
 * One-shot server builder for AEZA.
 *
 * Run:  node bot/setup-server.mjs
 *
 * Creates (or reuses) the guild roles, categories and channels, sets the icon,
 * and stores the resulting guild id back into .env.local so the bot can find
 * the server. Safe to re-run: everything is looked up by name first.
 */

import fs from "node:fs";
import path from "node:path";
import { Client, GatewayIntentBits, ChannelType, PermissionsBitField } from "discord.js";

const ROOT = process.cwd();

// Minimal .env reader so this script doesn't need dotenv installed.
function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  const out = {};
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (m) out[m[1]] = m[2];
    }
  }
  return out;
}

const env = { ...loadEnv(), ...process.env };
const TOKEN = env.DISCORD_BOT_TOKEN;
if (!TOKEN) {
  console.error("DISCORD_BOT_TOKEN missing from .env.local");
  process.exit(1);
}

/* ------------------------------------------------------------------ colours */
const BROWN = 0x6b4226;
const TAN = 0xc08a4c;

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const OWNER_ROLE = "AEZA Owner";
const VERIFIED_ROLE = "Verified";
const UNVERIFIED_ROLE = "Unverified";

const ADMIN_ONLY_CATEGORY = "INFORMATION";
const COMMUNITY_CATEGORY = "COMMUNITY";
const SUPPORT_CATEGORY = "SUPPORT";
const STAFF_CATEGORY = "STAFF";

/* Channel spec. `readOnly` = staff can write, @everyone can read. */
const CHANNELS = [
  { cat: ADMIN_ONLY_CATEGORY, name: "welcome", readOnly: true, topic: "Start here." },
  { cat: ADMIN_ONLY_CATEGORY, name: "announcements", readOnly: true, topic: "Updates and news from AEZA." },
  { cat: ADMIN_ONLY_CATEGORY, name: "pricing", readOnly: true, topic: "A$ packs and what a key costs." },
  { cat: ADMIN_ONLY_CATEGORY, name: "rules", readOnly: true, topic: "Read before you post." },

  { cat: COMMUNITY_CATEGORY, name: "general", topic: "Anything goes. Be decent." },
  { cat: COMMUNITY_CATEGORY, name: "aeza-clips", topic: "Post what you made with AEZA." },
  { cat: COMMUNITY_CATEGORY, name: "showcase", topic: "Your best work, no commentary needed." },
  { cat: COMMUNITY_CATEGORY, name: "suggestions", topic: "Ideas for AEZA. Vote with reactions." },

  { cat: SUPPORT_CATEGORY, name: "bug-reports", topic: "Break something? Report it with steps." },
  { cat: SUPPORT_CATEGORY, name: "help", topic: "Stuck? Ask here before opening a ticket." },
  { cat: SUPPORT_CATEGORY, name: "open-a-ticket", topic: "Press the button for private support." },

  { cat: STAFF_CATEGORY, name: "staff-chat", staffOnly: true },
  { cat: STAFF_CATEGORY, name: "bot-cmds", staffOnly: true, topic: "Run /gen, /refill, /keyinfo here." },
  { cat: STAFF_CATEGORY, name: "logs", staffOnly: true, staffReadOnly: true },
];

const CATEGORY_ORDER = [ADMIN_ONLY_CATEGORY, COMMUNITY_CATEGORY, SUPPORT_CATEGORY, STAFF_CATEGORY];

async function pickGuild() {
  const guilds = [...client.guilds.cache.values()];
  if (env.DISCORD_GUILD_ID) {
    const found = guilds.find((g) => g.id === env.DISCORD_GUILD_ID);
    if (found) return found;
  }
  if (guilds.length === 0) {
    console.error("The bot is not in any server. Invite it first, then re-run.");
    console.error(`Invite URL:\n  https://discord.com/api/oauth2/authorize?client_id=${env.DISCORD_APP_ID}&permissions=8&scope=bot%20applications.commands`);
    process.exit(1);
  }
  // Prefer a guild the bot owns (it created it) or the only one available.
  if (guilds.length > 1) {
    console.log("Bot is in several servers:");
    guilds.forEach((g, i) => console.log(`  ${i + 1}. ${g.name} (${g.id})`));
    console.log("Set DISCORD_GUILD_ID in .env.local to pick one. Defaulting to the first.");
  }
  return guilds[0];
}

async function ensureRole(guild, name, colour, hoist = false) {
  let role = guild.roles.cache.find((r) => r.name === name);
  if (role) return role;
  role = await guild.roles.create({
    name,
    color: colour,
    hoist,
    mentionable: true,
    reason: "AEZA setup",
  });
  console.log(`  + role ${name}`);
  return role;
}

async function ensureCategory(guild, name, overwrites) {
  let cat = guild.channels.cache.find(
    (c) => c.type === ChannelType.GuildCategory && c.name === name
  );
  if (cat) {
    await cat.permissionOverwrites.set(overwrites).catch(() => {});
    return cat;
  }
  cat = await guild.channels.create({ name, type: ChannelType.GuildCategory, permissionOverwrites: overwrites });
  console.log(`  + category ${name}`);
  return cat;
}

async function ensureChannel(guild, spec, parent, overwrites) {
  let ch = guild.channels.cache.find(
    (c) => c.type === ChannelType.GuildText && c.name === spec.name && c.parentId === parent.id
  );
  if (!ch) {
    ch = await guild.channels.create({
      name: spec.name,
      type: ChannelType.GuildText,
      parent: parent.id,
      topic: spec.topic ?? null,
      permissionOverwrites: overwrites,
    });
    console.log(`  + #${spec.name}`);
  } else {
    await ch.permissionOverwrites.set(overwrites).catch(() => {});
    if (spec.topic) await ch.setTopic(spec.topic).catch(() => {});
  }
  return ch;
}

client.once("ready", async () => {
  try {
    const guild = await pickGuild();
    console.log(`\nConfiguring: ${guild.name} (${guild.id})\n`);

    await guild.setName("AEZA AI").catch(() => {});
    const iconPath = path.join(ROOT, "public", "aeza-icon.png");
    if (fs.existsSync(iconPath)) {
      await guild.setIcon(iconPath).then(() => console.log("  + server icon")).catch((e) => console.log("  ! icon: " + e.message));
    }

    /* ---------------- roles ---------------- */
    const everyone = guild.roles.everyone;
    const botMember = guild.members.me;

    const owner = await ensureRole(guild, OWNER_ROLE, TAN, true);
    const verified = await ensureRole(guild, VERIFIED_ROLE, BROWN, true);
    const unverified = await ensureRole(guild, UNVERIFIED_ROLE, 0x9c8b7c, false);

    /* ---------------- base @everyone permissions ----------------
     * Unverified users can ONLY see the verify channel, so everything else is
     * hidden from @everyone. The Verified role grants read access back.
     */

    await Promise.all([
      everyone.permissions.remove([
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
      ]),
      verified.permissions.add([
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.AddReactions,
        PermissionsBitField.Flags.UseExternalEmojis,
      ]),
      unverified.permissions.remove([
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
      ]),
      owner.permissions.add(PermissionsBitField.Flags.Administrator),
    ]).catch((e) => console.log("  ! role perms: " + e.message));

    /* ---------------- verify gate ---------------- */
    const verifyOverwrites = [
      { id: everyone.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] },
      { id: unverified.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] },
    ];

    let verifyCat = guild.channels.cache.find(
      (c) => c.type === ChannelType.GuildCategory && c.name === "VERIFY"
    );
    if (!verifyCat) {
      verifyCat = await guild.channels.create({
        name: "VERIFY",
        type: ChannelType.GuildCategory,
        position: 0,
        permissionOverwrites: verifyOverwrites,
      });
      console.log("  + category VERIFY");
    }

    let verifyCh = guild.channels.cache.find(
      (c) => c.type === ChannelType.GuildText && c.name === "verify" && c.parentId === verifyCat.id
    );
    if (!verifyCh) {
      verifyCh = await guild.channels.create({
        name: "verify",
        type: ChannelType.GuildText,
        parent: verifyCat.id,
        topic: "Press Verify to unlock the server.",
        permissionOverwrites: [
          { id: everyone.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.SendMessages] },
          { id: verified.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        ],
      });
      console.log("  + #verify");
    }

    /* ---------------- categories + channels ---------------- */
    const order = CATEGORY_ORDER.length;
    void order;

    for (const catName of CATEGORY_ORDER) {
      const isStaff = catName === STAFF_CATEGORY;
      const catOverwrites = [
        { id: everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: verified.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory] },
        ...(isStaff
          ? [
              { id: verified.id, deny: [PermissionsBitField.Flags.ViewChannel] },
              { id: owner.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
            ]
          : []),
        { id: botMember.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ManageMessages] },
      ];
      const cat = await ensureCategory(guild, catName, catOverwrites);

      for (const spec of CHANNELS.filter((c) => c.cat === catName)) {
        const ow = [];
        if (spec.readOnly) {
          ow.push({ id: verified.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny: [PermissionsBitField.Flags.SendMessages] });
          ow.push({ id: owner.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] });
        } else if (spec.staffReadOnly) {
          ow.push({ id: owner.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ReadMessageHistory], deny: [PermissionsBitField.Flags.SendMessages] });
        } else {
          ow.push({ id: verified.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory, PermissionsBitField.Flags.AddReactions, PermissionsBitField.Flags.AttachFiles] });
        }
        ow.push({ id: botMember.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageMessages] });
        await ensureChannel(guild, spec, cat, ow);
      }
    }

    /* ---------------- persist guild id ---------------- */
    const envFile = path.join(ROOT, ".env.local");
    let raw = fs.readFileSync(envFile, "utf8");
    if (/^DISCORD_GUILD_ID=/m.test(raw)) {
      raw = raw.replace(/^DISCORD_GUILD_ID=.*$/m, `DISCORD_GUILD_ID=${guild.id}`);
    } else {
      raw += `\nDISCORD_GUILD_ID=${guild.id}`;
    }
    if (!/^DISCORD_OWNER_ID=/m.test(raw) || /^DISCORD_OWNER_ID=\s*$/m.test(raw)) {
      raw = raw.replace(/^DISCORD_OWNER_ID=.*$/m, `DISCORD_OWNER_ID=${guild.ownerId}`);
    }
    fs.writeFileSync(envFile, raw);

    console.log(`\nDone. Guild ${guild.id}, owner ${guild.ownerId}\n`);
    console.log("Next: give yourself the AEZA Owner role in Discord, then run the bot.");
    process.exit(0);
  } catch (e) {
    console.error("Setup failed:", e);
    process.exit(1);
  }
});

client.login(TOKEN);
