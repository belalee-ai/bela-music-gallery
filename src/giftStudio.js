import {
  TEXT_COVER_STYLES,
  encodeGiftToUrl,
  searchAppleMusicSongs,
  getUnlockCountdown,
} from './giftCodec.js';

const SEAL_PRESETS = ['想我时拆开', '下雨天听', '失眠夜专用', '生日快乐'];

const INK_SWATCHES = [
  { color: '#1a1816', label: '墨黑' },
  { color: '#faf7f1', label: '暖白' },
  { color: '#c94a38', label: '朱红' },
];

const COUNT_PRESETS = [
  { count: 1, title: '1 张', sub: '单曲情书' },
  { count: 3, title: '3 张', sub: '心情盲盒' },
  { count: 7, title: '7 张', sub: '每日倒计时' },
  { count: 12, title: '12 张', sub: '年度典藏' },
];

function createDefaultDisc(idx, count) {
  const presets = [
    {
      title: '晴天',
      artist: '周杰伦',
      memoryQuote: '“听到前奏响起的那一秒，就想把这首歌装进透明唱片盒送给你。”',
      sealText: count > 1 ? '拆开第一份心意' : '送给你的一首歌',
      coverStyle: 'cotton',
    },
    {
      title: '慢慢喜欢你',
      artist: '莫文蔚',
      memoryQuote: '“下雨天或者一个人走路的时候，记得打开这一盒。”',
      sealText: '下雨天听',
      coverStyle: 'cinema',
    },
    {
      title: '晚风告白',
      artist: '星野',
      memoryQuote: '“如果今夜睡不着，就让这张唱片陪你转一会儿。”',
      sealText: '失眠夜专用',
      coverStyle: 'vinyl',
    },
  ];
  const base = presets[idx % presets.length];
  return {
    title: idx < presets.length ? base.title : `第 ${idx + 1} 首歌`,
    artist: idx < presets.length ? base.artist : '',
    memoryQuote: idx < presets.length ? base.memoryQuote : '“把这一刻的旋律留给你。”',
    coverUrl: '',
    audioUrl: '',
    coverStyle: TEXT_COVER_STYLES[idx % TEXT_COVER_STYLES.length].id,
    sealText: count === 1 ? '送给你的一首歌' : idx === 0 ? '拆开第一盒' : `第 ${idx + 1} 天盲盒`,
    unlockDate: '',
    handwriting: { color: '#1a1816', strokes: [] },
    isReply: false,
  };
}

function showToast(message) {
  const el = document.getElementById('app-toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.classList.add('hidden');
  }, 3000);
}

export function showAppToast(message) {
  showToast(message);
}

/**
 * Initializes the Gift Studio Modal (Create Gift Box + Bidirectional Reply Disc)
 */
export function initGiftStudio({ getCurrentStudio, getActiveGift, onPreviewGiftUrl }) {
  const backdrop = document.getElementById('gift-studio-backdrop');
  const modal = document.getElementById('gift-studio');
  if (!backdrop || !modal) return { openCreate: () => {}, openReply: () => {} };

  const headingEl = document.getElementById('gs-heading');
  const subEl = document.getElementById('gs-sub');
  const btnClose = document.getElementById('gs-close');
  const metaSection = document.getElementById('gs-meta-section');
  const countRow = document.getElementById('gs-count-row');
  const studioRow = document.getElementById('gs-studio-row');
  const inputTo = document.getElementById('gs-to');
  const inputFrom = document.getElementById('gs-from');
  const inputGreeting = document.getElementById('gs-greeting');
  const discTabs = document.getElementById('gs-disc-tabs');

  // Song search
  const searchInput = document.getElementById('gs-search-input');
  const searchBtn = document.getElementById('gs-search-btn');
  const searchResults = document.getElementById('gs-search-results');

  // Per-disc inputs
  const coverStatus = document.getElementById('gs-cover-status');
  const styleRow = document.getElementById('gs-style-row');
  const inputTitle = document.getElementById('gs-disc-title');
  const inputArtist = document.getElementById('gs-disc-artist');
  const inputQuote = document.getElementById('gs-disc-quote');
  const inputSeal = document.getElementById('gs-disc-seal');
  const sealChipsRow = document.getElementById('gs-seal-chips');
  const inputUnlockDate = document.getElementById('gs-disc-date');

  // Sharpie circular pad
  const padCanvas = document.getElementById('gs-sign-canvas');
  const padCtx = padCanvas ? padCanvas.getContext('2d') : null;
  const inkRow = document.getElementById('gs-ink-row');
  const btnSignUndo = document.getElementById('gs-sign-undo');
  const btnSignClear = document.getElementById('gs-sign-clear');

  // Output / Footer
  const shareBox = document.getElementById('gs-share-box');
  const shareUrlInput = document.getElementById('gs-share-url');
  const btnCopyAgain = document.getElementById('gs-copy-again');
  const btnGenerate = document.getElementById('gs-generate');
  const btnPreview = document.getElementById('gs-preview');

  let mode = 'create'; // 'create' | 'reply'
  let activeIndex = 0;
  let previewAudio = null;
  let previewTrackId = null;
  let lastGeneratedUrl = '';

  let draft = {
    to: '',
    from: '',
    greeting: '',
    studio: 'warm-oak',
    count: 1,
    items: [createDefaultDisc(0, 1)],
  };

  function stopPreviewAudio() {
    if (previewAudio) {
      previewAudio.pause();
      previewAudio = null;
      previewTrackId = null;
    }
  }

  function currentDisc() {
    return draft.items[activeIndex] || draft.items[0];
  }

  // ---- Render Count Presets ----
  function renderCountPresets() {
    countRow.innerHTML = '';
    COUNT_PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gs-chip-card${draft.count === p.count ? ' active' : ''}`;
      btn.innerHTML = `<strong>${p.title}</strong><span>${p.sub}</span>`;
      btn.addEventListener('click', () => {
        draft.count = p.count;
        while (draft.items.length < p.count) {
          draft.items.push(createDefaultDisc(draft.items.length, p.count));
        }
        draft.items = draft.items.slice(0, p.count);
        if (activeIndex >= draft.items.length) activeIndex = 0;
        renderCountPresets();
        renderDiscTabs();
        loadDiscIntoForm();
      });
      countRow.appendChild(btn);
    });
  }

  // ---- Render Studio Theme Swatches ----
  function renderStudioChoices() {
    const options = [
      { id: 'warm-oak', label: '暖光橡木' },
      { id: 'gallery-mist', label: '银灰展厅' },
      { id: 'midnight-bar', label: '深夜黑胶' },
    ];
    studioRow.innerHTML = '';
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gs-pill-opt${draft.studio === opt.id ? ' active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        draft.studio = opt.id;
        renderStudioChoices();
      });
      studioRow.appendChild(btn);
    });
  }

  // ---- Render Disc Tabs ----
  function renderDiscTabs() {
    if (draft.items.length <= 1 || mode === 'reply') {
      discTabs.classList.add('hidden');
      return;
    }
    discTabs.classList.remove('hidden');
    discTabs.innerHTML = '';
    draft.items.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const hasSong = !!item.audioUrl;
      const num = idx + 1 < 10 ? `0${idx + 1}` : `${idx + 1}`;
      btn.className = `gs-disc-tab${idx === activeIndex ? ' active' : ''}${hasSong ? ' has-song' : ''}`;
      btn.innerHTML = `<span>${num}</span>${hasSong ? '<i></i>' : ''}`;
      btn.title = item.title || `第 ${idx + 1} 张`;
      btn.addEventListener('click', () => {
        activeIndex = idx;
        renderDiscTabs();
        loadDiscIntoForm();
      });
      discTabs.appendChild(btn);
    });
  }

  // ---- Render Typographic Cover Style Chips ----
  function renderCoverStyles() {
    const disc = currentDisc();
    styleRow.innerHTML = '';
    TEXT_COVER_STYLES.forEach((st) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = !disc.coverUrl && disc.coverStyle === st.id;
      btn.className = `gs-style-chip${isSelected ? ' active' : ''}`;
      btn.innerHTML = `<span class="gs-style-dot" style="background:${st.bg};border-color:${st.accent}"></span>${st.label}`;
      btn.addEventListener('click', () => {
        disc.coverStyle = st.id;
        disc.coverUrl = '';
        renderCoverStatus();
        renderCoverStyles();
        redrawSignPad();
      });
      styleRow.appendChild(btn);
    });
  }

  function renderCoverStatus() {
    const disc = currentDisc();
    if (disc.coverUrl) {
      coverStatus.classList.remove('hidden');
      coverStatus.innerHTML = `
        <img src="${disc.coverUrl}" alt="" class="gs-cover-thumb" />
        <div class="gs-cover-meta">
          <strong>已匹配官方高清封面${disc.audioUrl ? ' + 30s 真实原曲' : ''}</strong>
          <span>点右侧模板可切回纯文字封面</span>
        </div>
        <button type="button" class="gs-cover-clear" title="切回文字封面">✕</button>
      `;
      coverStatus.querySelector('.gs-cover-clear')?.addEventListener('click', () => {
        disc.coverUrl = '';
        renderCoverStatus();
        renderCoverStyles();
        redrawSignPad();
      });
    } else {
      coverStatus.classList.add('hidden');
      coverStatus.innerHTML = '';
    }
  }

  // ---- Render Seal Inspiration Chips ----
  function renderSealChips() {
    sealChipsRow.innerHTML = '';
    SEAL_PRESETS.forEach((text) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gs-mini-chip';
      btn.textContent = text;
      btn.addEventListener('click', () => {
        currentDisc().sealText = text;
        inputSeal.value = text;
      });
      sealChipsRow.appendChild(btn);
    });
  }

  // ---- Sharpie Circular Signature Pad ----
  function renderInkSwatches() {
    const disc = currentDisc();
    if (!disc.handwriting) disc.handwriting = { color: '#1a1816', strokes: [] };
    inkRow.innerHTML = '';
    INK_SWATCHES.forEach((sw) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gs-ink-dot${disc.handwriting.color === sw.color ? ' active' : ''}`;
      btn.style.background = sw.color;
      btn.title = sw.label;
      btn.setAttribute('aria-label', sw.label);
      btn.addEventListener('click', () => {
        disc.handwriting.color = sw.color;
        renderInkSwatches();
        redrawSignPad();
      });
      inkRow.appendChild(btn);
    });
  }

  function redrawSignPad() {
    if (!padCtx || !padCanvas) return;
    const disc = currentDisc();
    const w = padCanvas.width;
    const h = padCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    padCtx.clearRect(0, 0, w, h);

    // Disc base color hint from chosen style
    const st = TEXT_COVER_STYLES.find((s) => s.id === disc.coverStyle) || TEXT_COVER_STYLES[0];
    padCtx.save();
    padCtx.beginPath();
    padCtx.arc(cx, cy, w * 0.47, 0, Math.PI * 2);
    padCtx.fillStyle = disc.coverUrl ? '#2c2927' : st.bg;
    padCtx.fill();
    padCtx.strokeStyle = 'rgba(128,128,128,0.32)';
    padCtx.lineWidth = 1.5;
    padCtx.stroke();

    // Subtle helper guide rings
    padCtx.strokeStyle = 'rgba(128,128,128,0.16)';
    padCtx.setLineDash([3, 4]);
    padCtx.beginPath();
    padCtx.arc(cx, cy, w * 0.34, 0, Math.PI * 2);
    padCtx.stroke();
    padCtx.setLineDash([]);

    // Draw existing strokes clipped to annular printable area
    const hw = disc.handwriting;
    if (hw && Array.isArray(hw.strokes) && hw.strokes.length > 0) {
      padCtx.save();
      padCtx.beginPath();
      padCtx.arc(cx, cy, w * 0.46, 0, Math.PI * 2);
      padCtx.arc(cx, cy, w * 0.16, 0, Math.PI * 2, true);
      padCtx.clip('evenodd');

      padCtx.strokeStyle = hw.color || '#1a1816';
      padCtx.fillStyle = hw.color || '#1a1816';
      padCtx.lineWidth = 3.2;
      padCtx.lineCap = 'round';
      padCtx.lineJoin = 'round';

      hw.strokes.forEach((stroke) => {
        if (!stroke || stroke.length === 0) return;
        if (stroke.length === 1) {
          padCtx.beginPath();
          padCtx.arc((stroke[0][0] / 100) * w, (stroke[0][1] / 100) * h, 1.8, 0, Math.PI * 2);
          padCtx.fill();
          return;
        }
        padCtx.beginPath();
        padCtx.moveTo((stroke[0][0] / 100) * w, (stroke[0][1] / 100) * h);
        for (let i = 1; i < stroke.length; i++) {
          padCtx.lineTo((stroke[i][0] / 100) * w, (stroke[i][1] / 100) * h);
        }
        padCtx.stroke();
      });
      padCtx.restore();
    }

    // Center CD clamping hole
    padCtx.beginPath();
    padCtx.arc(cx, cy, w * 0.15, 0, Math.PI * 2);
    padCtx.fillStyle = 'rgba(180,184,192,0.52)';
    padCtx.fill();
    padCtx.beginPath();
    padCtx.arc(cx, cy, w * 0.085, 0, Math.PI * 2);
    padCtx.fillStyle = 'rgba(128,128,128,0.22)';
    padCtx.fill();
    padCtx.strokeStyle = 'rgba(128,128,128,0.45)';
    padCtx.lineWidth = 1.2;
    padCtx.stroke();

    padCtx.restore();
  }

  let isDrawing = false;
  let activeStroke = null;

  function padPointFromEvent(e) {
    const rect = padCanvas.getBoundingClientRect();
    const nx = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const ny = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    return [Math.max(0, Math.min(100, nx)), Math.max(0, Math.min(100, ny))];
  }

  if (padCanvas) {
    padCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      padCanvas.setPointerCapture(e.pointerId);
      const disc = currentDisc();
      if (!disc.handwriting) disc.handwriting = { color: '#1a1816', strokes: [] };
      // Cap total strokes to keep URL super short & snappy
      if (disc.handwriting.strokes.length >= 16) {
        disc.handwriting.strokes.shift();
      }
      isDrawing = true;
      activeStroke = [padPointFromEvent(e)];
      disc.handwriting.strokes.push(activeStroke);
      redrawSignPad();
    });

    padCanvas.addEventListener('pointermove', (e) => {
      if (!isDrawing || !activeStroke) return;
      e.preventDefault();
      const pt = padPointFromEvent(e);
      const prev = activeStroke[activeStroke.length - 1];
      const dist = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
      if (dist >= 2.2 && activeStroke.length < 48) {
        activeStroke.push(pt);
        redrawSignPad();
      }
    });

    const endStroke = () => {
      isDrawing = false;
      activeStroke = null;
    };
    padCanvas.addEventListener('pointerup', endStroke);
    padCanvas.addEventListener('pointercancel', endStroke);
  }

  btnSignUndo?.addEventListener('click', () => {
    const disc = currentDisc();
    if (disc.handwriting && disc.handwriting.strokes.length > 0) {
      disc.handwriting.strokes.pop();
      redrawSignPad();
    }
  });

  btnSignClear?.addEventListener('click', () => {
    const disc = currentDisc();
    if (disc.handwriting) {
      disc.handwriting.strokes = [];
      redrawSignPad();
    }
  });

  // ---- Load Current Disc Into Form ----
  function loadDiscIntoForm() {
    const disc = currentDisc();
    inputTitle.value = disc.title || '';
    inputArtist.value = disc.artist || '';
    inputQuote.value = disc.memoryQuote || '';
    inputSeal.value = disc.sealText || '';
    inputUnlockDate.value = disc.unlockDate || '';
    searchResults.innerHTML = '';
    searchResults.classList.add('hidden');
    renderCoverStatus();
    renderCoverStyles();
    renderInkSwatches();
    redrawSignPad();
  }

  // ---- Live Form Field Sync ----
  inputTo.addEventListener('input', () => {
    draft.to = inputTo.value;
  });
  inputFrom.addEventListener('input', () => {
    draft.from = inputFrom.value;
  });
  inputGreeting.addEventListener('input', () => {
    draft.greeting = inputGreeting.value;
  });
  inputTitle.addEventListener('input', () => {
    currentDisc().title = inputTitle.value;
  });
  inputArtist.addEventListener('input', () => {
    currentDisc().artist = inputArtist.value;
  });
  inputQuote.addEventListener('input', () => {
    currentDisc().memoryQuote = inputQuote.value;
  });
  inputSeal.addEventListener('input', () => {
    currentDisc().sealText = inputSeal.value;
  });
  inputUnlockDate.addEventListener('change', () => {
    currentDisc().unlockDate = inputUnlockDate.value;
  });

  // ---- Live Apple Music Public Search ----
  async function runSongSearch() {
    const q = searchInput.value.trim();
    if (!q) return;
    stopPreviewAudio();
    searchBtn.disabled = true;
    searchBtn.textContent = '搜索中…';
    searchResults.classList.remove('hidden');
    searchResults.innerHTML = '<div class="gs-search-empty">正在检索 Apple Music 正版曲库…</div>';

    const songs = await searchAppleMusicSongs(q, 6);
    searchBtn.disabled = false;
    searchBtn.textContent = '搜歌';

    if (!songs.length) {
      searchResults.innerHTML =
        '<div class="gs-search-empty">暂未搜到匹配单曲，可以直接在下方手动填写歌名并用纯文字封面</div>';
      return;
    }

    searchResults.innerHTML = '';
    songs.forEach((song) => {
      const row = document.createElement('div');
      row.className = 'gs-song-row';
      row.innerHTML = `
        <img src="${song.thumbUrl}" alt="" class="gs-song-thumb" />
        <div class="gs-song-info">
          <div class="gs-song-name"></div>
          <div class="gs-song-artist"></div>
        </div>
        <button type="button" class="gs-song-play" title="试听 30 秒">▶</button>
        <button type="button" class="gs-song-pick">装入 CD</button>
      `;
      row.querySelector('.gs-song-name').textContent = song.title;
      row.querySelector('.gs-song-artist').textContent = song.artist;

      const playBtn = row.querySelector('.gs-song-play');
      playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (previewTrackId === song.trackId && previewAudio) {
          stopPreviewAudio();
          playBtn.textContent = '▶';
          return;
        }
        stopPreviewAudio();
        searchResults.querySelectorAll('.gs-song-play').forEach((b) => (b.textContent = '▶'));
        previewAudio = new Audio(song.audioUrl);
        previewTrackId = song.trackId;
        playBtn.textContent = '■';
        previewAudio.play().catch(() => {});
        previewAudio.onended = () => {
          playBtn.textContent = '▶';
          previewTrackId = null;
        };
      });

      row.querySelector('.gs-song-pick').addEventListener('click', () => {
        stopPreviewAudio();
        const disc = currentDisc();
        disc.title = song.title;
        disc.artist = song.artist;
        disc.coverUrl = song.coverUrl;
        disc.audioUrl = song.audioUrl;
        inputTitle.value = song.title;
        inputArtist.value = song.artist;
        searchResults.classList.add('hidden');
        renderCoverStatus();
        renderCoverStyles();
        renderDiscTabs();
        redrawSignPad();
        showToast(`已装入《${song.title}》`);
      });

      searchResults.appendChild(row);
    });
  }

  searchBtn.addEventListener('click', runSongSearch);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSongSearch();
    }
  });

  // ---- Build Final Payload & Share URL ----
  async function buildGiftUrl() {
    if (mode === 'reply') {
      const parentGift = getActiveGift();
      const replyItem = { ...draft.items[0], isReply: true };
      const mergedItems = (parentGift ? parentGift.items : []).map((it) => ({
        title: it.title,
        artist: it.artist,
        memoryQuote: it.memoryQuote,
        coverUrl: it.coverUrl || '',
        audioUrl: it.audioUrl || '',
        coverStyle: it.coverStyle || 'cotton',
        sealText: it.sealText || '',
        unlockDate: it.unlockDate || '',
        handwriting: it.handwriting || null,
        isReply: !!it.isReply,
      }));
      if (mergedItems.length >= 12) mergedItems.pop();
      mergedItems.push(replyItem);

      const senderName = (draft.from || (parentGift ? parentGift.to : '') || '我').trim();
      const recipientName = (parentGift ? parentGift.from : '你').trim();

      return encodeGiftToUrl({
        to: recipientName,
        from: senderName,
        greeting: `我也为你回刻了一张 CD，装进我们的双人唱片盒里。`,
        studio: parentGift?.studio || getCurrentStudio(),
        items: mergedItems,
      });
    }

    return encodeGiftToUrl({
      to: draft.to || '你',
      from: draft.from || 'Bela',
      greeting: draft.greeting || '亲手为你刻了一盒 3D 唱片，掀开盒盖听见我的心意。',
      studio: draft.studio || 'warm-oak',
      items: draft.items,
    });
  }

  async function copyText(str) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      try {
        shareUrlInput.select();
        document.execCommand('copy');
        return true;
      } catch {
        return false;
      }
    }
  }

  btnGenerate.addEventListener('click', async () => {
    stopPreviewAudio();
    const url = await buildGiftUrl();
    lastGeneratedUrl = url;
    shareUrlInput.value = url;
    shareBox.classList.remove('hidden');
    const copied = await copyText(url);
    showToast(copied ? '专属礼盒链接已复制！可直接发微信 / 小红书' : '已生成专属链接，点右侧按钮复制');
  });

  btnCopyAgain.addEventListener('click', async () => {
    if (!lastGeneratedUrl) return;
    await copyText(lastGeneratedUrl);
    showToast('已复制链接');
  });

  btnPreview.addEventListener('click', async () => {
    stopPreviewAudio();
    const url = await buildGiftUrl();
    closeModal();
    onPreviewGiftUrl(url);
  });

  function closeModal() {
    stopPreviewAudio();
    backdrop.classList.add('hidden');
    document.body.classList.remove('modal-open');
  }

  btnClose.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  renderSealChips();

  return {
    openCreate() {
      mode = 'create';
      lastGeneratedUrl = '';
      shareBox.classList.add('hidden');
      headingEl.textContent = '刻一盒 3D 声音礼盒';
      subEl.textContent = '免登录 · 搜一首歌写句悄悄话，生成专属链接送给 TA 拆盲盒';
      metaSection.classList.remove('hidden');
      draft.studio = getCurrentStudio() || 'warm-oak';
      inputTo.value = draft.to;
      inputFrom.value = draft.from;
      inputGreeting.value = draft.greeting;
      activeIndex = 0;
      renderCountPresets();
      renderStudioChoices();
      renderDiscTabs();
      loadDiscIntoForm();
      backdrop.classList.remove('hidden');
      document.body.classList.add('modal-open');
    },

    openReply() {
      const parentGift = getActiveGift();
      mode = 'reply';
      lastGeneratedUrl = '';
      shareBox.classList.add('hidden');
      headingEl.textContent = `回刻一张 CD 给 ${parentGift?.from || 'TA'}`;
      subEl.textContent = '你的回赠唱片将和原礼盒合为双人唱片盒，生成新链接发回给 TA';
      metaSection.classList.add('hidden');
      draft.from = parentGift?.to || '';
      draft.items = [
        {
          ...createDefaultDisc(0, 1),
          title: '',
          artist: '',
          memoryQuote: '“收到你的唱片盒啦，这首歌回送给你。”',
          sealText: '来自我的回信',
          coverStyle: 'blush',
          isReply: true,
        },
      ];
      activeIndex = 0;
      renderDiscTabs();
      loadDiscIntoForm();
      backdrop.classList.remove('hidden');
      document.body.classList.add('modal-open');
    },

    close: closeModal,
    isOpen: () => !backdrop.classList.contains('hidden'),
  };
}

/**
 * Helper to wrap text cleanly on the 9:16 postcard canvas
 */
function wrapPostcardText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const ch of text || '') {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Step 4: One-click 9:16 Archival Film Postcard PNG Export (1080 × 1920)
 * Captures the live 3D WebGL stage + Kinfolk typography + tracklist for Xiaohongshu / WeChat sharing.
 */
export function exportArchivalPostcard({
  renderFrame,
  renderer,
  albums,
  activeGift,
  selectedIndex,
  focusIndex,
  studioTheme,
}) {
  try {
    // Synchronously render one crisp frame right before reading pixels from the WebGL canvas
    renderFrame();

    const W = 1080;
    const H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const isDark = studioTheme === 'midnight-bar';
    const bgTop = isDark ? '#181615' : '#f7f2e9';
    const bgBot = isDark ? '#0e0d0c' : '#ece3d5';
    const ink = isDark ? '#f5efe6' : '#1d1a17';
    const subInk = isDark ? 'rgba(245,239,230,0.62)' : 'rgba(29,26,23,0.58)';
    const hairline = isDark ? 'rgba(245,239,230,0.14)' : 'rgba(29,26,23,0.12)';
    const accent = isDark ? '#e69a68' : '#c95d3d';

    // Paper background gradient
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, bgTop);
    grad.addColorStop(1, bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle tactile paper grain
    for (let i = 0; i < 4200; i++) {
      const v = i % 2 === 0 ? 255 : 15;
      ctx.fillStyle = `rgba(${v},${v},${v},0.022)`;
      ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }

    // Outer embossed gallery margin border
    ctx.strokeStyle = hairline;
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    // ---- Top Header ----
    ctx.fillStyle = accent;
    ctx.fillRect(88, 98, 46, 5);

    ctx.fillStyle = subInk;
    ctx.font = '600 22px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      activeGift ? '3D SOUND GIFT BOX  ·  ARCHIVAL EDITION' : '2026  ·  BELA SOUND ARCHIVE',
      88,
      124
    );

    ctx.fillStyle = ink;
    ctx.font = '500 58px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
    const headerTitle = activeGift ? `To ${activeGift.to}` : '2026 声音典藏桌';
    ctx.fillText(headerTitle, 88, 168);

    ctx.textAlign = 'right';
    ctx.fillStyle = subInk;
    ctx.font = '500 24px "PingFang SC", sans-serif';
    ctx.fillText(
      activeGift ? `From ${activeGift.from}` : `${albums.length} DISCS COLLECTION`,
      W - 88,
      188
    );

    // ---- Center 3D WebGL Still-Life Frame ----
    const frameX = 76;
    const frameY = 276;
    const frameW = W - 152;
    const frameH = 920;

    // Soft photographic drop shadow behind 3D window
    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(0,0,0,0.55)' : 'rgba(32,24,16,0.16)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = isDark ? '#101010' : '#ffffff';
    ctx.fillRect(frameX, frameY, frameW, frameH);
    ctx.restore();

    // Aspect-preserving center crop from live WebGL canvas
    const src = renderer.domElement;
    const srcRatio = src.width / Math.max(1, src.height);
    const dstRatio = frameW / frameH;
    let sx = 0,
      sy = 0,
      sw = src.width,
      sh = src.height;
    if (srcRatio > dstRatio) {
      sw = src.height * dstRatio;
      sx = (src.width - sw) * 0.5;
    } else {
      sh = src.width / dstRatio;
      sy = (src.height - sh) * 0.5;
    }
    ctx.drawImage(src, sx, sy, sw, sh, frameX, frameY, frameW, frameH);

    // Crisp inner film frame border
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(29,26,23,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(frameX, frameY, frameW, frameH);

    // ---- Featured Song / Quote Editorial Section ----
    const idx = selectedIndex >= 0 ? selectedIndex : Math.max(0, Math.min(albums.length - 1, focusIndex || 0));
    const focal = albums[idx] || albums[0];
    const focalLock = getUnlockCountdown(focal.unlockDate);

    const quoteY = frameY + frameH + 62;
    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = '600 22px "SF Mono", Menlo, monospace';
    ctx.fillText(
      focalLock.locked
        ? `${focal.monthNum || '01'}  /  🔒 ${focalLock.dateLabel}解锁 · ${focal.sealText || '时间盲盒'}`
        : `${focal.monthNum || '01'}  /  ${focal.trackTitle || focal.title} — ${focal.artist}`,
      88,
      quoteY
    );

    ctx.fillStyle = ink;
    ctx.font = '400 36px "Songti SC", "STSong", "Noto Serif SC", serif';
    const quoteStr =
      focalLock.locked
        ? activeGift?.greeting || '“还没到拆开它的那一天，先把心意替你收好。”'
        : activeGift && selectedIndex < 0
        ? activeGift.greeting
        : focal.memoryQuote;
    const qLines = wrapPostcardText(ctx, quoteStr, W - 176).slice(0, 3);
    qLines.forEach((line, i) => {
      ctx.fillText(line, 88, quoteY + 46 + i * 54);
    });

    // ---- Compact Tracklist Grid ----
    const listTop = quoteY + 236;
    ctx.strokeStyle = hairline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(88, listTop - 24);
    ctx.lineTo(W - 88, listTop - 24);
    ctx.stroke();

    const cols = albums.length <= 3 ? 1 : 2;
    const colW = cols === 1 ? W - 176 : (W - 216) / 2;
    const maxRows = cols === 1 ? 3 : 6;
    albums.slice(0, cols * maxRows).forEach((a, i) => {
      const col = Math.floor(i / maxRows);
      const row = i % maxRows;
      const x = 88 + col * (colW + 40);
      const y = listTop + row * 42;
      const lock = getUnlockCountdown(a.unlockDate);

      ctx.fillStyle = subInk;
      ctx.font = '600 20px "SF Mono", Menlo, monospace';
      ctx.fillText(a.monthNum || `${i + 1}`, x, y);

      ctx.fillStyle = ink;
      ctx.font = '500 22px "PingFang SC", sans-serif';
      const label = lock.locked ? `🔒 ${lock.dateLabel}解锁 · ${a.sealText || '盲盒'}` : `${a.trackTitle || a.title} · ${a.artist}`;
      const trimmed = label.length > (cols === 1 ? 32 : 16) ? label.slice(0, cols === 1 ? 31 : 15) + '…' : label;
      ctx.fillText(trimmed, x + 44, y - 1);
    });

    // ---- Quiet Footer Colophon ----
    ctx.strokeStyle = hairline;
    ctx.beginPath();
    ctx.moveTo(88, H - 142);
    ctx.lineTo(W - 88, H - 142);
    ctx.stroke();

    ctx.fillStyle = subInk;
    ctx.font = '500 20px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('INTERACTIVE 3D CD GALLERY', 88, H - 112);

    ctx.textAlign = 'right';
    ctx.fillText('belalee-ai.github.io/bela-music-gallery', W - 88, H - 112);

    // Download PNG
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = activeGift ? `sound-gift-${activeGift.to || 'postcard'}.png` : 'bela-2026-sound-postcard.png';
    link.href = dataUrl;
    link.click();

    showToast('已导出 9:16 胶片明信片，可直接分享小红书 / 朋友圈');
    return true;
  } catch (err) {
    console.warn('Postcard export failed:', err);
    showToast('明信片导出失败，请重试');
    return false;
  }
}
