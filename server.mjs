/*
 * Single-process entrypoint for Render.
 *
 * Next.js and the Discord bot must share one filesystem because /api/keys/*
 * reads the JSON files the bot writes. Two Render services would each get
 * their own disk, so both run here in one process:
 *
 *   node server.mjs
 *
 * Next handles HTTP on $PORT; the bot runs in-process and its own health
 * server is skipped (Next already answers /api/health).
 */

import next from "next";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT || 3000);
const hostname = "0.0.0.0";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

await app.prepare();

/* The bot is plain ESM with side effects, so it only runs when imported. */
const startBot = process.env.DISCORD_BOT_TOKEN
  ? import("./bot/index.mjs").catch((e) => {
      console.error("bot failed to start:", e);
    })
  : Promise.resolve(console.log("no DISCORD_BOT_TOKEN — bot disabled"));

const { createServer } = await import("node:http");
createServer((req, res) => handle(req, res)).listen(port, hostname, () => {
  console.log(`AEZA web on http://${hostname}:${port}`);
});

await startBot;

void fileURLToPath;
void path;
