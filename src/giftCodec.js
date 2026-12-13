/**
 * Zero-Backend Gift Box URL Codec + Apple Music Public Search API
 * Encodes 1–12 custom CDs (covers, 30s previews, secret notes, blind-box seals,
 * Advent time-locks, and handwritten marker strokes) directly into `#gift=...`.
 */

import { normalizeCoverFrame } from './coverCrop.js';

// The outer address tag is distinct from a private per-disc blind seal.
export function sealInscription(text, lock, to) {
  const name = to?.trim();
  if (text?.trim()) return text.trim();
  if (lock.locked) return '到期亲启';
  return name && name !== '你' ? name + ' 亲启' : '亲启';
}

function toBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressString(str) {
  const raw = new TextEncoder().encode(str);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      writer.write(raw);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return 'z.' + toBase64Url(new Uint8Array(buf));
    } catch {
      // fallback below
    }
  }
  return 'u.' + toBase64Url(raw);
}

async function decompressString(token) {
  if (!token || typeof token !== 'string') return null;
  const mode = token.slice(0, 2);
  const body = mode === 'z.' || mode === 'u.' ? token.slice(2) : token;
  const bytes = fromBase64Url(body);
  if (mode === 'z.' && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new TextDecoder().decode(buf);
  }
  return new TextDecoder().decode(bytes);
}

// Compact harmonic chord presets for gift CDs without an external audio URL
const FALLBACK_SYNTHS = [
  {
    bpm: 78,
    chords: [
      [196.0, 246.94, 293.66, 369.99],
      [164.81, 246.94, 293.66, 329.63],
      [174.61, 220.0, 261.63, 329.63],
      [146.83, 220.0, 261.63, 329.63],
    ],
    arpNotes: [493.88, 587.33, 659.25, 739.99, 659.25, 587.33],
    waveform: 'sine',
    padTone: 560,
  },
  {
    bpm: 84,
    chords: [
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
      [164.81, 196.0, 246.94, 329.63],
    ],
    arpNotes: [523.25, 659.25, 783.99, 880.0, 783.99, 659.25],
    waveform: 'triangle',
    padTone: 620,
  },
];

const GIFT_PALETTES = [
  { spineBg: '#23201d', spineFg: '#f4eee4', accent: '#c95d3d' },
  { spineBg: '#1e2835', spineFg: '#eef4fa', accent: '#6298c8' },
  { spineBg: '#e7dfd3', spineFg: '#24201c', accent: '#a86544' },
  { spineBg: '#25312a', spineFg: '#edf3ee', accent: '#79a888' },
  { spineBg: '#2b2029', spineFg: '#f5ecf2', accent: '#d27c98' },
  { spineBg: '#ede6d9', spineFg: '#221e1a', accent: '#d49a42' },
];

export const TEXT_COVER_STYLES = [
  { id: 'cotton', label: '棉纸情书', bg: '#f6f0e4', fg: '#1f1b18', accent: '#c95d3d' },
  { id: 'vinyl', label: '深夜黑金', bg: '#151418', fg: '#f4ead8', accent: '#d9a45b' },
  { id: 'cinema', label: '钴蓝胶片', bg: '#162d47', fg: '#f2f7fc', accent: '#7ec4e8' },
  { id: 'blush', label: '晚樱粉调', bg: '#f3dfe3', fg: '#3b2027', accent: '#d66882' },
];

/**
 * Encodes a gift payload into a full shareable URL hash (`#gift=...`)
 */
export async function encodeGiftToUrl(gift) {
  const compact = {
    v: 1,
    to: (gift.to || '').trim().slice(0, 28),
    fr: (gift.from || '').trim().slice(0, 28),
    g: (gift.greeting || '').trim().slice(0, 120),
    st: gift.studio || 'warm-oak',
    id: gift.id || Math.random().toString(36).slice(2, 8),
    ds: (gift.items || []).slice(0, gift.items?.[12]?.isReply ? 13 : 12).map((it) => {
      const o = {
        t: (it.title || 'Untitled').trim().slice(0, 48),
        a: (it.artist || '').trim().slice(0, 36),
        q: (it.memoryQuote || '').trim().slice(0, 140),
      };
      if (it.coverUrl) o.c = it.coverUrl;
      if (it.coverUrl && it.coverFrame) o.cf = it.coverFrame;
      if (it.audioUrl) o.u = it.audioUrl;
      if (it.coverStyle) o.cs = it.coverStyle;
      if (it.sealText) o.s = it.sealText.trim().slice(0, 32);
      if (it.unlockDate) o.d = it.unlockDate;
      if (it.handwriting && it.handwriting.strokes && it.handwriting.strokes.length > 0) {
        o.hw = {
          c: it.handwriting.color || '#1a1816',
          s: it.handwriting.strokes,
        };
      }
      if (it.isReply) o.rp = 1;
      return o;
    }),
  };

  const token = await compressString(JSON.stringify(compact));
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#gift=${token}`;
}

/**
 * Parses `#gift=...` from current URL hash, returning normalized gift object or null
 */
export async function parseGiftFromHash(hashStr = window.location.hash) {
  if (!hashStr || !hashStr.includes('gift=')) return null;
  const match = hashStr.match(/gift=([^&]+)/);
  if (!match) return null;

  try {
    const json = await decompressString(decodeURIComponent(match[1]));
    if (!json) return null;
    const raw = JSON.parse(json);
    if (!raw || !Array.isArray(raw.ds) || raw.ds.length === 0) return null;

    const monthsShort = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const monthsZh = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
    const count = Math.min(raw.ds.length, 12);

    const items = raw.ds.slice(0, raw.ds[12]?.rp ? 13 : 12).map((d, idx) => {
      const num = idx + 1 < 10 ? `0${idx + 1}` : `${idx + 1}`;
      const pal = GIFT_PALETTES[idx % GIFT_PALETTES.length];
      const coverStyleObj = TEXT_COVER_STYLES.find((s) => s.id === d.cs);

      return {
        id: `gift-${raw.id || 'box'}-${num}`,
        monthNum: num,
        monthShort: d.rp ? 'REPLY' : count === 12 ? monthsShort[idx] : `NO.${num}`,
        monthZh: d.rp ? '回赠' : count === 12 ? `${monthsZh[idx]}月` : `第 ${idx + 1} 盒`,
        season: '礼',
        catalog: count === 1 ? 'SINGLE · 01' : `DISC ${num}`,
        title: d.t || `Track ${num}`,
        trackTitle: d.t || `Track ${num}`,
        artist: d.a || '纯音乐',
        year: String(new Date().getFullYear()),
        moodTag: d.rp ? '回赠唱片' : d.s ? d.s : count === 1 ? '单曲情书' : '声音盲盒',
        playCount: 1,
        peakHour: d.d ? `${d.d} 解锁` : raw.to ? `给${raw.to}` : '',
        memoryQuote: d.q || raw.g || d.t || '给你的一首歌',
        chorusStartSec: 0,
        style: `gift-${d.cs || 'cotton'}`,
        coverStyle: d.cs || 'cotton',
        coverUrl: d.c || '',
        coverFrame: normalizeCoverFrame(d.cf),
        audioUrl: d.u || '',
        sealText: d.s || '',
        unlockDate: d.d || '',
        handwriting: d.hw ? { color: d.hw.c || '#1a1816', strokes: d.hw.s || [] } : null,
        isReply: !!d.rp,
        spineBg: coverStyleObj ? coverStyleObj.bg : pal.spineBg,
        spineFg: coverStyleObj ? coverStyleObj.fg : pal.spineFg,
        accent: coverStyleObj ? coverStyleObj.accent : pal.accent,
        music: FALLBACK_SYNTHS[idx % FALLBACK_SYNTHS.length],
      };
    });

    return {
      id: raw.id || 'gift',
      to: raw.to || '你',
      from: raw.fr || '',
      greeting: raw.g || '',
      studio: raw.st || 'warm-oak',
      items,
    };
  } catch (err) {
    console.warn('Failed to parse gift URL:', err);
    return null;
  }
}

/**
 * Checks whether an ISO YYYY-MM-DD unlock date is still in the future (local calendar date)
 */
export function getUnlockCountdown(unlockDateStr) {
  if (!unlockDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(unlockDateStr)) {
    return { locked: false, label: '' };
  }
  const [y, m, d] = unlockDateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d, 0, 0, 0, 0);
  const now = new Date();
  if (now >= target) {
    return { locked: false, label: '' };
  }
  const diffMs = target.getTime() - now.getTime();
  const days = Math.floor(diffMs / 86400000);
  const hours = Math.ceil((diffMs % 86400000) / 3600000);
  const dateLabel = `${m}月${d}日`;
  const countdown = days > 0 ? `还有 ${days} 天 ${hours} 小时` : `还有 ${Math.max(1, hours)} 小时`;
  return {
    locked: true,
    dateLabel,
    label: `将于 ${dateLabel} 解锁 · ${countdown}`,
  };
}

/**
 * Live Apple Music / iTunes Public Search API (CORS-friendly, zero backend, 30s official previews)
 */
export async function searchAppleMusicSongs(query, limit = 6) {
  const q = (query || '').trim();
  if (!q) return [];

  const endpoints = [
    `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=${limit}&country=tw`,
    `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=${limit}&country=us`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const results = (data.results || [])
        .filter((r) => r.previewUrl && r.trackName)
        .map((r) => ({
          trackId: r.trackId,
          title: r.trackName,
          artist: r.artistName || '',
          album: r.collectionName || '',
          coverUrl: (r.artworkUrl100 || '').replace(/100x100bb/i, '600x600bb'),
          thumbUrl: r.artworkUrl100 || '',
          audioUrl: r.previewUrl,
        }));
      if (results.length > 0) return results;
    } catch {
      // try next storefront
    }
  }
  return [];
}
