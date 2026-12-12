/*
 * Health probe.
 *
 * Render's blueprint uses `/` as the check, but `/` renders the whole app
 * shell; this answers instantly and is what the bot's keep-alive pings. In the
 * embedded (single process) layout Next owns the port, so the bot's own
 * standalone server never starts and this route is the only /health there is.
 */

export function GET() {
  return Response.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    at: new Date().toISOString(),
  });
}
