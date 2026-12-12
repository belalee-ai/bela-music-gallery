import { setPanelOpen } from './panels.js';
import { createCoverFraming } from './coverFraming.js';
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

const COUNT_PRESETS = [1, 3, 7, 12];
const numberLabel = n => String(n).padStart(2, '0');

function createDefaultDisc(idx, song) {
  return {
    title: song?.trackTitle || '给你的一首歌',
    artist: song?.artist || '',
    memoryQuote: '',
    coverUrl: song?.cover || '',
    audioUrl: song?.audio || '',
    coverStyle: TEXT_COVER_STYLES[idx % TEXT_COVER_STYLES.length].id,
    sealText: '',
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
export function initGiftStudio({ getCurrentStudio, getActiveGift, getCollectionSong }) {
  const backdrop = document.getElementById('gift-studio-backdrop');
  const modal = document.getElementById('gift-studio');
  if (!backdrop || !modal) return { openCreate: () => {}, openReply: () => {} };

  const headingEl = document.getElementById('gs-heading');
  const pages = [...modal.querySelectorAll('.gs-step')];
  const steps = [...modal.querySelectorAll('[data-page]')];
  const art = document.getElementById('gs-art');
  const artwork = modal.querySelector('.gs-cover-scene');
  const signature = modal.querySelector('.gs-sign-wrap');
  const print = document.getElementById('gs-typography');
  const edition = document.getElementById('gs-edition');
  const caption = document.getElementById('gs-now-title');
  const byline = document.getElementById('gs-now-artist');
  const band = document.getElementById('gs-band');
  const sealSummary = document.getElementById('gs-seal-summary');
  const manual = document.getElementById('gs-manual');
  const ambient = document.getElementById('gs-use-ambient');
  const btnListen = document.getElementById('gs-listen');
  const btnPrev = document.getElementById('gs-prev');
  const btnNext = document.getElementById('gs-next');
  const btnClose = document.getElementById('gs-close');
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
  const framing = createCoverFraming(document.getElementById('gs-frame-controls'),
    padCanvas, redrawSignPad, true);
  const inkRow = document.getElementById('gs-ink-row');
  const btnSignUndo = document.getElementById('gs-sign-undo');
  const btnSignClear = document.getElementById('gs-sign-clear');

  // Output / Footer
  const shareBox = document.getElementById('gs-share-box');
  const shareUrlInput = document.getElementById('gs-share-url');
  const btnGenerate = document.getElementById('gs-generate');
  const btnPreview = document.getElementById('gs-preview');

  let mode = 'create'; // 'create' | 'reply'
  let activeIndex = 0;
  let editingIndex = 0;
  let previewAudio = null;
  let previewButton;
  let step = 1;
  let searchId = 0;
  let photoId = 0;
  let collectionStart = 0;
  let edited = false;

  let draft = {
    to: '',
    from: '',
    greeting: '',
    studio: 'warm-oak',
    count: 1,
    items: [],
  };

  function stopPreviewAudio() {
    if (previewAudio) {
      previewAudio.pause();
      previewButton.textContent = '试听';
      previewAudio = previewButton = null;
    }
  }

  function listen(button, url) {
    const playing = previewButton === button;
    stopPreviewAudio();
    if (playing || !url) return;
    const audio = new Audio(url);
    previewAudio = audio;
    previewButton = button;
    button.textContent = '暂停';
    audio.onended = () => { if (previewAudio === audio) stopPreviewAudio(); };
    audio.play().catch(() => {
      if (audio !== previewAudio) return;
      stopPreviewAudio();
      showToast('这段试听暂时无法播放');
    });
  }

  function currentDisc() {
    return draft.items[activeIndex];
  }

  function resetShare() {
    shareBox.classList.add('hidden');
    shareUrlInput.value = '';
  }

  function renderImprint() {
    const disc = currentDisc();
    const final = step === 3;
    const style = TEXT_COVER_STYLES.find(s => s.id === disc.coverStyle) || TEXT_COVER_STYLES[0];
    edition.textContent = final ? (draft.count === 1 ? 'SINGLE' : draft.count + ' DISCS')
      : `DISC ${numberLabel(activeIndex + 1)} / ${numberLabel(draft.count)}`;
    caption.textContent = final ? 'To ' + (draft.to.trim() || '你') : disc.title || '未命名唱片';
    byline.textContent = final ? 'From ' + (draft.from.trim() || 'Bela') : disc.artist || '纯音乐';
    band.hidden = !final;
    band.textContent = draft.greeting.trim() || '有些话，想让这首歌替我说。';
    modal.dataset.room = draft.studio;
    print.style.backgroundColor = style.bg;
    print.style.color = style.fg;
    print.querySelector('strong').textContent = disc.title || '未命名唱片';
    print.lastElementChild.textContent = disc.artist;
    ambient.hidden = !disc.audioUrl;
    btnListen.hidden = !disc.audioUrl || final;
    coverStatus.textContent = disc.audioUrl ? '已选《' + disc.title + '》 · 30 秒试听' : '文字唱片 · 纯音乐伴奏';
    sealSummary.textContent = [
      disc.sealText ? '封条「' + disc.sealText + '」' : '',
      disc.unlockDate ? disc.unlockDate + ' 解锁' : '',
    ].filter(Boolean).join('  ·  ');
  }

  function showStep(n) {
    const last = mode === 'reply' ? 2 : 3;
    if (step !== 3) editingIndex = activeIndex;
    step = Math.min(last, Math.max(1, n));
    modal.dataset.step = step;
    stopPreviewAudio();
    resetShare();
    clearSearch();
    steps.forEach((btn, i) => {
      btn.hidden = i >= last;
      if (i + 1 === step) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
    pages.forEach((page, i) => { page.hidden = i + 1 !== step; });
    modal.querySelector('.gs-count-block').hidden = mode === 'reply' || step !== 1;
    signature.hidden = step !== 2;
    if (step === 2) redrawSignPad();
    artwork.hidden = step === 2;
    discTabs.hidden = step === 3;
    btnNext.hidden = step === last;
    btnNext.textContent = step === 1 ? '写内页 →' : '装盒 →';
    btnPrev.hidden = step === 1;
    btnGenerate.hidden = btnPreview.hidden = step !== last;
    // The first sleeve is the outer jacket. Returning to the insert restores
    // whichever disc was being signed, including the last one in a full set.
    const nextIndex = step === 3 ? 0 : editingIndex;
    if (activeIndex !== nextIndex) {
      activeIndex = nextIndex;
      renderDiscTabs();
      loadDiscIntoForm();
    }
    renderImprint();
    modal.querySelector('.gs-contents').scrollTop = 0;
    modal.querySelector('.gs-fields').scrollTop = 0;
    if (modal.contains(document.activeElement) && document.activeElement.hidden) {
      steps[step - 1].focus({ preventScroll: true });
    }
  }

  steps.forEach(btn => btn.addEventListener('click', () => showStep(Number(btn.dataset.page))));
  btnPrev.addEventListener('click', () => showStep(step - 1));
  btnNext.addEventListener('click', () => showStep(step + 1));
  btnListen.addEventListener('click', () => listen(btnListen, currentDisc().audioUrl));
  modal.addEventListener('input', (e) => {
    if (e.target === shareUrlInput) return;
    resetShare();
    renderImprint();
  });
  ambient.addEventListener('click', () => {
    stopPreviewAudio();
    const disc = currentDisc();
    disc.audioUrl = disc.coverUrl = '';
    disc.title = '给你的一首歌';
    disc.artist = '';
    loadDiscIntoForm();
    renderDiscTabs();
    inputTitle.select();
  });

  // ---- Render Count Presets ----
  function renderCountPresets() {
    countRow.innerHTML = '';
    COUNT_PRESETS.forEach((count) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gs-chip-card';
      btn.setAttribute('aria-pressed', String(draft.count === count));
      btn.textContent = count + ' 张';
      btn.addEventListener('click', () => {
        draft.count = count;
        // Keep temporarily excluded discs in this in-memory draft. Only the
        // selected count is serialized when making a link.
        while (draft.items.length < count) {
          const i = draft.items.length;
          draft.items.push(createDefaultDisc(i, getCollectionSong(collectionStart + i)));
        }
        if (activeIndex >= count) activeIndex = 0;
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
      btn.dataset.studio = opt.id;
      btn.setAttribute('aria-pressed', String(draft.studio === opt.id));
      btn.addEventListener('click', () => {
        draft.studio = opt.id;
        resetShare();
        renderImprint();
        renderStudioChoices();
      });
      studioRow.appendChild(btn);
    });
  }

  // ---- Render Disc Tabs ----
  function renderDiscTabs() {
    if (draft.count <= 1 || mode === 'reply') {
      discTabs.classList.add('hidden');
      return;
    }
    discTabs.classList.remove('hidden');
    discTabs.innerHTML = '';
    draft.items.slice(0, draft.count).forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gs-disc-tab';
      btn.setAttribute('aria-pressed', String(idx === activeIndex));
      btn.setAttribute('aria-label', `第 ${idx + 1} 张，${item.title}`);
      btn.textContent = numberLabel(idx + 1);
      btn.title = item.title || `第 ${idx + 1} 张`;
      btn.addEventListener('click', () => {
        activeIndex = idx;
        resetShare();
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
        if (disc.coverUrl) disc.photoSource = disc.coverUrl;
        disc.coverStyle = st.id;
        disc.coverUrl = '';
        renderCoverStatus();
        renderCoverStyles();
        redrawSignPad();
      });
      styleRow.appendChild(btn);
    });
    if (!disc.coverUrl && disc.photoSource) {
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.textContent = '用原封面';
      restore.className = 'text-action';
      restore.addEventListener('click', () => {
        disc.coverUrl = disc.photoSource;
        renderCoverStatus();
        renderCoverStyles();
      });
      styleRow.appendChild(restore);
    }
  }

  function renderCoverStatus() {
    const disc = currentDisc();
    const id = ++photoId;
    renderImprint();
    art.hidden = true;
    print.hidden = false;
    framing.setPhoto(disc, null);
    if (!disc.coverUrl) return;
    // Use a detached image so the preview pad has its original pixel dimensions.
    const photo = new Image();
    photo.crossOrigin = 'anonymous';
    photo.onload = () => {
      if (id !== photoId) return;
      art.src = disc.coverUrl === 'covers/02-full.png' ? 'covers/02.jpg' : photo.src;
      art.hidden = false;
      print.hidden = true;
      framing.setPhoto(disc, photo);
      redrawSignPad();
    };
    photo.onerror = () => {
      if (id !== photoId) return;
      disc.coverUrl = '';
      renderCoverStyles();
      showToast('封面没能加载，已换用文字封面');
    };
    photo.src = disc.coverUrl;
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
        if (!currentDisc().coverUrl) redrawSignPad();
        renderImprint();
        resetShare();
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
    const disc = currentDisc();
    if (step === 2) resetShare();
    const style = TEXT_COVER_STYLES.find((s) => s.id === disc.coverStyle) || TEXT_COVER_STYLES[0];
    framing.draw(style.bg);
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
  function clearSearch() {
    searchId++;
    searchBtn.disabled = false;
    searchBtn.textContent = '搜索';
    searchInput.value = '';
    searchResults.replaceChildren();
    searchResults.classList.add('hidden');
  }

  function loadDiscIntoForm() {
    stopPreviewAudio();
    clearSearch();
    const disc = currentDisc();
    inputTitle.value = disc.title || '';
    inputArtist.value = disc.artist || '';
    inputQuote.value = disc.memoryQuote || '';
    inputSeal.value = disc.sealText || '';
    inputUnlockDate.value = disc.unlockDate || '';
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
    if (!currentDisc().coverUrl) redrawSignPad();
  });
  inputUnlockDate.addEventListener('input', () => {
    currentDisc().unlockDate = inputUnlockDate.value;
  });

  // ---- Live Apple Music Public Search ----
  async function runSongSearch() {
    const q = searchInput.value.trim();
    if (!q) { clearSearch(); searchInput.focus(); return; }
    stopPreviewAudio();
    const request = ++searchId;
    manual.open = false;
    searchBtn.disabled = true;
    searchBtn.textContent = '搜索中';
    searchResults.classList.remove('hidden');
    searchResults.innerHTML = '<div class="gs-search-empty">正在搜索 Apple Music…</div>';
    const songs = await searchAppleMusicSongs(q, 6);
    if (request !== searchId) return;
    searchBtn.disabled = false;
    searchBtn.textContent = '搜索';
    if (!songs.length) {
      searchResults.innerHTML =
        '<div class="gs-search-empty">没有找到可试听的结果。换个关键词，或自己写歌名。</div>';
      return;
    }
    searchResults.replaceChildren();
    songs.forEach((song) => {
      const row = document.createElement('div');
      row.className = 'gs-song-row';
      row.innerHTML = `
        <img alt="" class="gs-song-thumb" />
        <div class="catalog-track"><strong></strong><small></small></div>
        <button type="button" class="gs-song-play">试听</button>
        <button type="button" class="gs-song-pick">选用</button>`;
      row.querySelector('img').src = song.thumbUrl;
      row.querySelector('strong').textContent = song.title;
      row.querySelector('small').textContent = song.artist;
      const playBtn = row.querySelector('.gs-song-play');
      playBtn.addEventListener('click', () => listen(playBtn, song.audioUrl));
      row.querySelector('.gs-song-pick').addEventListener('click', () => {
        Object.assign(currentDisc(), {
          title: song.title, artist: song.artist, coverUrl: song.coverUrl,
          photoSource: song.coverUrl, coverFrame: null, audioUrl: song.audioUrl,
        });
        loadDiscIntoForm();
        renderDiscTabs();
        searchInput.focus({ preventScroll: true });
      });
      searchResults.appendChild(row);
    });
  }

  searchInput.addEventListener('input', () => {
    if (!searchInput.value) { stopPreviewAudio(); clearSearch(); }
  });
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
        coverFrame: it.coverFrame,
        audioUrl: it.audioUrl || '',
        coverStyle: it.coverStyle || 'cotton',
        sealText: it.sealText || '',
        unlockDate: it.unlockDate || '',
        handwriting: it.handwriting || null,
        isReply: !!it.isReply,
      }));
      // A full annual set keeps all twelve originals and one return disc.
      if (mergedItems.length === 13) mergedItems.pop();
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
      greeting: draft.greeting.trim() || '有些话，想让这首歌替我说。',
      studio: draft.studio || 'warm-oak',
      items: draft.items.slice(0, draft.count),
    });
  }

  async function copyText(str) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      try {
        shareUrlInput.select();
        return document.execCommand('copy');
      } catch {
        return false;
      }
    }
  }

  btnGenerate.addEventListener('click', async () => {
    stopPreviewAudio();
    const url = shareUrlInput.value || await buildGiftUrl();
    shareUrlInput.value = url;
    shareBox.classList.remove('hidden');
    const copied = await copyText(url);
    shareBox.scrollIntoView({ block: 'nearest' });
    showToast(copied ? '礼盒链接已复制' : '请选中链接手动复制');
  });

  btnPreview.addEventListener('click', async () => {
    stopPreviewAudio();
    // Keep this draft and any unsaved gallery uploads alive while unboxing.
    const preview = window.open('about:blank', '_blank');
    if (!preview) { showToast('请允许打开预览窗口'); return; }
    preview.opener = null;
    preview.location.replace(await buildGiftUrl());
  });

  function closeModal() {
    stopPreviewAudio();
    clearSearch();
    setPanelOpen(backdrop, false);
  }

  btnClose.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  modal.addEventListener('input', e => {
    if (e.target !== searchInput && e.target !== shareUrlInput) edited = true;
  });
  modal.addEventListener('click', e => {
    if (e.target.closest('.gs-chip-card,.gs-song-pick,.gs-style-chip,.gs-mini-chip,.gs-pill-opt,#gs-use-ambient,.gs-sign-btn')) edited = true;
  });
  padCanvas.addEventListener('pointerdown', () => { edited = true; }, true);

  function openBooklet() {
    editingIndex = activeIndex = 0;
    manual.open = false;
    document.getElementById('gs-packaging').open = false;
    renderCountPresets();
    renderStudioChoices();
    renderDiscTabs();
    loadDiscIntoForm();
    showStep(1);
    setPanelOpen(backdrop, true);
  }

  renderSealChips();
  return {
    openCreate(startIndex) {
      if (mode !== 'create' || !edited) {
        edited = false;
        collectionStart = startIndex;
        draft = { to: '', from: '', greeting: '', studio: getCurrentStudio(), count: 1,
          items: [createDefaultDisc(0, getCollectionSong(startIndex))] };
      }
      mode = 'create';
      headingEl.textContent = '声音礼盒';
      inputTo.value = draft.to;
      inputFrom.value = draft.from;
      inputGreeting.value = draft.greeting;
      openBooklet();
    },
    openReply() {
      const parentGift = getActiveGift();
      if (mode !== 'reply') {
        draft = {
          from: parentGift?.to || '', to: parentGift?.from || '', greeting: '',
          studio: getCurrentStudio(), count: 1,
          items: [{ ...createDefaultDisc(0), title: '回信', sealText: '来自我的回信',
            coverStyle: 'blush', isReply: true }],
        };
      }
      mode = 'reply';
      headingEl.textContent = '回赠唱片';
      openBooklet();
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
  isLidOpen,
  portraitOpen,
  sealed,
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
    const bgTop = isDark ? '#212224' : '#fbfaf6';
    const bgBot = isDark ? '#161718' : '#f0eee6';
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
      activeGift ? 'BELA RECORDS  /  GIFT EDITION' : 'BELA RECORDS  /  2026',
      88,
      124
    );

    ctx.fillStyle = ink;
    ctx.font = '500 58px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
    const headerTitle = activeGift ? `To ${activeGift.to}` : '2026 年度唱片集';
    ctx.fillText(headerTitle, 88, 168, 578);

    ctx.textAlign = 'right';
    ctx.fillStyle = subInk;
    ctx.font = '500 24px "PingFang SC", sans-serif';
    ctx.fillText(
      activeGift ? `From ${activeGift.from}` : `${albums.length} DISCS`,
      W - 88, 188, 300
    );

    // ---- Center 3D WebGL Still-Life Frame ----
    const frameX = 76;
    const frameY = 276;
    // Match the open hinge direction. Portrait leaves the right column for the
    // track listing, so neither the booklet nor the disc gets cropped off.
    const frameW = portraitOpen ? 542 : W - 152;
    const frameH = portraitOpen ? 1178 : isLidOpen ? 632 : 902;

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
    const hidden = sealed[idx] || focalLock.locked;

    const quoteY = frameY + frameH + 62;
    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = '600 22px "SF Mono", Menlo, monospace';
    ctx.fillText(
      hidden
        ? `${focal.monthNum}  /  ${focalLock.locked ? focalLock.dateLabel + '解锁' : '待拆封'}`
        : `${focal.monthNum}  /  ${focal.trackTitle || focal.title} — ${focal.artist}`,
      88, quoteY, W - 176
    );

    ctx.fillStyle = ink;
    const quoteStr = hidden || (activeGift && selectedIndex < 0)
      ? activeGift?.greeting || focal.sealText : focal.memoryQuote;
    const listTop = portraitOpen ? frameY + 72 : isLidOpen ? 1270 : 1490;
    const available = (portraitOpen ? H - 142 : listTop) - quoteY - 105;
    for (let size = isLidOpen ? 54 : 40; size >= 24; size -= 2) {
      ctx.font = `500 ${size}px Georgia, "Songti SC", "STSong", "Noto Serif SC", serif`;
      const lines = wrapPostcardText(ctx, quoteStr, W - 176);
      if (size > 24 && lines.length * size * 1.35 > available) continue;
      const count = Math.floor(available / (size * 1.35));
      lines.slice(0, count).forEach((line, i) => {
        const more = lines.length > count && i === count - 1;
        ctx.fillText(more ? line.slice(0, -1) + '…' : line, 88, quoteY + 52 + i * size * 1.35, W - 176);
      });
      break;
    }

    const listX = portraitOpen ? frameX + frameW + 42 : 88;
    if (portraitOpen) {
      ctx.font = '500 22px Menlo, monospace';
      ctx.fillStyle = subInk;
      ctx.fillText('TRACK LIST', listX, frameY + 4);
    }
    ctx.strokeStyle = hairline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(listX, listTop - 24);
    ctx.lineTo(W - 88, listTop - 24);
    ctx.stroke();

    const cols = portraitOpen || albums.length <= 3 ? 1 : 2;
    const colW = cols === 1 ? W - listX - 88 : (W - 216) / 2;
    const rows = Math.ceil(albums.length / cols);
    const listBottom = portraitOpen ? frameY + frameH : H - 164;
    const rowHeight = Math.min(110, (listBottom - listTop) / rows);
    const twoLines = rowHeight >= 68;
    function fitLabel(text, width) {
      if (ctx.measureText(text).width <= width) return text;
      let short = '';
      for (const c of text) {
        if (ctx.measureText(short + c + '…').width > width) break;
        short += c;
      }
      return short + '…';
    }
    albums.forEach((a, i) => {
      const col = Math.floor(i / rows);
      const x = listX + col * (colW + 40);
      const y = listTop + (i % rows) * rowHeight;
      const lock = getUnlockCountdown(a.unlockDate);
      const hideTrack = sealed[i] || lock.locked;
      ctx.fillStyle = i === idx ? accent : subInk;
      ctx.font = '600 20px Menlo, monospace';
      ctx.fillText(a.monthNum, x, y + 1);
      const name = hideTrack ? a.sealText || '声音礼盒' : a.trackTitle || a.title;
      const artist = hideTrack ? (lock.locked ? lock.dateLabel + '解锁' : '待拆封') : a.artist;
      ctx.fillStyle = ink;
      ctx.font = `500 ${twoLines ? 26 : 22}px "Helvetica Neue", "PingFang SC", sans-serif`;
      ctx.fillText(fitLabel(twoLines ? name : name + ' · ' + artist, colW - 50), x + 46, y);
      if (twoLines) {
        ctx.font = '400 21px "Helvetica Neue", "PingFang SC", sans-serif';
        ctx.fillStyle = subInk;
        ctx.fillText(fitLabel(artist, colW - 50), x + 46, y + 33);
      }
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
    ctx.fillText('BELA RECORDS', 88, H - 112);

    ctx.textAlign = 'right';
    ctx.fillText('belalee-ai.github.io/bela-music-gallery', W - 88, H - 112);

    // Download PNG
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = activeGift ? `sound-gift-${activeGift.to || 'postcard'}.png` : 'bela-2026-sound-postcard.png';
    link.href = dataUrl;
    link.click();

    showToast('已导出 9:16 明信片');
    return true;
  } catch (err) {
    console.warn('Postcard export failed:', err);
    showToast('明信片导出失败，请重试');
    return false;
  }
}
