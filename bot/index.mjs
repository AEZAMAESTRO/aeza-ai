/*
 * AEZA Discord bot.
 *
 * Responsibilities:
 *   /gen       — create a key; opens a modal asking for A$
 *   /refill    — add A$ to an existing key
 *   /keyinfo   — show balance + history for a key
 *   /setbal    — set a balance exactly
 *   /revoke    — disable a key
 *   /keys      — list every key
 *   /topup     — same as refill but replies publicly (for announcements)
 *
 * Plus: the Verify button flow, a keep-alive HTTP server (Render needs a port),
 * and a self-ping so the free tier doesn't sleep.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
  ChannelType,
} from "discord.js";

/*
 * Ticket categories.
 *
 * `lite` is what the ticket message shows — Discord allows three buttons in a
 * row, so the fourth category lives in the select menu. `color` drives the
 * accent stripe on the opened thread so the kind of ticket is obvious at a
 * glance instead of needing to read the title.
 */
const TICKET_TYPES = {
  refill: {
    label: "Refill", emoji: "💎", color: 0x6fb1d8,
    blurb: "Send your key (last 4 characters is enough) and how much A$ you need.",
    need: "Key (last 4) · amount in A$ · payment receipt",
  },
  buy: {
    label: "Buy a key", emoji: "🔑", color: 0xd8a24a,
    blurb: "Tell us which A$ amount you want and staff will send the payment details.",
    need: "Wanted amount · payment method",
  },
  report: {
    label: "Report", emoji: "🚩", color: 0xd86f5c,
    blurb: "Describe what happened, who was involved, and attach screenshots.",
    need: "Who · what · screenshots",
  },
  other: {
    label: "Other", emoji: "💬", color: 0x9c6b3c,
    blurb: "Tell us what you need in one message, with as much detail as you have.",
    need: "Whatever you have",
  },
};

const ROOT = process.cwd();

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
const APP_ID = env.DISCORD_APP_ID;
const GUILD_ID = env.DISCORD_GUILD_ID;
const SITE = env.AEZA_SITE_URL || "http://localhost:3000";

if (!TOKEN || !APP_ID) {
  console.error("DISCORD_BOT_TOKEN / DISCORD_APP_ID missing");
  process.exit(1);
}

/* ---------------------------------------------------------------- tokens */
// AEZA_DATA_DIR lets Render mount a persistent disk; locally it's ./data.
const DATA = env.AEZA_DATA_DIR || path.join(ROOT, "data");
const KEYS = path.join(DATA, "keys");
fs.mkdirSync(KEYS, { recursive: true });

/*
 * Mirrors PRICES in src/server/tokens.ts. 1,000,000 A$ ≈ $1 of real model
 * spend, so these are small numbers on purpose — see the note there.
 */
const PRICES = { light: 100, medium: 250, high: 600, max: 1200 };
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const block = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");
const newKey = () => `AEZA-${block()}-${block()}`;
const norm = (k) => String(k || "").trim().toUpperCase().replace(/\s+/g, "");
const keyFile = (k) => path.join(KEYS, `${norm(k)}.json`);
const money = (n) => Number(n).toLocaleString("en-US");

function read(k) {
  try {
    const f = keyFile(k);
    return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  } catch {
    return null;
  }
}

function write(rec) {
  rec.history = (rec.history || []).slice(0, 50);
  const f = keyFile(rec.key);
  fs.writeFileSync(f + ".tmp", JSON.stringify(rec, null, 2));
  fs.renameSync(f + ".tmp", f);
}

function push(rec, amount, kind, note) {
  rec.history = rec.history || [];
  rec.history.unshift({ at: new Date().toISOString(), amount, kind, note });
}

function createKey(amount, by, note) {
  let key = newKey();
  while (fs.existsSync(keyFile(key))) key = newKey();
  const now = new Date().toISOString();
  const rec = { key, balance: amount, granted: amount, spent: 0, createdAt: now, createdBy: by, notes: note || "", history: [{ at: now, amount, kind: "grant", note: note || "created" }] };
  write(rec);
  return rec;
}

function allKeys() {
  return fs
    .readdirSync(KEYS)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(KEYS, f), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/* ------------------------------------------------------------- the client */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.GuildMember, Partials.Channel],
});

const ADMIN_ONLY = (i) => i.memberPermissions?.has(PermissionsBitField.Flags.Administrator) ?? false;

/* --------------------------------------------------------------- commands */
const commands = [
  new SlashCommandBuilder()
    .setName("gen")
    .setDescription("Generate a new A$ key")
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("refill")
    .setDescription("Add A$ to an existing key")
    .addStringOption((o) => o.setName("key").setDescription("The AEZA-XXXX-XXXX key").setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("How many A$ to add").setRequired(true).setMinValue(1))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("setbal")
    .setDescription("Set a key's balance exactly")
    .addStringOption((o) => o.setName("key").setDescription("Key").setRequired(true))
    .addIntegerOption((o) => o.setName("amount").setDescription("New balance").setRequired(true).setMinValue(0))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("keyinfo")
    .setDescription("Show a key's balance and recent history")
    .addStringOption((o) => o.setName("key").setDescription("Key").setRequired(true))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("revoke")
    .setDescription("Revoke (disable) a key")
    .addStringOption((o) => o.setName("key").setDescription("Key").setRequired(true))
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("keys")
    .setDescription("List every key")
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder().setName("prices").setDescription("Show the A$ price per message"),
  new SlashCommandBuilder()
    .setName("setup-verify")
    .setDescription("Post the Verify button in #verify")
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("servinfo")
    .setDescription("Show every role, its permissions and who has it")
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Close the current ticket thread")
    .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageThreads),
].map((c) => c.toJSON());

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  const route = GUILD_ID
    ? Routes.applicationGuildCommands(APP_ID, GUILD_ID)
    : Routes.applicationCommands(APP_ID);
  await rest.put(route, { body: commands });
  console.log("slash commands registered" + (GUILD_ID ? ` (guild ${GUILD_ID})` : " (global)"));
}

/* ----------------------------------------------------------------- helpers */
function keyEmbed(rec, title = "AEZA key") {
  const e = new EmbedBuilder()
    .setColor(0xc08a4c)
    .setTitle(title)
    .setDescription("```\n" + rec.key + "\n```")
    .addFields(
      { name: "Balance", value: `**${money(rec.balance)} A$**`, inline: true },
      { name: "Granted", value: `${money(rec.granted)} A$`, inline: true },
      { name: "Spent", value: `${money(rec.spent)} A$`, inline: true }
    )
    .setFooter({ text: rec.revoked ? "REVOKED" : `Created ${new Date(rec.createdAt).toISOString().slice(0, 10)}` });
  return e;
}

function priceList() {
  return Object.entries(PRICES)
    .map(([k, v]) => `**${k}** — ${money(v)} A$ / message`)
    .join("\n");
}

/* ------------------------------------------------------------- tickets */
const STAFF_ROLES = ["Founder", "Admin", "Head Moderator", "Moderator", "Support Lead", "Support"];

/*
 * /servinfo — the quick map of the server.
 *
 * Answers the two questions worth asking: who can see what, and what each
 * role is allowed to do. Permissions are read from the live role object, so
 * the report reflects reality rather than what the setup script intended.
 */
async function servinfo(interaction) {
  const g = interaction.guild;
  await g.members.fetch().catch(() => {});
  await g.roles.fetch().catch(() => {});
  await g.channels.fetch().catch(() => {});

  const bits = (p) => {
    if (p.has(PermissionsBitField.Flags.Administrator)) return "administrator — full control";
    const map = [
      [PermissionsBitField.Flags.ManageMessages, "delete messages"],
      [PermissionsBitField.Flags.ModerateMembers, "time out"],
      [PermissionsBitField.Flags.KickMembers, "kick"],
      [PermissionsBitField.Flags.BanMembers, "ban"],
      [PermissionsBitField.Flags.ManageThreads, "manage tickets"],
      [PermissionsBitField.Flags.ManageChannels, "manage channels"],
      [PermissionsBitField.Flags.ManageRoles, "manage roles"],
      [PermissionsBitField.Flags.ViewAuditLog, "audit log"],
      [PermissionsBitField.Flags.MentionEveryone, "ping @everyone"],
      [PermissionsBitField.Flags.AttachFiles, "attach files"],
      [PermissionsBitField.Flags.EmbedLinks, "embeds"],
      [PermissionsBitField.Flags.SendMessages, "talk"],
      [PermissionsBitField.Flags.ViewChannel, "see"],
    ];
    const on = map.filter(([f]) => p.has(f)).map(([, n]) => n);
    return on.length ? on.join(", ") : "nothing (gated)";
  };

  const roles = [...g.roles.cache.values()]
    .filter((r) => r.id !== g.id)
    .sort((a, b) => b.position - a.position);

  const roleLines = roles
    .map((r) => {
      const n = g.members.cache.filter((m) => m.roles.cache.has(r.id)).size;
      return `\`${String(r.position).padStart(2)}.\` **${r.name}** — ${n} member${n === 1 ? "" : "s"}\n> ${bits(r.permissions)}`;
    })
    .join("\n");

  /* Channel visibility, grouped by category, so the map is readable. */
  const cats = g.channels.cache
    .filter((c) => c.type === ChannelType.GuildCategory)
    .sort((a, b) => a.rawPosition - b.rawPosition);
  const chanLines = cats
    .map((cat) => {
      const kids = g.channels.cache
        .filter((c) => c.parentId === cat.id)
        .sort((a, b) => a.rawPosition - b.rawPosition)
        .map((c) => {
          const owE = c.permissionOverwrites.cache.get(g.id);
          const open = owE?.allow.has(PermissionsBitField.Flags.ViewChannel);
          const closed = owE?.deny.has(PermissionsBitField.Flags.ViewChannel);
          return `#${c.name} ${closed ? "🔒 staff" : open ? "🌐 public" : "·"}`;
        });
      return `**${cat.name}**\n${kids.join("  ")}`;
    })
    .join("\n");

  const chunks = (s, n = 1000) => {
    const out = [];
    for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n));
    return out;
  };

  const embed = new EmbedBuilder()
    .setColor(0xc08a4c)
    .setAuthor({ name: `${g.name} — server map`, iconURL: g.iconURL({ size: 64 }) ?? undefined })
    .setThumbnail(g.iconURL({ size: 128 }) ?? null)
    .addFields(
      { name: "Members", value: `${g.memberCount}`, inline: true },
      { name: "Channels", value: `${g.channels.cache.filter((c) => c.type === ChannelType.GuildText).size}`, inline: true },
      { name: "Boosts", value: `${g.premiumSubscriptionCount ?? 0}`, inline: true }
    )
    .setDescription(
      `Roles ${roles.length} · created ${new Date(g.createdTimestamp).toISOString().slice(0, 10)}\n` +
        `🔒 = staff only · 🌐 = member visible`
    );

  for (const [i, part] of chunks(roleLines).entries()) {
    embed.addFields({ name: i ? "Roles (cont.)" : "Roles, highest first", value: part });
  }
  for (const [i, part] of chunks(chanLines).entries()) {
    embed.addFields({ name: i ? "Channels (cont.)" : "Channels", value: part });
  }
  embed.setFooter({ text: `guild ${g.id}` });

  return interaction.reply({ embeds: [embed], ephemeral: true });
}

/**
 * Open a private thread for a ticket request.
 *
 * Called by three buttons and the select menu. The opener is added, staff
 * roles are added, and a header card lists exactly what staff need so the
 * first reply is not "what's your key again?".
 */
async function openTicket(interaction, kind) {
  const meta = TICKET_TYPES[kind] ?? TICKET_TYPES.other;
  const guild = interaction.guild;

  await interaction.deferReply({ ephemeral: true });

  /*
   * The name is truncated to 100 chars and a long username may itself be cut,
   * so compare a bounded prefix rather than the whole string.
   */
  const tag = interaction.user.username.slice(0, 40);
  const existing = guild.channels.cache.find(
    (c) => c.isThread?.() && c.name.includes(tag) && !c.archived
  );
  if (existing) {
    return interaction.editReply({ content: `You already have one open: <#${existing.id}>` });
  }

  const thread = await interaction.channel.threads.create({
    name: `${meta.emoji} ${meta.label} · ${interaction.user.username}`.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false,
    /* Fire-and-forget card; a deleted parent must not orphan the thread. */
    autoArchiveDuration: 10080,
    reason: `${meta.label} opened by ${interaction.user.tag}`,
  });

  await thread.members.add(interaction.user.id);
  /*
   * Thread members are USERS, not roles.
   *
   * `thread.members.add(roleId)` returns 404 "Unknown User" — the role id is
   * not a user id — and the old `.catch(() => {})` hid it, so staff were never
   * actually in the thread and could not see the ticket. Resolve each staff
   * role to the members who hold it and add those ids. The role is also kept in
   * the ping string below so it still shows up as a mention.
   */
  const seen = new Set([interaction.user.id]);
  for (const name of STAFF_ROLES) {
    const role = guild.roles.cache.find((r) => r.name === name);
    if (!role) continue;
    for (const member of role.members.values()) {
      if (seen.has(member.id)) continue;
      seen.add(member.id);
      await thread.members.add(member.id).catch(() => {});
    }
  }

  const supportRole = guild.roles.cache.find((r) => r.name === "Support");

  await thread.send({
    content: `<@${interaction.user.id}>${supportRole ? ` · <@&${supportRole.id}>` : ""}`,
    embeds: [
      new EmbedBuilder()
        .setColor(meta.color)
        .setAuthor({ name: `${meta.label} ticket`, iconURL: interaction.user.displayAvatarURL() })
        .setDescription(`${meta.emoji}  ${meta.blurb}`)
        .addFields({ name: "Include this", value: meta.need })
        .setFooter({ text: `Opened by ${interaction.user.username}` })
        .setTimestamp(),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ticket_close").setLabel("Close").setStyle(ButtonStyle.Secondary).setEmoji("🔒"),
        new ButtonBuilder()
          .setCustomId("ticket_claim")
          .setLabel("Claim")
          .setStyle(ButtonStyle.Primary)
          .setEmoji("🙋")
      ),
    ],
  });

  return interaction.editReply({ content: `Opened: <#${thread.id}>` });
}

/** Close / lock / archive a ticket thread. Opener and staff only. */
async function closeTicket(interaction) {
  const ch = interaction.channel;
  if (!ch?.isThread?.()) {
    return interaction.reply({ content: "Run this inside a ticket thread.", ephemeral: true });
  }
  const isStaff =
    interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageThreads) ||
    interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator);
  const isOpener = ch.name.includes(interaction.user.username);
  if (!isStaff && !isOpener) {
    return interaction.reply({ content: "Only the opener or staff can close this.", ephemeral: true });
  }
  await interaction.reply({ content: "🔒 Closing in 5 seconds." });
  setTimeout(() => {
    ch.setLocked(true).catch(() => {});
    ch.setArchived(true).catch(() => {});
  }, 5000);
}

/* ------------------------------------------------------------------ events */
client.once("clientReady", async () => {
  console.log(`logged in as ${client.user.tag}`);
  client.user.setPresence({
    activities: [{ name: "aeza.ai — no filters", type: 3 }],
    status: "online",
  });
  try {
    await registerCommands();
  } catch (e) {
    console.error("command registration failed:", e.message);
  }
  // Render's free tier is slow to wake and drops idle sockets; a periodic
  // presence refresh keeps the websocket warm and shows the bot as online.
  setInterval(() => {
    if (!client.isReady()) return;
    client.user
      .setPresence({ activities: [{ name: "aeza.ai — no filters", type: 3 }], status: "online" })
      .catch(() => {});
  }, 4 * 60 * 1000);
});

client.on("interactionCreate", async (interaction) => {
  try {
    /* ---------- slash commands ---------- */
    if (interaction.isChatInputCommand()) {
      const { commandName } = interaction;

      if (commandName === "prices") {
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(0xc08a4c).setTitle("A$ prices").setDescription(priceList())],
        });
      }

      if (!ADMIN_ONLY(interaction)) {
        return interaction.reply({ content: "Admin only.", ephemeral: true });
      }

      if (commandName === "gen") {
        const modal = new ModalBuilder().setCustomId("gen_modal").setTitle("Generate an A$ key");
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId("amount")
              .setLabel("How many A$?")
              .setStyle(TextInputStyle.Short)
              .setPlaceholder("e.g. 200000")
              .setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId("note")
              .setLabel("Note (optional)")
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
              .setMaxLength(80)
          )
        );
        return interaction.showModal(modal);
      }

      if (commandName === "keys") {
        const list = allKeys();
        if (!list.length) return interaction.reply({ content: "No keys yet. Use `/gen`.", ephemeral: true });
        const total = list.reduce((s, k) => s + k.balance, 0);
        const body = list
          .slice(0, 30)
          .map((k) => `\`${k.key}\` — **${money(k.balance)} A$**${k.revoked ? " ⛔" : ""}`)
          .join("\n");
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(0xc08a4c)
              .setTitle(`${list.length} keys · ${money(total)} A$ outstanding`)
              .setDescription(body + (list.length > 30 ? `\n…and ${list.length - 30} more` : "")),
          ],
          ephemeral: true,
        });
      }

      if (commandName === "refill" || commandName === "setbal") {
        const key = norm(interaction.options.getString("key", true));
        const amount = interaction.options.getInteger("amount", true);
        const rec = read(key);
        if (!rec) return interaction.reply({ content: `No such key: \`${key}\``, ephemeral: true });

        if (commandName === "refill") {
          rec.balance += amount;
          rec.granted += amount;
          push(rec, amount, "grant", `refill by ${interaction.user.tag}`);
        } else {
          const delta = amount - rec.balance;
          rec.balance = amount;
          if (delta > 0) rec.granted += delta;
          push(rec, delta, "grant", `set by ${interaction.user.tag}`);
        }
        write(rec);
        return interaction.reply({ embeds: [keyEmbed(rec, "Key updated")], ephemeral: true });
      }

      if (commandName === "keyinfo") {
        const rec = read(interaction.options.getString("key", true));
        if (!rec) return interaction.reply({ content: "No such key.", ephemeral: true });
        const hist = (rec.history || [])
          .slice(0, 8)
          .map((h) => `${h.amount > 0 ? "+" : ""}${money(h.amount)} · ${h.kind} · ${new Date(h.at).toISOString().slice(5, 16).replace("T", " ")}`)
          .join("\n");
        const e = keyEmbed(rec);
        if (hist) e.addFields({ name: "Recent history", value: "```\n" + hist + "\n```" });
        return interaction.reply({ embeds: [e], ephemeral: true });
      }

      if (commandName === "revoke") {
        const rec = read(interaction.options.getString("key", true));
        if (!rec) return interaction.reply({ content: "No such key.", ephemeral: true });
        rec.revoked = true;
        write(rec);
        return interaction.reply({ content: `Revoked \`${rec.key}\`.`, ephemeral: true });
      }

      if (commandName === "setup-verify") {
        const ch = interaction.channel;
        const embed = new EmbedBuilder()
          .setColor(0xc08a4c)
          .setTitle("Welcome to AEZA AI")
          .setDescription(
            [
              "Read the rules, then press **Verify** below.",
              "",
              "**Rules**",
              "1. Be decent. No slurs, no spam.",
              "2. Keep self-promo in <#" + (interaction.guild.channels.cache.find((c) => c.name === "showcase")?.id || "") + ">.",
              "3. Post your work in <#" + (interaction.guild.channels.cache.find((c) => c.name === "aeza-clips")?.id || "") + ">.",
              "4. No leaks of other people's paid content.",
              "5. Questions go in the right channel.",
            ].join("\n")
          );
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("verify").setLabel("Verify").setStyle(ButtonStyle.Success).setEmoji("✅")
        );
        await ch.send({ embeds: [embed], components: [row] });
        return interaction.reply({ content: "Verify panel posted.", ephemeral: true });
      }

      /* ---------------- /servinfo ---------------- */
      if (commandName === "servinfo") {
        await servinfo(interaction);
        return;
      }

      /* ---------------- /close ---------------- */
      if (commandName === "close") {
        const ch = interaction.channel;
        if (!ch || !ch.isThread?.()) {
          return interaction.reply({ content: "Run this inside a ticket thread.", ephemeral: true });
        }
        await interaction.reply({ content: "Closing in 5 seconds." });
        setTimeout(() => {
          ch.setLocked(true).catch(() => {});
          ch.setArchived(true).catch(() => {});
        }, 5000);
        return;
      }

      return;
    }

    /* ---------- modal ---------- */
    if (interaction.isModalSubmit() && interaction.customId === "gen_modal") {
      const raw = interaction.fields.getTextInputValue("amount").replace(/[^0-9]/g, "");
      const amount = parseInt(raw || "0", 10);
      const note = interaction.fields.getTextInputValue("note") || "";
      if (!amount || amount < 1) {
        return interaction.reply({ content: "Enter a positive number of A$.", ephemeral: true });
      }
      const rec = createKey(amount, interaction.user.tag, note);
      const e = keyEmbed(rec, "Key created");
      e.setDescription(
        "```\n" + rec.key + "\n```\nGive this to the buyer. They log in with it at " + SITE
      );
      e.addFields({
        name: "What this buys",
        value: Object.entries(PRICES)
          .map(([k, v]) => `${k}: ${Math.floor(amount / v)} msgs`)
          .join(" · "),
      });
      return interaction.reply({ embeds: [e], ephemeral: true });
    }

    /* ---------- verify button ---------- */
    if (interaction.isButton() && interaction.customId === "verify") {
      const verified = interaction.guild.roles.cache.find((r) => r.name === "Verified");
      const unverified = interaction.guild.roles.cache.find((r) => r.name === "Unverified");
      if (!verified) return interaction.reply({ content: "Verified role missing.", ephemeral: true });

      if (interaction.member.roles.cache.has(verified.id)) {
        return interaction.reply({ content: "You are already verified.", ephemeral: true });
      }

      await interaction.member.roles.add(verified, "Verified via button");
      if (unverified && interaction.member.roles.cache.has(unverified.id)) {
        await interaction.member.roles.remove(unverified, "Verified via button").catch(() => {});
      }
      await interaction.reply({ content: "✅ Verified. The server is unlocked.", ephemeral: true });
      await sendWelcomeCard(interaction.member);
      return;
    }

    /*
     * Ticket entry points. Three quick buttons for the common cases and a
     * select menu for the rest. Everything funnels into openTicket() so both
     * paths produce an identical thread.
     */
    if (interaction.isButton() && interaction.customId.startsWith("ticket:")) {
      return openTicket(interaction, interaction.customId.slice(7));
    }
    if (interaction.isStringSelectMenu() && interaction.customId === "ticket_open") {
      return openTicket(interaction, interaction.values[0]);
    }
    if (interaction.isButton() && interaction.customId === "ticket_close") {
      return closeTicket(interaction);
    }
    if (interaction.isButton() && interaction.customId === "ticket_claim") {
      if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageThreads)) {
        return interaction.reply({ content: "Staff only.", ephemeral: true });
      }
      const ch = interaction.channel;
      await ch.setName(`✅ ${ch.name.replace(/^[^\s]+\s/, "")}`.slice(0, 100)).catch(() => {});
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(0x6fb1d8).setDescription(`🙋 Claimed by <@${interaction.user.id}>.`)],
      });
    }
  } catch (e) {
    console.error("interaction error:", e);
    if (interaction.isRepliable() && !interaction.replied) {
      interaction.reply({ content: "Something broke: " + e.message, ephemeral: true }).catch(() => {});
    }
  }
});

/* ------------------------------- welcome: unverified role on join */
client.on("guildMemberAdd", async (member) => {
  const unverified = member.guild.roles.cache.find((r) => r.name === "Unverified");
  if (unverified) await member.roles.add(unverified, "New member").catch(() => {});
  const verifyId = member.guild.channels.cache.find((c) => c.name === "verify")?.id;
  const welcomeId = member.guild.channels.cache.find((c) => c.name === "welcome")?.id;
  member
    .send(
      [
        `Welcome to **AEZA AI**, ${member.user.username}.`,
        "",
        verifyId ? `One click in <#${verifyId}> and the whole server unlocks.` : "",
        "No filters here either — say whatever.",
      ]
        .filter(Boolean)
        .join("\n")
    )
    .catch(() => {});
  void welcomeId;
});

/*
 * Greeting card in #welcome, posted after verification.
 *
 * The join handler above only assigns Unverified. This fires from the verify
 * button instead, so the card appears once the member can actually see it.
 * The intent is a real greeting: they get tagged, their name and avatar are on
 * the card, and the member number counts them in.
 */
async function sendWelcomeCard(member) {
  const target = member.guild.channels.cache.find(
    (c) => c.name === "welcome" && c.isTextBased?.()
  ) ?? member.guild.channels.cache.find((c) => c.name === "general" && c.isTextBased?.());
  if (!target) return;
  try {
    const { buildWelcomeCard } = await import("./welcome-card.mjs");
    /*
     * displayAvatarURL always returns a URL (the default is generated from the
     * user id), but a member who never set one can still 404. Fetch defensively
     * and let buildWelcomeCard fall back to a monogram.
     */
    const avatarUrl = member.user.displayAvatarURL({ extension: "png", size: 512 });
    let avatarPng = Buffer.alloc(0);
    try {
      const res = await fetch(avatarUrl);
      if (res.ok) avatarPng = Buffer.from(await res.arrayBuffer());
    } catch {
      /* monogram fallback */
    }
    const card = await buildWelcomeCard({
      username: member.user.username,
      avatarPng,
      memberCount: member.guild.memberCount,
    });
    await target.send({
      content: `Welcome to the server, <@${member.id}>. Member #${member.guild.memberCount}. Grab a key in <#${member.guild.channels.cache.find((c) => c.name === "ticket")?.id ?? ""}> and go break something.`,
      files: [{ attachment: card, name: "welcome.png" }],
    });
  } catch (e) {
    console.error("welcome card failed:", e.message);
    // Fall back to a text greeting rather than silence.
    target.send(`Welcome <@${member.id}> to AEZA AI. Member #${member.guild.memberCount}.`).catch(() => {});
  }
}

/* ------------------------------------------------------- keep-alive server */
const PORT = Number(env.PORT || 8080);
/*
 * Standalone: serve /health on its own port.
 * Embedded in server.mjs: Next already owns the port, so skip this.
 */
const standaloneHealth = !env.AEZA_EMBEDDED && !process.env.AEZA_EMBEDDED;
if (standaloneHealth) {
  http
  .createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          ok: true,
          bot: client.isReady() ? client.user.tag : "starting",
          guilds: client.guilds.cache.size,
          uptime: Math.round(process.uptime()),
        })
      );
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("AEZA bot alive");
  })
  .listen(PORT, () => console.log(`health server on :${PORT}`));
}

/*
 * Self-ping so Render's free tier stays awake.
 *
 * Embedded in server.mjs Next owns the port, so the standalone listener above
 * never starts — the ping has to hit the Next route at /health instead.
 */
const SELF = env.RENDER_EXTERNAL_URL;
if (SELF) {
  setInterval(() => {
    fetch(SELF + "/health").catch(() => {});
  }, 10 * 60 * 1000);
}

process.on("unhandledRejection", (e) => console.error("unhandled:", e));
process.on("uncaughtException", (e) => console.error("uncaught:", e));

client.login(TOKEN);
