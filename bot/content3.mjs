/*
 * Channel copy for the rebuilt server. Run after redesign2.mjs.
 *   node bot/content3.mjs
 *
 * Every post replaces the bot's previous posts in that channel, so re-running
 * refreshes rather than stacks. #pricing is left alone — the user writes it.
 */

import fs from "node:fs";
import path from "node:path";
import {
  Client,
  GatewayIntentBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
} from "discord.js";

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
const GUILD_ID = env.DISCORD_GUILD_ID;
const SITE = env.AEZA_SITE_URL || "http://localhost:3000";

const GOLD = 0xd8a24a;
const BROWN = 0x6b4226;
const RUST = 0x8a5426;
const ASH = 0x3d2b1f;

const TICKET = [
  { value: "refill", label: "Refill A$", emoji: "💎", desc: "Top up your balance" },
  { value: "buy", label: "Buy a key", emoji: "🔑", desc: "Purchase a new key" },
  { value: "report", label: "Report", emoji: "🚩", desc: "Someone broke a rule" },
  { value: "other", label: "Other", emoji: "💬", desc: "Anything else" },
];

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

async function post(guild, name, payload) {
  const ch = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === name);
  if (!ch) return console.log(`  ! #${name} missing`);
  const existing = await ch.messages.fetch({ limit: 50 }).catch(() => null);
  if (existing) {
    for (const m of existing.filter((x) => x.author.id === client.user.id).values()) {
      await m.delete().catch(() => {});
    }
  }
  await ch.send(payload);
  console.log(`  ✓ #${name}`);
}

const id = (guild, name) => guild.channels.cache.find((c) => c.name === name)?.id ?? "";

client.once("clientReady", async () => {
  const guild = client.guilds.cache.get(GUILD_ID);
  console.log(`\nContent for ${guild.name}\n`);

  /* ---------------------------------------------------------------- welcome */
  await post(guild, "welcome", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("AEZA AI")
        .setDescription(
          [
            "**No filters. No lectures.**",
            "",
            "An uncensored AI with a spine. Real answers, real code, real opinions — it does not open with a disclaimer and it does not talk down to you.",
            "",
            "Get a key, log in, and it is yours. This channel fills up with everyone who verifies — you land here the moment you press the button in ",
          ].join("\n")
        )
        .setFooter({ text: `${SITE} · say hi before you go` }),
    ],
  });

  /* ----------------------------------------------------------------- verify */
  await post(guild, "verify", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("One click and you're in")
        .setDescription(
          [
            `Read <#${id(guild, "rules")}> first — six lines.`,
            "",
            "Then press the button. It removes `Unverified`, grants `Verified`, and opens the server.",
            "",
            "_Nothing to fill in, nothing to solve._",
          ].join("\n")
        )
        .setFooter({ text: "One account per person." }),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("verify").setLabel("Verify").setStyle(ButtonStyle.Success).setEmoji("✅")
      ),
    ],
  });

  /* ------------------------------------------------------------------ rules */
  await post(guild, "rules", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Rules")
        .setDescription(
          [
            "**1** — Be decent. No slurs, spam or drama.",
            `**2** — Post what you make in <#${id(guild, "aeza-clips")}>. One clip, one line about the prompt.`,
            "**3** — No leaking other people's paid content.",
            `**4** — Problems and questions go in <#${id(guild, "ticket")}>, not DMs.`,
            "**5** — One account each. Share a key at your own risk.",
            "**6** — Suggestions go in the suggestions channel, one per message.",
            "",
            "**Escalation:** warning → timeout → kick. Selling or leaking keys is an instant ban.",
          ].join("\n")
        )
        .setFooter({ text: "Staying in the server means you accept these." }),
    ],
  });

  /* ----------------------------------------------------------- announcements */
  await post(guild, "announcements", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("Announcements")
        .setDescription(
          [
            "Model changes, new features, downtime — everything important lands here first.",
            "",
            `Only staff post. Everything else goes to <#${id(guild, "general")}>.`,
          ].join("\n")
        ),
    ],
  });

  await post(guild, "changelog", {
    embeds: [
      new EmbedBuilder()
        .setColor(RUST)
        .setTitle("Changelog")
        .setDescription("Every update, newest first, `vX.Y — what changed`.")
        .addFields({ name: "v1.0 — Launch", value: "Web app, vision, A$ keys, Discord bot." }),
    ],
  });

  /* -------------------------------------------------------------- community */
  await post(guild, "general", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("General")
        .setDescription(`Anything goes. Talk AEZA, your projects, or nothing at all.\n\nNeed help? → <#${id(guild, "ticket")}>`),
    ],
  });

  await post(guild, "aeza-clips", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("AEZA Clips")
        .setDescription(
          [
            "**Post what you made with AEZA.**",
            "",
            "Videos, screenshots, sites, scripts. One clip per message and one line: what it is, and the prompt that got you there.",
            "",
            "_Best ones get reposted to announcements._",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "suggestions", {
    embeds: [
      new EmbedBuilder()
        .setColor(RUST)
        .setTitle("Suggestions")
        .setDescription(
          [
            "One idea per message.",
            "",
            "React 👍 on the ones you want built. Highest first, duplicates get merged.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "off-topic", {
    embeds: [
      new EmbedBuilder().setColor(BROWN).setTitle("Off Topic").setDescription("Not about AEZA. Same rules still apply."),
    ],
  });

  /* ---------------------------------------------------------------- tickets */
  /* Three quick buttons cover the real cases; the menu holds the rest. */
  await post(guild, "ticket", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("Support")
        .setDescription(
          [
            "Pick a type and a **private thread** opens — only you and staff see it.",
            "",
            "**💎 Refill** — out of A$, or your balance looks wrong",
            "**🔑 Buy** — purchase a key",
            "**🚩 Report** — someone broke a rule",
            "**💬 Other** — anything else",
            "",
            "_One ticket at a time. Close it when it's done with the 🔒 button inside._",
          ].join("\n")
        )
        .setFooter({ text: "Staff answer in order, oldest first." }),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ticket:refill").setLabel("Refill").setEmoji("💎").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("ticket:buy").setLabel("Buy a key").setEmoji("🔑").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("ticket:report").setLabel("Report").setEmoji("🚩").setStyle(ButtonStyle.Secondary)
      ),
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("ticket_open")
          .setPlaceholder("Something else")
          .addOptions(TICKET.map((t) => ({ label: t.label, value: t.value, description: t.desc, emoji: t.emoji })))
      ),
    ],
  });

  /* ------------------------------------------------------------------ staff */
  await post(guild, "bot-cmds", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Bot Commands")
        .setDescription("Owner only. This channel is invisible to everyone else.")
        .addFields(
          {
            name: "Keys",
            value: [
              "`/gen` — create a key, opens a modal for the A$ amount",
              "`/refill key amount` — add A$",
              "`/setbal key amount` — set the balance exactly",
              "`/keyinfo key` — balance and history",
              "`/revoke key` — disable a key",
              "`/keys` — every key and the A$ outstanding",
            ].join("\n"),
          },
          {
            name: "Server",
            value: ["`/servinfo` — every role, its reach and its rights", "`/close` — close the current ticket", "`/setup-verify` — repost the verify button"].join("\n"),
          },
          { name: "Info", value: "`/prices` — cost per message" }
        ),
    ],
  });

  await post(guild, "staff-chat", {
    embeds: [
      new EmbedBuilder()
        .setColor(ASH)
        .setTitle("Staff Chat")
        .setDescription("Internal. Members never see this channel."),
    ],
  });

  console.log("\nDone.\n");
  process.exit(0);
});

client.login(TOKEN);
