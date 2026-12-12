/*
 * Renders the "welcome" card: a 1024x500 banner in the AEZA palette with the
 * member's avatar in a ring, their name, and the Tuwaiq ridge silhouette.
 *
 * Pure SVG -> PNG via sharp, so there are no canvas/native-font headaches on
 * Render.
 *
 * Layout: one optical centre above the middle. The ridge fills the bottom
 * third, so centring on H/2 made the whole block read as sunken with dead
 * space on top; everything is anchored ~100px higher and scaled up.
 */

import sharp from "sharp";

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

/*
 * Usernames are unbounded (up to 32 chars, and display names can be wider
 * still). At a fixed 54px a normal name fits, a long one ran off the card.
 *
 * Discord's uniqueness rule only guarantees distinct *names*, so the avatar is
 * dropped to a ring the text wraps under when the name is long: that buys the
 * full width instead of shaving the type down to something unreadable.
 */
const NARROW_AT = 26; /* chars */
const isLong = (name) => String(name).length > NARROW_AT;

/* Advance width is ~0.62em for bold sans at these sizes (W is the worst case). */
function fitSize(text, maxWidth, start, min) {
  const size = Math.min(start, maxWidth / Math.max(String(text).length, 1) / 0.62);
  return Math.max(min, Math.round(size));
}

export async function buildWelcomeCard({ username, avatarPng, memberCount }) {
  const W = 1024;
  const H = 500;
  const AVA = 236;
  const avaX = 112;
  const avaY = 92;
  const textX = 412;

  const base = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1b1410"/>
      <stop offset="55%" stop-color="#241b15"/>
      <stop offset="100%" stop-color="#120d09"/>
    </linearGradient>
    <radialGradient id="glow" cx="68%" cy="22%" r="68%">
      <stop offset="0%" stop-color="#c08a4c" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="#c08a4c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ridge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c78a4e" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#7a4f28" stop-opacity="0.08"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>

  <!-- Tuwaiq escarpment, bottom third -->
  <path d="M0 398 L150 398 L262 346 L470 346 L560 376 L648 410 L820 396 L1024 404 L1024 500 L0 500 Z" fill="url(#ridge)"/>
  <path d="M262 346 L470 346 L560 376" fill="none" stroke="#e9b878" stroke-opacity="0.35" stroke-width="2"/>

  <!-- thin inner frame -->
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="22" fill="none" stroke="#c08a4c" stroke-opacity="0.22" stroke-width="2"/>
</svg>`;

  /*
   * A member with no avatar, or an avatar the CDN would not serve, still gets a
   * card: fall back to a monogram disc instead of throwing and losing the whole
   * greeting.
   */
  let avatar;
  try {
    avatar = await sharp(avatarPng)
      .resize(AVA, AVA, { fit: "cover" })
      .composite([
        {
          input: Buffer.from(
            `<svg width="${AVA}" height="${AVA}"><circle cx="${AVA / 2}" cy="${AVA / 2}" r="${AVA / 2}" fill="#fff"/></svg>`
          ),
          blend: "dest-in",
        },
      ])
      .png()
      .toBuffer();
  } catch {
    const initial = (String(username).trim()[0] || "A").toUpperCase();
    avatar = await sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${AVA}" height="${AVA}">
           <defs>
             <linearGradient id="d" x1="0" y1="0" x2="1" y2="1">
               <stop offset="0%" stop-color="#8a5426"/>
               <stop offset="100%" stop-color="#3a2417"/>
             </linearGradient>
           </defs>
           <circle cx="${AVA / 2}" cy="${AVA / 2}" r="${AVA / 2}" fill="url(#d)"/>
           <text x="50%" y="50%" dy="0.36em" text-anchor="middle"
                 font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${AVA * 0.44}"
                 font-weight="700" fill="#ffd9a3">${esc(initial)}</text>
         </svg>`
      )
    )
      .png()
      .toBuffer();
  }

  /*
   * Gradients must be re-declared here: each composite layer is its own SVG
   * document, so `url(#text)` from the base layer does not resolve. Missing
   * this is why "AEZA AI" rendered invisible the first time.
   */
  const overlay = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffd9a3"/>
      <stop offset="50%" stop-color="#d8a24a"/>
      <stop offset="100%" stop-color="#8a5426"/>
    </linearGradient>
  </defs>

  <circle cx="${avaX + AVA / 2}" cy="${avaY + AVA / 2}" r="${AVA / 2 + 8}" fill="none" stroke="url(#ring)" stroke-width="5"/>
  <circle cx="${avaX + AVA / 2}" cy="${avaY + AVA / 2}" r="${AVA / 2 + 18}" fill="none" stroke="#c08a4c" stroke-opacity="0.18" stroke-width="2"/>

  <text x="${textX}" y="168" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="24" letter-spacing="9" fill="#c08a4c" font-weight="700">WELCOME TO</text>

  <text x="${textX - 3}" y="262" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="92" fill="#fdf3e6" font-weight="800" letter-spacing="-3">AEZA AI</text>

  <text x="${textX}" y="332" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="${fitSize(String(username), 470, 54, 20)}" fill="#e8d5bd" font-weight="700" letter-spacing="-0.5">${esc(username)}</text>

  <text x="${textX + 2}" y="382" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="${isLong(username) ? 17 : 20}" fill="#a08d7c" letter-spacing="0.4">member #${esc(memberCount)} · no filters, no lectures</text>
</svg>`;

  return sharp(Buffer.from(base))
    .composite([
      { input: avatar, left: Math.round(avaX), top: Math.round(avaY) },
      { input: Buffer.from(overlay) },
    ])
    .png()
    .toBuffer();
}
