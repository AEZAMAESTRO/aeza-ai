/*
 * Channel copy for AEZA AI.
 *
 * Run after setup-server.mjs:  node bot/content.mjs
 *
 * Fills welcome / rules / announcements / and the intros for every public
 * channel. Skips #pricing on purpose — that one is written by hand.
 */

import fs from "node:fs";
import path from "node:path";
import {
  Client,
  GatewayIntentBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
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
const GUILD_ID = env.DISCORD_GUILD_ID;
const SITE = env.AEZA_SITE_URL || "http://localhost:3000";
const INVITE = env.NEXT_PUBLIC_DISCORD_INVITE || "https://discord.gg/SWbUFCW8uT";

const BROWN = 0x6b4226;
const TAN = 0xc08a4c;

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const channel = (guild, name) =>
  guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === name);

async function post(guild, name, payload, { replace = true } = {}) {
  const ch = channel(guild, name);
  if (!ch) return console.log(`  ! #${name} missing`);

  if (replace) {
    const existing = await ch.messages.fetch({ limit: 50 }).catch(() => null);
    if (existing) {
      const mine = existing.filter((m) => m.author.id === client.user.id);
      for (const m of mine.values()) await m.delete().catch(() => {});
    }
  }
  await ch.send(payload);
  console.log(`  ✓ #${name}`);
}

client.once("clientReady", async () => {
  const guild = client.guilds.cache.get(GUILD_ID);
  if (!guild) {
    console.error(`Guild ${GUILD_ID} not found.`);
    process.exit(1);
  }
  console.log(`\nWriting channel content for ${guild.name}\n`);

  const rulesCh = channel(guild, "rules");
  const clipsCh = channel(guild, "aeza-clips");
  const showcaseCh = channel(guild, "showcase");
  const helpCh = channel(guild, "help");
  const bugCh = channel(guild, "bug-reports");
  const sugCh = channel(guild, "suggestions");
  const ticketCh = channel(guild, "open-a-ticket");
  const verifyCh = channel(guild, "verify");

  /* ---------------------------------------------------------------- welcome */
  await post(guild, "welcome", {
    embeds: [
      new EmbedBuilder()
        .setColor(TAN)
        .setTitle("AEZA AI")
        .setDescription(
          [
            "**No filters. No lectures.**",
            "",
            "An uncensored AI that answers like a sharp friend, not a corporate assistant.",
            "It reads images, writes real code, and takes a side when you ask for one.",
            "",
            `**Start here →** <#${verifyCh?.id ?? ""}>`,
            "",
            `Website · ${SITE}`,
            `Invite · ${INVITE}`,
          ].join("\n")
        )
        .setFooter({ text: "AEZA AI — unfiltered" }),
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
            "**1.** Be decent. No slurs, no spam, no drama.",
            `**2.** Keep self-promo in <#${showcaseCh?.id ?? ""}>.`,
            `**3.** Post your AEZA work in <#${clipsCh?.id ?? ""}>.`,
            "**4.** No leaking other people's paid content.",
            `**5.** Questions go in <#${helpCh?.id ?? ""}>. Bugs go in <#${bugCh?.id ?? ""}>.`,
            "**6.** One account per person. Sharing a key is at your own risk.",
            "",
            "Breaking a rule gets a warning, then a mute, then a kick. Selling or leaking keys skips straight to a ban.",
          ].join("\n")
        )
        .setFooter({ text: "By staying here you agree to these." }),
    ],
  });

  /* ----------------------------------------------------------- announcements */
  await post(guild, "announcements", {
    embeds: [
      new EmbedBuilder()
        .setColor(TAN)
        .setTitle("Announcements")
        .setDescription(
          [
            "Product updates, model changes, new features and outages land here.",
            "",
            "**Muted?** React to the latest post so you still get pinged for the big ones.",
            "",
            "Only staff post in this channel.",
          ].join("\n")
        ),
    ],
  });

  /* ------------------------------------------------------- community intros */
  await post(guild, "general", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("General")
        .setDescription(
          [
            "Anything goes. Talk about AEZA, your projects, or nothing in particular.",
            "",
            `Need help? <#${helpCh?.id ?? ""}>`,
            `Showing off? <#${clipsCh?.id ?? ""}>`,
          ].join("\n")
        ),
    ],
  });

  await post(guild, "aeza-clips", {
    embeds: [
      new EmbedBuilder()
        .setColor(TAN)
        .setTitle("AEZA Clips")
        .setDescription(
          [
            "**Post what you made with AEZA.**",
            "",
            "Videos, screenshots, generated sites, scripts, anything the AI helped you build.",
            "One clip per message. Add a line about what it is and what prompt got you there.",
            "",
            "No self-promo links. That is what showcase is for.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "showcase", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Showcase")
        .setDescription(
          [
            "Drop your own work here — sites, apps, art, services.",
            "",
            "**Format**",
            "```",
            "Name:",
            "What it is:",
            "Link:",
            "Built with AEZA? yes / no",
            "```",
            "",
            "One post per project. Bump it weekly instead of reposting.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "suggestions", {
    embeds: [
      new EmbedBuilder()
        .setColor(TAN)
        .setTitle("Suggestions")
        .setDescription(
          [
            "Ideas for AEZA go here.",
            "",
            "**One idea per message.** Say what you want and why it matters.",
            "React 👍 on ideas you want. The most reacted get looked at first.",
            "",
            "Duplicate ideas get merged into the top-voted one.",
          ].join("\n")
        ),
    ],
  });

  /* --------------------------------------------------------------- support */
  await post(guild, "help", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Help")
        .setDescription(
          [
            "Stuck? Ask here before opening a ticket.",
            "",
            "**Include:**",
            "• what you were trying to do",
            "• what happened instead",
            "• your power level (Light / Medium / High / Max)",
            "• a screenshot if it is visual",
            "",
            "Do **not** post your key. Just the last 4 characters.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "bug-reports", {
    embeds: [
      new EmbedBuilder()
        .setColor(0x8b5a2b)
        .setTitle("Bug Reports")
        .setDescription(
          [
            "Something broken? Post it in this format so it can be reproduced.",
            "",
            "```",
            "What happened:",
            "What you expected:",
            "Steps to reproduce:",
            "Power: light / medium / high / max",
            "Browser / device:",
            "Screenshot:",
            "```",
            "",
            "One bug per message. Reply in-thread, don't start a new post.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "open-a-ticket", {
    embeds: [
      new EmbedBuilder()
        .setColor(TAN)
        .setTitle("Open a Ticket")
        .setDescription(
          [
            "Need to talk to staff privately?",
            "",
            "• **Refill** — out of A$, or your balance looks wrong",
            "• **Purchase** — buying a key",
            "• **Report** — someone broke a rule",
            "• **Other** — anything that does not fit",
            "",
            "Press the button and a private thread opens. Only you and staff can see it.",
          ].join("\n")
        ),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("ticket_refill").setLabel("Refill").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("ticket_buy").setLabel("Purchase").setStyle(ButtonStyle.Success).setEmoji("🔑"),
        new ButtonBuilder().setCustomId("ticket_report").setLabel("Report").setStyle(ButtonStyle.Secondary).setEmoji("🚩"),
        new ButtonBuilder().setCustomId("ticket_other").setLabel("Other").setStyle(ButtonStyle.Secondary).setEmoji("💬")
      ),
    ],
  });

  /* ------------------------------------------------------------------ staff */
  await post(guild, "bot-cmds", {
    embeds: [
      new EmbedBuilder()
        .setColor(BROWN)
        .setTitle("Bot Commands")
        .setDescription(
          [
            "Staff only. Nothing here is visible to members.",
            "",
            "```",
            "/gen                 create a key (modal asks for A$)",
            "/refill  key amount  add A$ to an existing key",
            "/setbal  key amount  set a balance exactly",
            "/keyinfo key         balance + recent history",
            "/revoke  key         disable a key",
            "/keys                list every key",
            "/prices              show the price per message",
            "```",
            "",
            "**Refill workflow** — the member DMs you their key, you run `/refill`, screenshot the reply, done.",
          ].join("\n")
        ),
    ],
  });

  await post(guild, "staff-chat", {
    embeds: [
      new EmbedBuilder()
        .setColor(0x3d2b1f)
        .setTitle("Staff Chat")
        .setDescription("Internal only. Tickets, decisions, complaints."),
    ],
  });

  console.log("\nDone.\n");
  process.exit(0);
});

client.login(TOKEN);
