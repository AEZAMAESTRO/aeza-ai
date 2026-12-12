/*
 * Fills the redesigned channels. Replaces content.mjs after the redesign.
 * Run: node bot/content2.mjs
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

export const TICKET_TYPES = [
  { value: "refill", label: "Refill A$", emoji: "💎", desc: "Top up your balance", blurb: "Send your key (last 4 characters is enough) and how much A$ you need." },
  { value: "buy", label: "Buy a key", emoji: "🔑", desc: "Purchase a new key", blurb: "Tell us which A$ amount you want. Staff will send payment details." },
  { value: "report", label: "Report", emoji: "🚩", desc: "Report a member", blurb: "Describe what happened and attach screenshots if you have them." },
  { value: "other", label: "Other", emoji: "💬", desc: "Anything else", blurb: "Tell us what you need — one message, as much detail as you can." },
];

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

async function post(guild, name, payload) {
  const ch = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === name);
  if (!ch) return console.log(`  ! #${name} missing`);
  const existing = await ch.messages.fetch({ limit: 50 }).catch(() => null);
  if (existing) for (const m of existing.filter((x) => x.author.id === client.user.id).values()) await m.delete().catch(() => {});
  await ch.send(payload);
  console.log(`  ✓ #${name}`);
}

client.once("clientReady", async () => {
  const guild = client.guilds.cache.get(GUILD_ID);
  const ids = Object.fromEntries(guild.channels.cache.map((c) => [c.name, c.id]));
  console.log(`\nContent for ${guild.name}\n`);

  /* ------------------------------------------------------------------ rules */
  await post(guild, "rules", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Rules")
        .setDescription(
          [
            "**1** — Be decent. No slurs, spam or drama.",
            `**2** — Your work goes in <#${ids["aeza-clips"]}>.`,
            "**3** — No leaking other people's paid content.",
            `**4** — Questions and problems go in <#${ids["ticket"]}>, not DMs.`,
            "**5** — One account each. Share a key at your own risk.",
            "",
            "**Escalation:** warning → timeout → kick. Selling or leaking keys is an instant ban.",
          ].join("\n")
        )
        .setFooter({ text: "Staying in the server means you accept these." }),
    ],
  });

  /* ----------------------------------------------------------------- verify */
  await post(guild, "verify", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("AEZA AI")
        .setDescription(
          [
            "**No filters. No lectures.**",
            "",
            "An uncensored AI with a spine — real answers, real code, real opinions.",
            "",
            `Press **Verify** to unlock the server. Read <#${ids["rules"]}> first.`,
          ].join("\n")
        )
        .setFooter({ text: `aeza.ai · ${SITE}` }),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("verify").setLabel("Verify").setStyle(ButtonStyle.Success).setEmoji("✅")
      ),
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
            "Model changes, new features, downtime — everything important lands here.",
            "",
            "Only staff post. Everything else goes to <#" + ids["general"] + ">.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "changelog", {
    embeds: [
      new EmbedBuilder()
        .setColor(RUST)
        .setTitle("Changelog")
        .setDescription("Every update, newest first. `vX.Y — what changed`.")
        .addFields({ name: "v1.0 — Launch", value: "Web app, vision, A$ keys, Discord bot." }),
    ],
  });

  /* ------------------------------------------------------------ community */
  await post(guild, "general", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("General")
        .setDescription(`Anything goes. Talk AEZA, your projects, or nothing.\n\nNeed help? → <#${ids["ticket"]}>`),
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
            "Videos, screenshots, sites, scripts. One clip per message.",
            "Add one line: what it is, and the prompt that got you there.",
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
            "React 👍 on the ones you want built. Highest first. Duplicates get merged.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "off-topic", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Off Topic")
        .setDescription("Not about AEZA. Same rules still apply."),
    ],
  });

  /* --------------------------------------------------------------- tickets */
  await post(guild, "ticket", {
    embeds: [
      new EmbedBuilder()
        .setColor(GOLD)
        .setTitle("Support Tickets")
        .setDescription(
          [
            "Pick a category below and a **private thread** opens.",
            "Only you and staff can see it.",
            "",
              "**💎 Refill** — out of A$, or your balance looks wrong",
            "**🔑 Buy** — purchase a key",
            "**🚩 Report** — someone broke a rule",
            "**💬 Other** — anything else",
          ].join("\n")
        )
        .setFooter({ text: "Close with /close inside the thread." }),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("ticket_open")
          .setPlaceholder("Choose a ticket type")
          .addOptions(
            TICKET_TYPES.map((t) => ({
              label: t.label,
              value: t.value,
              description: t.desc,
              emoji: t.emoji,
            }))
          )
      ),
    ],
  });

  /* ----------------------------------------------------------------- staff */
  await post(guild, "bot-cmds", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Bot Commands")
        .setDescription("Staff only.")
        .addFields(
          {
            name: "Keys",
            value: [
              "`/gen` — create a key (modal asks for A$)",
              "`/refill key amount` — add A$",
              "`/setbal key amount` — set exactly",
              "`/keyinfo key` — balance + history",
              "`/revoke key` — disable",
              "`/keys` — list all",
            ].join("\n"),
          },
          { name: "Server", value: ["`/servinfo` — every role and what it can do", "`/close` — close a ticket thread"].join("\n") },
          { name: "Info", value: "`/prices` — cost per message" }
        ),
    ],
  });

  await post(guild, "staff-chat", {
    embeds: [new EmbedBuilder().setColor(0x3d2b1f).setTitle("Staff Chat").setDescription("Internal only.")],
  });

  console.log("\nDone.\n");
  process.exit(0);
});

client.login(TOKEN);
