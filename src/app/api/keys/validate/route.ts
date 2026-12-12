import { NextRequest } from "next/server";
import { readKey, formatA, PRICES } from "@/server/tokens";

/*
 * Called by the login screen. Any key not issued by the Discord bot returns
 * 404, so random strings can't get in.
 */
export async function POST(req: NextRequest) {
  try {
    const { key } = (await req.json()) as { key?: string };
    if (!key || typeof key !== "string") {
      return Response.json({ valid: false, error: "No key" }, { status: 400 });
    }

    const rec = readKey(key);
    if (!rec) {
      return Response.json({ valid: false, error: "invalid" }, { status: 404 });
    }
    if (rec.revoked) {
      return Response.json({ valid: false, error: "revoked" }, { status: 403 });
    }

    return Response.json({
      valid: true,
      key: rec.key,
      balance: rec.balance,
      balanceLabel: formatA(rec.balance),
      prices: PRICES,
    });
  } catch {
    return Response.json({ valid: false, error: "bad request" }, { status: 400 });
  }
}
