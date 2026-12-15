import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const config = JSON.parse(await fs.readFile(path.join(here, 'config.json'), 'utf8'));

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

const THEMES = {
  light: {
    card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A',
    grid: '#F1E2DD', dim: '#EAD3CC',
    shades: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#C01014', '#9A0B10', '#6E0709'],
    accent: '#E1141A',
  },
  dark: {
    card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B',
    grid: '#24100F', dim: '#2E1A1C',
    shades: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E', '#FF8A8E', '#FFC2C2'],
    accent: '#FF5A5E',
  },
};

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function sampleData() {
  const rand = seeded(20261215);
  const days = [];
  const start = new Date();
  start.setDate(start.getDate() - 364);
  for (let i = 0; i < 365; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const r = rand();
    const count = r < 0.22 ? 0 : Math.floor(r * 11);
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  let longest = 0, current = 0, longestStart = null, longestEnd = null, runStart = null;
  for (const day of days) {
    if (day.count > 0) {
      if (current === 0) runStart = day.date;
      current += 1;
      if (current > longest) { longest = current; longestStart = runStart; longestEnd = day.date; }
    } else current = 0;
  }
  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    if (days[i].count > 0) currentStreak += 1;
    else break;
  }
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
  return {
    sample: true,
    fetchedAt: null,
    createdYear: 2025,
    repos: [
      { name: 'openzt2', description: 'Open-source engine reimplementation of Zoo Tycoon 2', pushedAt: daysAgo(0), language: 'C++' },
      { name: 'auralis-android', description: 'A sleek, modern open-source Android music player', pushedAt: daysAgo(3), language: 'Kotlin' },
      { name: 'mk64-player', description: 'Native Mario Kart 64 player for Windows and Android', pushedAt: daysAgo(9), language: 'C' },
      { name: 'yume-anime-chat', description: 'Anime character chat on Cloudflare + Gemini', pushedAt: daysAgo(20), language: 'TypeScript' },
      { name: 'sm64-port-cross-platform', description: 'Cross-platform port of Super Mario 64', pushedAt: daysAgo(60), language: 'C' },
    ],
    stats: { commits: 487, prs: 32, issues: 18, stars: 96, repos: 24, followers: 312 },
    calendar: {
      total: days.reduce((a, d) => a + d.count, 0),
      currentStreak, longestStreak: longest, longestStart, longestEnd, days,
    },
    languages: [
      { name: 'TypeScript', percent: 42 }, { name: 'Kotlin', percent: 18 },
      { name: 'C', percent: 14 }, { name: 'JavaScript', percent: 11 },
      { name: 'Python', percent: 8 }, { name: 'CSS', percent: 4 },
      { name: 'HTML', percent: 3 },
    ],
  };
}

async function loadData() {
  try {
    const raw = await fs.readFile(path.join(here, 'data', 'github.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return sampleData();
  }
}

const data = await loadData();

/* ------------------------------------------------------------------ */
/* Font                                                                */
/* ------------------------------------------------------------------ */

const fontBuffer = await fs.readFile(path.join(here, 'fonts', 'JetBrainsMono.woff2'));
const fontCache = new Map();
async function fontCss(chars) {
  const key = [...new Set(chars)].sort().join('');
  if (fontCache.has(key)) return fontCache.get(key);
  let subset;
  try {
    subset = await subsetFont(fontBuffer, key || 'x', { targetFormat: 'woff2' });
  } catch {
    subset = fontBuffer;
  }
  const css = `@font-face{font-family:'JetBrains Mono';src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2');font-weight:400;font-display:swap}`;
  fontCache.set(key, css);
  return css;
}

/* ------------------------------------------------------------------ */
/* SVG helpers                                                         */
/* ------------------------------------------------------------------ */

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function shortHash(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(7, '0').slice(0, 7);
}

function fit(str, size, maxWidth) {
  const max = Math.max(4, Math.floor(maxWidth / (size * 0.62)));
  const s = String(str);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function txt(x, y, str, { size = 16, fill = '#fff', anchor = 'start', opacity = 1, cls = '' } = {}) {
  return `<text x="${x}" y="${y}" font-family="JetBrains Mono, monospace" font-size="${size}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}" class="${cls}">${esc(str)}</text>`;
}

function rect(x, y, w, h, fill, extra = '') {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}" ${extra}/>`;
}

function waveIndex(x, y, waves, period, buildPortion = 0.2) {
  const norm = (x / 1280) * 0.75 + (y / 420) * 0.25;
  return Math.min(waves - 1, Math.floor(norm * waves * (buildPortion / 0.2)));
}

function animationCss(waves, period, kind = 'wave') {
  const buildEnd = period * 0.2;
  const holdEnd = period * 0.8;
  const fadeEnd = period * 0.86;
  const p = (x) => `${((x / period) * 100).toFixed(2)}%`;
  let css = '';
  for (let g = 0; g < waves; g += 1) {
    const s = (g / waves) * buildEnd;
    const e = s + (buildEnd / waves) * 1.6;
    const from = kind === 'flip' ? 'opacity:0;transform:scaleX(.05)' : 'opacity:0;transform:scale(.2)';
    const to = kind === 'flip' ? 'opacity:1;transform:scaleX(1)' : 'opacity:1;transform:scale(1)';
    const out = kind === 'flip' ? 'opacity:0;transform:scaleX(.05)' : 'opacity:0;transform:scale(.5)';
    css += `@keyframes ${kind}${g}{0%,${p(s)}{${from}}${p(e)},${p(holdEnd)}{${to}}${p(fadeEnd)},100%{${out}}}`;
  }
  return css;
}

function waveRules(waves, period, kind = 'wave') {
  let rules = `.${kind}{transform-box:fill-box;transform-origin:center;animation-duration:${period}s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.85,.25,1)}`;
  for (let g = 0; g < waves; g += 1) rules += `.${kind}${g}{animation-name:${kind}${g}}`;
  return rules;
}

function reducedMotion(waves, kind = 'wave') {
  let s = `@media (prefers-reduced-motion:reduce){`;
  for (let g = 0; g < waves; g += 1) s += `.${kind}${g},.flip${g},.sweep,.draw,.grow,.drop,.fade{animation:none!important;opacity:1!important;transform:none!important;stroke-dashoffset:0!important}`;
  return `${s}}`;
}

async function wrap(card, theme) {
  const t = THEMES[theme];
  const chars = [...card.chars, ...String(config.name), ...String(config.role), ...String(config.location), 'git log --graph', 'ls ~/stack | wc -l 16', 'projects', 'ls ~/projects', 'git push origin main', 'Everything up-to-date', 'Sample data', 'commits', 'pull requests', 'issues', 'stars', 'repos', 'followers', 'total', 'current', 'longest', 'streak'];
  const font = await fontCss(chars);
  const kind = card.kind || 'wave';
  const styles = `
    ${font}
    ${animationCss(card.waves || 14, card.period || 12, kind)}
    ${animationCss(card.waves || 14, card.period || 12, 'flip')}
    ${waveRules(card.waves || 14, card.period || 12, kind)}
    ${waveRules(card.waves || 14, card.period || 12, 'flip')}
    .sweep{animation:sweep ${card.period || 12}s infinite;transform-box:fill-box}
    @keyframes sweep{0%,60%{transform:translateX(-120%)}75%,100%{transform:translateX(120%)}}
    .draw{stroke-dasharray:${card.lineLen || 800};stroke-dashoffset:${card.lineLen || 800};animation:draw ${card.period || 12}s infinite}
    @keyframes draw{0%,10%{stroke-dashoffset:${card.lineLen || 800}}55%,80%{stroke-dashoffset:0}86%,100%{stroke-dashoffset:${card.lineLen || 800}}}
    .drop{animation:drop ${card.period || 12}s infinite;transform-box:fill-box;transform-origin:bottom}
    @keyframes drop{0%,5%{transform:translateY(-40px);opacity:0}20%,80%{transform:translateY(0);opacity:1}86%,100%{transform:translateY(-40px);opacity:0}}
    .fade{animation:fade ${card.period || 12}s infinite}
    @keyframes fade{0%,8%{opacity:0}20%,80%{opacity:1}86%,100%{opacity:0}}
    ${reducedMotion(card.waves || 14)}
  `;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${card.w}" height="${card.h}" viewBox="0 0 ${card.w} ${card.h}" role="img">`
    + `<title>${esc(card.title)}</title>`
    + `<style>${styles}</style>`
    + `<rect width="100%" height="100%" rx="14" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>`
    + card.body
    + `</svg>`;
}

function sampleLabel(t, x, y) {
  return data.sample ? txt(x, y, 'Sample data', { size: 12, fill: t.muted, anchor: 'end' }) : '';
}

/* ------------------------------------------------------------------ */
/* 5x7 pixel font                                                      */
/* ------------------------------------------------------------------ */

const GLYPHS = {
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110',
  C: '011111000010000100001000010000001111', D: '11110100011000110001100011000111110',
  E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
  G: '01111100001000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '11111001000010000100001000010011111', J: '00111000100001000010000101001001100',
  K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001110011010110011100011000110001',
  O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000',
  Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100',
  W: '10001100011000110101101011101110001', X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
  a: '00000000000111000001011111000101111', b: '10000100001011011001100011000111110',
  c: '000000000001111100001000010000001111', d: '00001000010110110011100011000101111',
  e: '00000000000111010001111111000001111', f: '00110010010100011100010000100001000',
  g: '00000011111000110001011110000101110', h: '10000100001011011001100011000110001',
  i: '00100000001100001000010000100001110', j: '00010000000110000100001001001001100',
  k: '10000100001001010100110001010010010', l: '01100001000010000100001000010001110',
  m: '00000000001101010101101011010110101', n: '00000000001011011001100011000110001',
  o: '00000000000111010001100011000101110', p: '00000111101000110001111101000010000',
  q: '00000011011001110001011110000100001', r: '00000000001011011001100001000010000',
  s: '00000000000111110000011100001111110', t: '01000010001110001000010000100100110',
  u: '00000000001000110001100011001101101', v: '00000000001000110001100010101000100',
  w: '00000000001000110001101011010101010', x: '000000000010001010100010001010010001',
  y: '00000100011000110001011110000101110', z: '00000000001111100010001000100011111',
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110',
  2: '01110100010000100110010001000011111', 3: '11110000010000101110000010000111110',
  4: '00010001100101010010111110001000010', 5: '11111100001000011110000010000111110',
  6: '01110100001000011110100011000101110', 7: '11111000010001000100010000100001000',
  8: '01110100011000101110100011000101110', 9: '01110100011000101111000010000101110',
  ' ': '00000000000000000000000000000000000',
  '-': '00000000000000011111000000000000000',
  '.': '00000000000000000000000001100011000',
  ':': '00000011000110000000011000110000000',
  '/': '00001000100001000100010001000100010',
  '(': '00010001000010000100001000010000010',
  ')': '01000001000010000010000010000100010',
  '>': '01000001000010000001000010000100010',
  '#': '01010010101111101010111110101001010',
  '~': '00000000000100110110000000000000000',
};

function pixels(str) {
  const out = Array.from({ length: 7 }, () => []);
  for (const ch of str) {
    const g = GLYPHS[ch] || GLYPHS[ch.toUpperCase()] || GLYPHS[' '];
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 5; c += 1) out[r].push(g[r * 5 + c] === '1');
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */

const ICON_MAP = {
  javascript: 'siJavascript', typescript: 'siTypescript', react: 'siReact',
  'next.js': 'siNextdotjs', nextjs: 'siNextdotjs', 'node.js': 'siNodedotjs',
  nodejs: 'siNodedotjs', python: 'siPython', kotlin: 'siKotlin', c: 'siC',
  git: 'siGit', docker: 'siDocker', cloudflare: 'siCloudflare', figma: 'siFigma',
  vite: 'siVite', 'tailwind css': 'siTailwindcss', tailwindcss: 'siTailwindcss',
  html: 'siHtml5', css: 'siCss', gsap: null, 'three.js': null, instagram: 'siInstagram',
  x: 'siX', github: 'siGithub', tiktok: 'siTiktok', youtube: 'siYoutube',
  gmail: 'siGmail', email: 'siGmail',
};

function iconSvg(name, x, y, size, color) {
  const key = ICON_MAP[String(name).toLowerCase()];
  const icon = key ? icons[key] : null;
  if (icon) {
    return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}"><path d="${icon.path}"/></svg>`;
  }
  if (/linked/i.test(name)) {
    return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2"><rect x="3" y="8" width="4" height="12" rx="1"/><circle cx="5" cy="4.5" r="2" fill="${color}" stroke="none"/><path d="M11 20V8h4v1.8c.8-1.3 2-2 3.5-2 2.5 0 3.5 1.6 3.5 4.4V20h-4v-6.5c0-1.4-.5-2.2-1.7-2.2-1.3 0-1.8.9-1.8 2.3V20z"/></svg>`;
  }
  if (/gsap|three/i.test(name)) {
    const letter = /gsap/i.test(name) ? 'G' : '3';
    return txt(x + size / 2, y + size * 0.78, letter, { size: size * 0.8, fill: color, anchor: 'middle' });
  }
  return txt(x + size / 2, y + size * 0.78, String(name).slice(0, 2).toUpperCase(), { size: size * 0.55, fill: color, anchor: 'middle' });
}

/* ------------------------------------------------------------------ */
/* Avatar                                                              */
/* ------------------------------------------------------------------ */

let avatarGrid = null;
async function getAvatarGrid() {
  if (avatarGrid) return avatarGrid;
  const { data, info } = await sharp(path.join(here, 'avatar.jpg'))
    .resize(40, 40, { fit: 'cover', position: 'attention' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const grid = [];
  for (let y = 0; y < 40; y += 1) {
    const row = [];
    for (let x = 0; x < 40; x += 1) {
      const i = (y * info.width + x) * info.channels;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      row.push(Math.min(6, Math.round(((255 - lum) / 255) * 6)));
    }
    grid.push(row);
  }
  avatarGrid = grid;
  return grid;
}

/* ------------------------------------------------------------------ */
/* Card: header                                                        */
/* ------------------------------------------------------------------ */

async function headerCard(theme) {
  const t = THEMES[theme];
  const w = 1280, h = 420, period = 13, waves = 18;
  const grid = await getAvatarGrid();
  let body = '';

  const sq = 7.6, gap = 0.6, ax = 42, ay = 46;
  body += `<g opacity="0.98">`;
  for (let y = 0; y < 40; y += 1) {
    for (let x = 0; x < 40; x += 1) {
      const v = grid[y][x];
      const g = waveIndex(ax + x * (sq + gap), ay, waves, period);
      body += rect(ax + x * (sq + gap), ay + y * (sq + gap), sq, sq, t.shades[v], `class="wave wave${g}"`);
    }
  }
  body += `</g>`;

  const gx = 408, gy = 56, cell = 17, gapc = 4, cols = 37;
  const glyphs = pixels(config.name);
  const nameSet = new Set();
  glyphs.forEach((row, r) => row.forEach((on, c) => { if (on) nameSet.add(`${c}:${r}`); }));
  const nameOffset = Math.max(0, Math.floor((cols - glyphs[0].length) / 2));
  const rand = seeded(77);

  body += `<g>`;
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < 7; r += 1) {
      const px = gx + c * (cell + gapc), py = gy + r * (cell + gapc);
      if (nameSet.has(`${c - nameOffset}:${r}`)) {
        const g = Math.min(waves - 1, Math.floor((c / cols) * waves));
        body += rect(px, py, cell, cell, t.shades[6], `class="wave wave${g}"`);
      } else {
        const v = Math.floor(rand() * 2);
        body += rect(px, py, cell, cell, t.shades[v], 'opacity="0.4"');
      }
    }
  }
  body += `</g>`;

  body += `<rect x="${gx - 10}" y="${gy - 10}" width="${cols * (cell + gapc) + 20}" height="${7 * (cell + gapc) + 20}" fill="url(#sweepGrad)" class="sweep" opacity="0.35" pointer-events="none"/>`;
  body += `<defs><linearGradient id="sweepGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${t.accent}" stop-opacity="0"/><stop offset="0.5" stop-color="${t.accent}" stop-opacity="0.8"/><stop offset="1" stop-color="${t.accent}" stop-opacity="0"/></linearGradient></defs>`;

  const infoY = 56 + 7 * (cell + gapc) + 42;
  body += rect(gx, infoY - 14, 9, 9, t.accent);
  body += txt(gx + 20, infoY - 5, config.role, { size: 19, fill: t.text });
  if (config.location) {
    body += rect(gx, infoY + 20, 9, 9, t.accent);
    body += txt(gx + 20, infoY + 29, config.location, { size: 16, fill: t.muted });
  }

  return { w, h, period, waves, kind: 'wave', title: `${config.name} — header`, body, chars: `${config.name}${config.role}${config.location}` };
}

/* ------------------------------------------------------------------ */
/* Card: about                                                         */
/* ------------------------------------------------------------------ */

function relativeDate(iso) {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days <= 7) return 'this week';
  if (days <= 14) return 'last week';
  if (days < 365) return new Date(iso).toLocaleString('en-US', { month: 'short', year: 'numeric' });
  return String(new Date(iso).getFullYear());
}

// The about log rewrites itself from the most recently pushed repositories,
// so the newest commit is always whatever the user is building right now.
function aboutItems(data, config) {
  const repos = (data.repos || []).filter((r) => r.name !== config.username).slice(0, 5);
  if (!repos.length) return config.about;
  const verbs = ['building', 'working on', 'shipped', 'shipped', 'started'];
  const items = repos.map((r, i) => ({
    message: `${verbs[i] || 'building'} ${r.name}${r.description ? `, ${r.description.replace(/[.!]+$/, '')}` : ''}`,
    date: relativeDate(r.pushedAt),
  }));
  items.push({ message: `init: ${config.username}`, date: String(data.createdYear || new Date().getFullYear()) });
  return items;
}

function aboutCard(theme, about) {
  const t = THEMES[theme];
  const w = 1280, h = 380, period = 12, waves = 10;
  let body = '';
  body += rect(34, 30, 10, 10, t.accent);
  body += txt(54, 40, 'about', { size: 20, fill: t.text });
  body += txt(120, 40, 'git log --graph', { size: 16, fill: t.muted });

  const lineLen = 6 * 52 + 20;
  const lx = 56, top = 92;
  body += `<line x1="${lx}" y1="${top}" x2="${lx}" y2="${top + 6 * 52}" stroke="${t.accent}" stroke-width="3" class="draw"/>`;

  about.forEach((item, i) => {
    const y = top + i * 52;
    const g = Math.min(waves - 1, i);
    body += `<circle cx="${lx}" cy="${y + 6}" r="7" fill="${t.card}" stroke="${t.accent}" stroke-width="3" class="wave wave${g}"/>`;
    body += rect(lx - 4, y + 2, 8, 8, t.accent, `class="wave wave${g}"`);
    const hash = shortHash(item.message);
    body += txt(lx + 30, y + 11, hash, { size: 16, fill: t.muted, cls: `wave wave${g}` });
    const head = i === 0 ? '(HEAD -> main) ' : '';
    const msg = fit(head + item.message, 16, 950);
    body += txt(lx + 140, y + 11, msg, { size: 16, fill: t.text, cls: `wave wave${g}` });
    body += txt(w - 34, y + 11, item.date, { size: 14, fill: t.muted, anchor: 'end', cls: `wave wave${g}` });
  });
  body += sampleLabel(t, w - 34, h - 16);
  return { w, h, period, waves, lineLen, title: 'About — git log', body, chars: about.map((a) => `${shortHash(a.message)}${a.message}${a.date}`).join('') + '(HEAD -> main)' };
}

/* ------------------------------------------------------------------ */
/* Card: stack                                                         */
/* ------------------------------------------------------------------ */

function stackCard(theme) {
  const t = THEMES[theme];
  const w = 1280, h = 330, period = 12, waves = 16;
  let body = '';
  body += rect(34, 28, 10, 10, t.accent);
  body += txt(54, 38, 'stack', { size: 20, fill: t.text });
  body += txt(118, 38, `ls ~/stack | wc -l ${config.stack.length}`, { size: 16, fill: t.muted });

  const cols = 8, tw = 144, th = 100, gx = 34, gy = 70, gap = 6;
  config.stack.slice(0, 16).forEach((name, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const x = gx + c * (tw + gap), y = gy + r * (th + gap);
    const g = i;
    body += `<g class="flip flip${g}" style="animation-delay:0s">`;
    body += `<rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="10" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>`;
    body += iconSvg(name, x + tw / 2 - 20, y + 16, 40, t.text);
    body += txt(x + tw / 2, y + th - 16, fit(name, 13, tw - 16), { size: 13, fill: t.text, anchor: 'middle' });
    body += `</g>`;
  });
  body += sampleLabel(t, w - 34, h - 12);
  return { w, h, period, waves, kind: 'flip', title: 'Stack', body, chars: config.stack.join('') };
}

/* ------------------------------------------------------------------ */
/* Card: stats                                                         */
/* ------------------------------------------------------------------ */

function statsCard(theme) {
  const t = THEMES[theme];
  const w = 630, h = 400, period = 12, waves = 12;
  const stats = [
    ['commits', data.stats.commits], ['pull requests', data.stats.prs],
    ['issues', data.stats.issues], ['stars', data.stats.stars], ['repos', data.stats.repos],
  ];
  let body = '';
  body += rect(28, 26, 9, 9, t.accent);
  body += txt(47, 36, 'stats', { size: 18, fill: t.text });
  body += txt(w - 28, 36, 'git status --short', { size: 13, fill: t.muted, anchor: 'end' });

  const max = Math.max(...stats.map((s) => s[1]), 1);
  const logMax = Math.log10(max + 1);
  const bw = 78, gap = 26, baseY = 306, maxH = 200;
  const startX = 36;
  stats.forEach(([label, value], i) => {
    const x = startX + i * (bw + gap);
    const blocks = Math.max(1, Math.round((Math.log10(value + 1) / logMax) * 12));
    const bh = 12, bgap = 3;
    for (let b = 0; b < blocks; b += 1) {
      const y = baseY - (b + 1) * (bh + bgap) + bgap;
      const g = Math.min(waves - 1, Math.floor((i / stats.length) * waves + (b / blocks) * 2));
      const shade = 2 + Math.min(4, Math.floor((b / Math.max(blocks, 1)) * 5));
      body += rect(x, y, bw, bh, t.shades[shade], `class="drop" style="animation-delay:${(i * 0.12 + b * 0.04).toFixed(2)}s"`);
    }
    body += txt(x + bw / 2, baseY - blocks * (bh + bgap) - 12, String(value), { size: 20, fill: t.text, anchor: 'middle', cls: 'fade' });
    body += txt(x + bw / 2, baseY + 26, label, { size: 12, fill: t.muted, anchor: 'middle' });
  });
  body += `<line x1="28" y1="${baseY + 5}" x2="${w - 28}" y2="${baseY + 5}" stroke="${t.border}" stroke-width="2"/>`;
  body += txt(28, 368, `followers ${data.stats.followers}`, { size: 13, fill: t.muted });
  body += sampleLabel(t, w - 28, 368);
  return { w, h, period, waves, title: 'Stats', body, chars: stats.map((s) => `${s[0]}${s[1]}`).join('') + `followers${data.stats.followers}` };
}

/* ------------------------------------------------------------------ */
/* Card: languages                                                      */
/* ------------------------------------------------------------------ */

function languagesCard(theme) {
  const t = THEMES[theme];
  const w = 630, h = 400, period = 12, waves = 14;
  let body = '';
  body += rect(28, 26, 9, 9, t.accent);
  body += txt(47, 36, 'languages', { size: 18, fill: t.text });
  body += txt(w - 28, 36, '1 square = 1%', { size: 13, fill: t.muted, anchor: 'end' });

  const langs = data.languages.slice(0, 7);
  const colorFor = (name) => {
    const key = ICON_MAP[String(name).toLowerCase()];
    const icon = key ? icons[key] : null;
    return icon ? `#${icon.hex}` : t.accent;
  };
  const cell = 24, gap = 3, gx = 34, gy = 66;
  const rand = seeded(9);
  for (let c = 0; c < 10; c += 1) {
    for (let r = 0; r < 10; r += 1) {
      const pct = r * 10 + c + 1;
      let owner = null, acc = 0;
      for (const l of langs) { acc += l.percent; if (pct <= acc) { owner = l; break; } }
      const g = Math.min(waves - 1, Math.floor(((c * 10 + r) / 100) * waves));
      const fill = owner ? colorFor(owner.name) : t.grid;
      const opacity = owner ? 1 : 0.35;
      body += rect(gx + c * (cell + gap), gy + r * (cell + gap), cell, cell, fill, `class="wave wave${g}" opacity="${opacity}"`);
    }
  }

  const lx = 34, ly = gy + 10 * (cell + gap) + 30;
  langs.forEach((l, i) => {
    const c = i % 2, r = Math.floor(i / 2);
    const x = lx + c * 290, y = ly + r * 26;
    body += rect(x, y - 11, 11, 11, colorFor(l.name));
    body += txt(x + 20, y - 1, l.name, { size: 13, fill: t.text });
    body += txt(x + 270, y - 1, `${Math.round(l.percent)}%`, { size: 13, fill: t.muted, anchor: 'end' });
  });
  body += sampleLabel(t, w - 28, h - 14);
  return { w, h, period, waves, title: 'Languages', body, chars: langs.map((l) => `${l.name}${Math.round(l.percent)}`).join('') };
}

/* ------------------------------------------------------------------ */
/* Card: streak                                                        */
/* ------------------------------------------------------------------ */

function streakCard(theme) {
  const t = THEMES[theme];
  const w = 1280, h = 380, period = 14, waves = 14;
  let body = '';
  body += rect(34, 28, 10, 10, t.accent);
  body += txt(54, 38, 'streak', { size: 20, fill: t.text });
  body += txt(120, 38, 'git log --since="1 year ago"', { size: 16, fill: t.muted });

  const days = data.calendar.days;
  const cell = 10, gap = 3, gx = 40, gy = 78;
  const longestSet = new Set();
  if (data.calendar.longestStart && data.calendar.longestEnd) {
    for (const d of days) if (d.date >= data.calendar.longestStart && d.date <= data.calendar.longestEnd && d.count > 0) longestSet.add(d.date);
  }
  const shadeFor = (count) => count === 0 ? 0 : Math.min(6, 1 + Math.floor(Math.log2(count + 1)));
  days.forEach((d, i) => {
    const wk = Math.floor(i / 7), dw = i % 7;
    const x = gx + wk * (cell + gap), y = gy + dw * (cell + gap);
    const isLongest = longestSet.has(d.date);
    const shade = isLongest ? 5 + (i % 2) : shadeFor(d.count);
    const g = Math.min(waves - 1, Math.floor((i / days.length) * waves));
    body += rect(x, y, cell, cell, t.shades[shade], isLongest ? `class="wave wave${g}"` : 'opacity="0.5"');
  });

  const sx = 830;
  const items = [
    ['total contributions', data.calendar.total],
    ['current streak', `${data.calendar.currentStreak} ${data.calendar.currentStreak === 1 ? 'day' : 'days'}`],
    ['longest streak', `${data.calendar.longestStreak} ${data.calendar.longestStreak === 1 ? 'day' : 'days'}`],
  ];
  items.forEach(([label, value], i) => {
    const y = 100 + i * 88;
    body += rect(sx, y - 4, 9, 9, t.accent);
    body += txt(sx + 20, y + 4, label, { size: 15, fill: t.muted });
    body += txt(sx + 4, y + 48, String(value), { size: 30, fill: t.text });
  });
  if (data.calendar.longestStart) {
    body += txt(sx + 4, 372, `${data.calendar.longestStart} → ${data.calendar.longestEnd}`, { size: 12, fill: t.muted });
  }
  body += sampleLabel(t, w - 34, h - 16);
  return { w, h, period, waves, title: 'Streak', body, chars: items.map((i) => `${i[0]}${i[1]}`).join('') + String(data.calendar.total) };
}

/* ------------------------------------------------------------------ */
/* Card: projects heading + project cards + links + footer             */
/* ------------------------------------------------------------------ */

function headingCard(theme, title, command) {
  const t = THEMES[theme];
  const w = 1280, h = 80, period = 10, waves = 6;
  let body = rect(34, 32, 10, 10, t.accent);
  body += txt(54, 42, title, { size: 20, fill: t.text });
  body += txt(130, 42, command, { size: 16, fill: t.muted });
  return { w, h, period, waves, title, body, chars: `${title}${command}` };
}

function projectCard(theme, project, index) {
  const t = THEMES[theme];
  const w = 630, h = 220, period = 11 + (index % 3), waves = 10;
  let body = '';
  body += `<rect x="0" y="0" width="${w}" height="${h}" rx="14" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>`;
  body += rect(30, 28, 9, 9, t.accent);
  body += txt(49, 38, project.name, { size: 22, fill: t.text, cls: 'fade' });
  body += txt(30, 82, fit(project.description, 15, w - 60), { size: 15, fill: t.muted, cls: 'fade' });
  const lc = ICON_MAP[String(project.language).toLowerCase()];
  const li = lc ? icons[lc] : null;
  const color = li ? `#${li.hex}` : t.accent;
  body += `<circle cx="36" cy="126" r="6" fill="${color}"/>`;
  body += txt(50, 132, project.language, { size: 14, fill: t.text });
  let tx = 30;
  project.tags.forEach((tag) => {
    const width = Math.max(60, tag.length * 9 + 24);
    body += `<rect x="${tx}" y="160" width="${width}" height="34" rx="6" fill="${t.grid}" stroke="${t.border}"/>`;
    body += txt(tx + width / 2, 182, tag, { size: 13, fill: t.text, anchor: 'middle' });
    tx += width + 10;
  });
  body += sampleLabel(t, w - 30, h - 18);
  return { w, h, period, waves, title: project.name, body, chars: `${project.name}${project.description}${project.language}${project.tags.join('')}` };
}

function linkCard(theme, link, index) {
  const t = THEMES[theme];
  const w = 300, h = 88, period = 10 + index, waves = 6;
  let body = '';
  body += `<rect x="0" y="0" width="${w}" height="${h}" rx="12" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>`;
  body += iconSvg(link.icon, 26, 32, 24, t.text);
  body += txt(66, 54, link.label, { size: 18, fill: t.text, cls: 'fade' });
  return { w, h, period, waves, title: link.label, body, chars: link.label };
}

function footerCard(theme) {
  const t = THEMES[theme];
  const w = 1280, h = 140, period = 12, waves = 20;
  let body = '';
  body += rect(34, 30, 10, 10, t.accent);
  body += txt(54, 40, 'git push origin main', { size: 20, fill: t.text });
  const bx = 34, by = 72, n = 44, sq = 22, gap = 4;
  for (let i = 0; i < n; i += 1) {
    const g = Math.min(waves - 1, Math.floor((i / n) * waves));
    body += rect(bx + i * (sq + gap), by, sq, sq, t.shades[4], `class="wave wave${g}"`);
  }
  body += txt(w - 34, 122, 'Everything up-to-date', { size: 16, fill: t.muted, anchor: 'end', cls: 'fade' });
  body += sampleLabel(t, 34, 122);
  return { w, h, period, waves, title: 'Footer', body, chars: 'git push origin mainEverything up-to-date' };
}

/* ------------------------------------------------------------------ */
/* Mobile cards — compact variants for narrow windows / phones          */
/* ------------------------------------------------------------------ */

function wrapLines(str, font, maxWidth) {
  const per = Math.max(8, Math.floor(maxWidth / (font * 0.62)));
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > per && line) { lines.push(line); line = word; }
    else line = (line ? `${line} ${word}` : word);
  }
  if (line) lines.push(line);
  return lines;
}

async function mHeader(theme) {
  const t = THEMES[theme];
  const w = 360, h = 460, period = 13, waves = 12;
  const grid = await getAvatarGrid();
  let body = '';
  const sq = 7, gap = 1, ax = (w - 40 * (sq + gap)) / 2 + gap, ay = 16;
  for (let y = 0; y < 40; y += 1) {
    for (let x = 0; x < 40; x += 1) {
      const g = waveIndex(ax + x * (sq + gap), ay, waves, period);
      body += rect(ax + x * (sq + gap), ay + y * (sq + gap), sq, sq, t.shades[grid[y][x]], `class="wave wave${g}"`);
    }
  }
  const glyphs = pixels(config.name);
  const cell = 8, cg = 1, cols = glyphs[0].length;
  const gx = (w - cols * (cell + cg)) / 2, gy = 350;
  glyphs.forEach((rowVals, r) => rowVals.forEach((on, c) => {
    if (!on) return;
    const g = Math.min(waves - 1, Math.floor((c / cols) * waves));
    body += rect(gx + c * (cell + cg), gy + r * (cell + cg), cell, cell, t.shades[6], `class="wave wave${g}"`);
  }));
  const lines = wrapLines(config.role, 12, w - 40).slice(0, 2);
  lines.forEach((ln, i) => { body += txt(w / 2, 436 + i * 16, ln, { size: 12, fill: t.text, anchor: 'middle' }); });
  return { w, h, period, waves, body, chars: `${config.name}${config.role}`, title: `${config.name} header mobile` };
}

function mAbout(theme, about) {
  const t = THEMES[theme];
  const w = 360, h = 300, period = 12, waves = 8;
  let body = rect(20, 22, 8, 8, t.accent);
  body += txt(36, 30, 'about', { size: 16, fill: t.text });
  body += txt(96, 30, 'git log', { size: 12, fill: t.muted });
  const lx = 30;
  body += `<line x1="${lx}" y1="56" x2="${lx}" y2="${56 + (about.length - 1) * 40}" stroke="${t.accent}" stroke-width="2" class="draw"/>`;
  about.forEach((item, i) => {
    const y = 56 + i * 40;
    const g = Math.min(waves - 1, i);
    body += `<circle cx="${lx}" cy="${y}" r="4" fill="${t.card}" stroke="${t.accent}" stroke-width="2" class="wave wave${g}"/>`;
    body += txt(lx + 14, y + 4, shortHash(item.message), { size: 11, fill: t.muted, cls: `wave wave${g}` });
    const head = i === 0 ? 'HEAD ' : '';
    body += txt(lx + 76, y + 4, fit(head + item.message, 11, 250), { size: 11, fill: t.text, cls: `wave wave${g}` });
  });
  body += sampleLabel(t, w - 16, h - 12);
  return { w, h, period, waves, body, chars: about.map((a) => `${shortHash(a.message)}${a.message}`).join(''), title: 'About mobile' };
}

function mStack(theme) {
  const t = THEMES[theme];
  const w = 360, h = 305, period = 12, waves = 12;
  let body = rect(20, 22, 8, 8, t.accent);
  body += txt(36, 30, 'stack', { size: 16, fill: t.text });
  body += txt(96, 30, `wc -l ${config.stack.length}`, { size: 11, fill: t.muted });
  const cols = 4, tw = 78, th = 66, gx = 20, gy = 48, gap = 6;
  config.stack.slice(0, 12).forEach((name, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const x = gx + c * (tw + gap), y = gy + r * (th + gap);
    body += `<g class="flip flip${i}">`;
    body += `<rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="6" fill="${t.card}" stroke="${t.border}"/>`;
    body += iconSvg(name, x + tw / 2 - 12, y + 8, 24, t.text);
    body += txt(x + tw / 2, y + th - 8, fit(name, 9, tw - 8), { size: 9, fill: t.text, anchor: 'middle' });
    body += `</g>`;
  });
  body += sampleLabel(t, w - 16, h - 10);
  return { w, h, period, waves, kind: 'flip', body, chars: config.stack.join(''), title: 'Stack mobile' };
}

function mStats(theme) {
  const t = THEMES[theme];
  const w = 175, h = 280, period = 12, waves = 8;
  const stats = [
    ['commits', data.stats.commits], ['PRs', data.stats.prs], ['issues', data.stats.issues],
    ['stars', data.stats.stars], ['repos', data.stats.repos],
  ];
  let body = rect(14, 20, 7, 7, t.accent);
  body += txt(27, 27, 'stats', { size: 13, fill: t.text });
  const max = Math.max(...stats.map((s) => s[1]), 1);
  stats.forEach(([label, value], i) => {
    const y = 56 + i * 42;
    const g = Math.min(waves - 1, i);
    body += txt(14, y, label, { size: 10, fill: t.muted, cls: `wave wave${g}` });
    body += txt(w - 14, y, String(value), { size: 14, fill: t.text, anchor: 'end', cls: `wave wave${g}` });
    const bar = Math.max(4, Math.round((Math.log10(value + 1) / Math.log10(max + 1)) * (w - 28)));
    body += rect(14, y + 6, bar, 6, t.shades[4], `class="wave wave${g}"`);
  });
  body += sampleLabel(t, w - 12, h - 10);
  return { w, h, period, waves, body, chars: stats.map((s) => `${s[0]}${s[1]}`).join(''), title: 'Stats mobile' };
}

function mLanguages(theme) {
  const t = THEMES[theme];
  const w = 175, h = 280, period = 12, waves = 10;
  let body = rect(14, 20, 7, 7, t.accent);
  body += txt(27, 27, 'langs', { size: 13, fill: t.text });
  const cell = 11, gap = 1, gx = (w - 120) / 2, gy = 44;
  const langs = data.languages.slice(0, 7);
  const colorFor = (name) => {
    const key = ICON_MAP[String(name).toLowerCase()];
    const icon = key ? icons[key] : null;
    return icon ? `#${icon.hex}` : t.accent;
  };
  let idx = 0;
  for (let c = 0; c < 10; c += 1) {
    for (let r = 0; r < 10; r += 1) {
      const pct = r * 10 + c + 1;
      let owner = null, acc = 0;
      for (const l of langs) { acc += l.percent; if (pct <= acc) { owner = l; break; } }
      const g = Math.min(waves - 1, Math.floor((idx / 100) * waves));
      body += rect(gx + c * (cell + gap), gy + r * (cell + gap), cell, cell, owner ? colorFor(owner.name) : t.grid, `class="wave wave${g}" opacity="${owner ? 1 : 0.4}"`);
      idx += 1;
    }
  }
  langs.slice(0, 4).forEach((l, i) => {
    const y = 180 + i * 20;
    body += rect(14, y - 8, 8, 8, colorFor(l.name));
    body += txt(28, y, l.name, { size: 10, fill: t.text });
    body += txt(w - 14, y, `${Math.round(l.percent)}%`, { size: 10, fill: t.muted, anchor: 'end' });
  });
  body += sampleLabel(t, w - 12, h - 10);
  return { w, h, period, waves, body, chars: langs.map((l) => `${l.name}${Math.round(l.percent)}`).join(''), title: 'Languages mobile' };
}

function mStreak(theme) {
  const t = THEMES[theme];
  const w = 360, h = 280, period = 14, waves = 10;
  let body = rect(20, 22, 8, 8, t.accent);
  body += txt(36, 30, 'streak', { size: 16, fill: t.text });
  body += txt(104, 30, '1 year', { size: 12, fill: t.muted });
  const days = data.calendar.days;
  const cell = 4, gap = 1, gx = 20, gy = 48;
  const longestSet = new Set();
  if (data.calendar.longestStart && data.calendar.longestEnd) {
    for (const d of days) if (d.date >= data.calendar.longestStart && d.date <= data.calendar.longestEnd && d.count > 0) longestSet.add(d.date);
  }
  days.forEach((d, i) => {
    const wk = Math.floor(i / 7), dw = i % 7;
    const shade = longestSet.has(d.date) ? 5 : (d.count === 0 ? 0 : Math.min(5, 1 + Math.floor(Math.log2(d.count + 1))));
    const g = Math.min(waves - 1, Math.floor((i / days.length) * waves));
    body += rect(gx + wk * (cell + gap), gy + dw * (cell + gap), cell, cell, t.shades[shade], longestSet.has(d.date) ? `class="wave wave${g}"` : 'opacity="0.5"');
  });
  const items = [
    ['total', data.calendar.total],
    ['current', `${data.calendar.currentStreak}d`],
    ['longest', `${data.calendar.longestStreak}d`],
  ];
  items.forEach(([label, value], i) => {
    const y = 110 + i * 46;
    body += rect(20, y - 4, 7, 7, t.accent);
    body += txt(34, y + 4, label, { size: 11, fill: t.muted });
    body += txt(34, y + 28, String(value), { size: 18, fill: t.text });
  });
  body += sampleLabel(t, w - 16, h - 10);
  return { w, h, period, waves, body, chars: items.map((i) => `${i[0]}${i[1]}`).join(''), title: 'Streak mobile' };
}

function mHeading(theme, title, command) {
  const t = THEMES[theme];
  const w = 360, h = 56, period = 10, waves = 6;
  let body = rect(20, 22, 8, 8, t.accent);
  body += txt(36, 30, title, { size: 16, fill: t.text });
  body += txt(110, 30, command, { size: 11, fill: t.muted });
  return { w, h, period, waves, body, chars: `${title}${command}`, title: `${title} mobile` };
}

function mProject(theme, project) {
  const t = THEMES[theme];
  const w = 175, h = 190, period = 11, waves = 6;
  let body = `<rect x="0" y="0" width="${w}" height="${h}" rx="8" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>`;
  body += rect(12, 16, 7, 7, t.accent);
  body += txt(25, 23, fit(project.name, 12, 138), { size: 12, fill: t.text });
  wrapLines(project.description, 9, w - 24).slice(0, 2).forEach((ln, i) => {
    body += txt(12, 48 + i * 13, ln, { size: 9, fill: t.muted });
  });
  const lc = ICON_MAP[String(project.language).toLowerCase()];
  const li = lc ? icons[lc] : null;
  body += `<circle cx="16" cy="90" r="4" fill="${li ? `#${li.hex}` : t.accent}"/>`;
  body += txt(26, 94, project.language, { size: 10, fill: t.text });
  project.tags.slice(0, 2).forEach((tag, i) => {
    const tw = Math.max(42, tag.length * 6 + 12);
    const x = 12 + i * (tw + 6);
    body += `<rect x="${x}" y="116" width="${tw}" height="22" rx="4" fill="${t.grid}"/>`;
    body += txt(x + tw / 2, 131, fit(tag, 8, tw - 6), { size: 8, fill: t.text, anchor: 'middle' });
  });
  body += sampleLabel(t, w - 10, h - 8);
  return { w, h, period, waves, body, chars: `${project.name}${project.description}${project.language}${project.tags.join('')}`, title: `${project.name} mobile` };
}

function mLink(theme, link) {
  const t = THEMES[theme];
  const w = 175, h = 70, period = 10, waves = 4;
  let body = `<rect x="0" y="0" width="${w}" height="${h}" rx="8" fill="${t.card}" stroke="${t.border}" stroke-width="1.5"/>`;
  body += iconSvg(link.icon, 12, 23, 24, t.text);
  body += txt(46, 43, fit(link.label, 14, 118), { size: 14, fill: t.text });
  return { w, h, period, waves, body, chars: link.label, title: `${link.label} mobile` };
}

function mFooter(theme) {
  const t = THEMES[theme];
  const w = 360, h = 110, period = 12, waves = 16;
  let body = rect(20, 22, 8, 8, t.accent);
  body += txt(36, 30, 'git push origin main', { size: 14, fill: t.text });
  const n = 30, sq = 8, gap = 2;
  for (let i = 0; i < n; i += 1) {
    const g = Math.min(waves - 1, Math.floor((i / n) * waves));
    body += rect(20 + i * (sq + gap), 48, sq, sq, t.shades[4], `class="wave wave${g}"`);
  }
  body += txt(w - 20, 96, 'Everything up-to-date', { size: 10, fill: t.muted, anchor: 'end' });
  body += sampleLabel(t, 20, 96);
  return { w, h, period, waves, body, chars: 'git push origin mainEverything up-to-date', title: 'Footer mobile' };
}

/* ------------------------------------------------------------------ */
/* Render all                                                          */
/* ------------------------------------------------------------------ */

const cardsDir = path.join(here, 'cards');
await fs.mkdir(cardsDir, { recursive: true });

const registry = {
  header: () => headerCard,
};

const generatedAbout = aboutItems(data, config);

for (const theme of ['light', 'dark']) {
  const built = [
    ['header', await headerCard(theme)],
    ['about', aboutCard(theme, generatedAbout)],
    ['stack', stackCard(theme)],
    ['stats', statsCard(theme)],
    ['languages', languagesCard(theme)],
    ['streak', streakCard(theme)],
    ['projects-heading', headingCard(theme, 'projects', 'ls ~/projects')],
    ...config.projects.slice(0, 4).map((p, i) => [`project-${i + 1}`, projectCard(theme, p, i)]),
    ...config.links.map((l, i) => [`link-${i + 1}`, linkCard(theme, l, i)]),
    ['footer', footerCard(theme)],
  ];
  for (const [name, card] of built) {
    const svg = await wrap(card, theme);
    await fs.writeFile(path.join(cardsDir, `${name}-${theme}.svg`), svg);
  }

  const mobile = [
    ['header', await mHeader(theme)],
    ['about', mAbout(theme, generatedAbout)],
    ['stack', mStack(theme)],
    ['stats', mStats(theme)],
    ['languages', mLanguages(theme)],
    ['streak', mStreak(theme)],
    ['projects-heading', mHeading(theme, 'projects', 'ls ~/projects')],
    ...config.projects.slice(0, 4).map((p, i) => [`project-${i + 1}`, mProject(theme, p, i)]),
    ...config.links.map((l, i) => [`link-${i + 1}`, mLink(theme, l, i)]),
    ['footer', mFooter(theme)],
  ];
  for (const [name, card] of mobile) {
    const svg = await wrap(card, theme);
    const file = name === 'header' ? `header-mobile-v2-${theme}.svg` : `${name}-mobile-${theme}.svg`;
    await fs.writeFile(path.join(cardsDir, file), svg);
  }
}

/* ------------------------------------------------------------------ */
/* README                                                              */
/* ------------------------------------------------------------------ */

function picture(name, alt, width) {
  const w = typeof width === 'number' ? `${width}` : width;
  const mobileName = name === 'header' ? 'header-mobile-v2' : `${name}-mobile`;
  return `<picture>
  <source media="(max-width: 700px) and (prefers-color-scheme: dark)" srcset="profile/cards/${mobileName}-dark.svg">
  <source media="(max-width: 700px)" srcset="profile/cards/${mobileName}-light.svg">
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg">
  <img src="profile/cards/${name}-light.svg" alt="${alt}" width="${w}">
</picture>`;
}

// GitHub strips inline style attributes, so layout uses HTML tables with
// width attributes instead of flexbox.
function row(items) {
  return `<table width="100%"><tr>${items.map((it, i) => `${i ? '<td width="2%"></td>' : ''}<td width="${it.width}">${it.html}</td>`).join('')}</tr></table>`;
}

function pair(names, alts) {
  return row([
    { html: picture(names[0], alts[0], '100%'), width: '49%' },
    { html: picture(names[1], alts[1], '100%'), width: '49%' },
  ]);
}

function link(name, url, alt) {
  return `<a href="${url}" target="_blank" rel="noopener noreferrer">${picture(name, alt, '100%')}</a>`;
}

const linkRows = [];
for (let i = 0; i < config.links.length; i += 2) {
  linkRows.push(row(config.links.slice(i, i + 2).map((l, j) => ({
    html: link(`link-${i + j + 1}`, l.url, `${l.label} link`),
    width: '49%',
  }))));
}

const readme = `<!-- This README is generated by profile/render.mjs. Edit profile/config.json instead. -->

${picture('header', `${config.name} — an animated portrait built from contribution squares next to a pixel name`, '100%')}

${picture('about', 'About section styled as an animated git log graph', '100%')}

${picture('stack', 'Technology stack shown as flipping square tiles', '100%')}

${pair(['stats', 'languages'], ['GitHub statistics as towers of blocks', 'Language breakdown as a 10 by 10 square grid'])}

${picture('streak', 'A year of contributions with the longest streak lighting up', '100%')}

${picture('projects-heading', 'Projects heading', '100%')}

${pair(['project-1', 'project-2'], [config.projects[0]?.name || 'Project one', config.projects[1]?.name || 'Project two'])}

${pair(['project-3', 'project-4'], [config.projects[2]?.name || 'Project three', config.projects[3]?.name || 'Project four'])}

${linkRows.join('\n\n')}

${picture('footer', 'A git push progress bar ending with Everything up-to-date', '100%')}
`;

await fs.writeFile(path.join(root, 'README.md'), readme);
console.log(`Rendered ${11 + config.projects.length + config.links.length} cards x 2 themes and wrote README.md.`);
if (data.sample) console.log('Using sample data — add GITHUB_TOKEN to fetch real numbers.');
