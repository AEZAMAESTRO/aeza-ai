import { NextRequest } from "next/server";
import { readKey, formatA } from "@/server/tokens";

/* Polled by the badge so the balance stays in sync with bot-side refills. */
export async function POST(req: NextRequest) {
  const { key } = (await req.json().catch(() => ({}))) as { key?: string };
  const rec = key ? readKey(key) : null;
  if (!rec) return Response.json({ ok: false }, { status: 404 });
  return Response.json({
    ok: true,
    balance: rec.balance,
    balanceLabel: formatA(rec.balance),
    revoked: !!rec.revoked,
  });
}
