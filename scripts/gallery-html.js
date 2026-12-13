import { readFileSync } from 'node:fs';
import { ALBUMS } from '../src/albums.js';

const home = 'https://2026-music-gallery.belaleeai.com/';
const title = '2026 年度唱片集｜3D 听歌与声音礼盒 · Bela Records';
const description = '李贝拉Bela 的 2026 年度歌单，每月一首，共 12 张 3D 唱片。打开唱片盒试听、跟着歌词回顾这一年，或在盘面签名，写一封信，把歌送给朋友。';
const preview = home + 'gallery.jpg';
const alt = 'Bela Records 的十二张透明 CD 盒斜排在暖光唱片桌上';
const escapeText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// The editor, the non-WebGL view and search engines all get the same public catalogue.
// Never include browser edits, gift fragments or signed preview URLs in metadata.
export function galleryHtml(html) {
  const { months } = JSON.parse(readFileSync('public/media.json', 'utf8'));
  const songs = ALBUMS.map(({ monthNum, trackTitle, artist }) => ({
    name: months[monthNum]?.trackTitle || trackTitle,
    artist: months[monthNum]?.artist || artist,
    artistType: months[monthNum]?.artistType || 'Person',
  }));
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title, description, url: home, image: preview, inLanguage: 'zh-CN',
    author: { '@type': 'Person', name: '李贝拉Bela', url: 'https://github.com/belalee-ai' },
    mainEntity: {
      '@type': 'MusicPlaylist', name: 'Bela Records · 2026 年度唱片集',
      numTracks: songs.length,
      track: songs.map(({ name, artist, artistType }) => ({
        '@type': 'MusicRecording', name, byArtist: { '@type': artistType, name: artist },
      })),
    },
  };
  const head = `
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${home}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:site_name" content="Bela Records" />
    <meta property="og:url" content="${home}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${preview}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1860" />
    <meta property="og:image:height" content="1144" />
    <meta property="og:image:alt" content="${alt}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${preview}" />
    <meta name="twitter:image:alt" content="${alt}" />
    <script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`;
  const rows = songs.map(({ name, artist }, idx) => `
    <button type="button" class="drawer-month-btn" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" disabled>
      <span class="catalog-number">${idx + 1}月</span>
      <span class="catalog-record">
        <img alt="" draggable="false"><span class="catalog-track"><strong>${escapeText(name)}</strong><small>${escapeText(artist)}</small></span>
        <span class="catalog-grip" aria-hidden="true" title="拖动排序"></span>
      </span>
    </button>`).join('');
  return html.replace('<!-- gallery-head -->', () => head)
    .replace('<!-- gallery-tracks -->', () => rows);
}
