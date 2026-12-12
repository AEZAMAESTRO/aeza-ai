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

const PRICES = { light: 5000, medium: 15000, high: 40000, max: 75000 };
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
      return interaction.reply({ content: "✅ Verified. The server is unlocked.", ephemeral: true });
    }

    /*
     * Ticket buttons in #open-a-ticket. Each opens a private thread that only
     * the opener and staff can see, so refill/buy requests never sit in public.
     */
    if (interaction.isButton() && interaction.customId.startsWith("ticket_")) {
      const kind = interaction.customId.replace("ticket_", "");
      const titles = {
        refill: "Refill",
        buy: "Purchase",
        report: "Report",
        other: "Other",
      };
      const name = `${titles[kind] ?? "Ticket"} · ${interaction.user.username}`;

      const thread = await interaction.channel.threads.create({
        name: name.slice(0, 100),
        type: ChannelType.PrivateThread,
        invitable: false,
        reason: `Ticket opened by ${interaction.user.tag}`,
      });

      await thread.members.add(interaction.user.id);
      await thread.send({
        content: `<@${interaction.user.id}>`,
        embeds: [
          new EmbedBuilder()
            .setColor(0xc08a4c)
            .setTitle(titles[kind] ?? "Ticket")
            .setDescription(
              kind === "refill"
                ? "Send your key (or the last 4 characters) and how much A$ you need. Staff will top you up and reply here."
                : kind === "buy"
                  ? "Tell us which A$ amount you want to buy. Staff will send payment details."
                  : kind === "report"
                    ? "Describe what happened, with screenshots if you have them."
                    : "Describe what you need."
            )
            .setFooter({ text: "Staff can see this thread. Nobody else can." }),
        ],
      });
      return interaction.reply({ content: `Ticket opened: <#${thread.id}>`, ephemeral: true });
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
  member.send(
    "Welcome to **AEZA AI**. Head to <#" +
      (member.guild.channels.cache.find((c) => c.name === "verify")?.id || "") +
      "> and press Verify to unlock the server."
  ).catch(() => {});
});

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

/* self-ping so Render's free tier stays awake */
const SELF = env.RENDER_EXTERNAL_URL;
if (SELF) {
  setInterval(() => {
    fetch(SELF + "/health").catch(() => {});
  }, 10 * 60 * 1000);
}

process.on("unhandledRejection", (e) => console.error("unhandled:", e));
process.on("uncaughtException", (e) => console.error("uncaught:", e));

client.login(TOKEN);
