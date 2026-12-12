/*
 * Renders the "welcome" card: a 1024x500 banner in the AEZA palette with the
 * member's avatar in a ring, their name, and the Tuwaiq ridge silhouette.
 *
 * Pure SVG → PNG via sharp, so there are no canvas/native-font headaches on
 * Render.
 */

import sharp from "sharp";

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));

export async function buildWelcomeCard({ username, avatarPng, memberCount }) {
  const W = 1024;
  const H = 500;
  const AVA = 190;
  const avaX = 96;
  const avaY = (H - AVA) / 2;

  const base = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1b1410"/>
      <stop offset="55%" stop-color="#241b15"/>
      <stop offset="100%" stop-color="#120d09"/>
    </linearGradient>
    <radialGradient id="glow" cx="72%" cy="18%" r="70%">
      <stop offset="0%" stop-color="#c08a4c" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#c08a4c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffd9a3"/>
      <stop offset="50%" stop-color="#d8a24a"/>
      <stop offset="100%" stop-color="#8a5426"/>
    </linearGradient>
    <linearGradient id="ridge" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c78a4e" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#7a4f28" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="text" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fdf3e6"/>
      <stop offset="100%" stop-color="#dcc3a6"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>

  <!-- Tuwaiq escarpment, low in frame -->
  <path d="M0 372 L150 372 L262 322 L470 322 L560 352 L648 386 L820 372 L1024 380 L1024 500 L0 500 Z" fill="url(#ridge)"/>
  <path d="M262 322 L470 322 L560 352" fill="none" stroke="#e9b878" stroke-opacity="0.35" stroke-width="2"/>

  <!-- thin inner frame -->
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="22" fill="none" stroke="#c08a4c" stroke-opacity="0.22" stroke-width="2"/>
</svg>`;

  const avatar = await sharp(avatarPng)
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

  /*
   * Gradients must be re-declared here: each composite layer is its own SVG
   * document, so `url(#text)` from the base layer does not resolve. Missing
   * this is why "AEZA AI" rendered invisible the first time.
   */
  const overlay = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="text" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fdf3e6"/>
      <stop offset="100%" stop-color="#dcc3a6"/>
    </linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffd9a3"/>
      <stop offset="50%" stop-color="#d8a24a"/>
      <stop offset="100%" stop-color="#8a5426"/>
    </linearGradient>
  </defs>
  <!-- avatar ring -->
  <circle cx="${avaX + AVA / 2}" cy="${avaY + AVA / 2}" r="${AVA / 2 + 7}" fill="none" stroke="url(#ring)" stroke-width="4"/>
  <circle cx="${avaX + AVA / 2}" cy="${avaY + AVA / 2}" r="${AVA / 2 + 15}" fill="none" stroke="#c08a4c" stroke-opacity="0.18" stroke-width="2"/>

  <text x="336" y="196" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="26" letter-spacing="7" fill="#c08a4c" font-weight="600">WELCOME TO</text>

  <text x="336" y="258" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="62" fill="#fdf3e6" font-weight="800" letter-spacing="-1">AEZA AI</text>

  <text x="338" y="322" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="42" fill="#e8d5bd" font-weight="700">${esc(username)}</text>

  <text x="338" y="366" font-family="Segoe UI, Inter, Helvetica, Arial, sans-serif"
        font-size="19" fill="#a08d7c" letter-spacing="0.5">member #${esc(memberCount)} · no filters, no lectures</text>
</svg>`;

  return sharp(Buffer.from(base))
    .composite([
      { input: avatar, left: Math.round(avaX), top: Math.round(avaY) },
      { input: Buffer.from(overlay) },
    ])
    .png()
    .toBuffer();
}
