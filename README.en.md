<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<h1 align="center">Bela Records · 3D Annual Music Gallery</h1>

<p align="center">
  <strong>Pick one song for each month to build a 3D vinyl & CD collection of your year — or pull out a disc, sign the cover, and send it to a friend with a personal letter.</strong>
</p>

<p align="center">
  <strong><a href="https://2026-music-gallery.belaleeai.com/">Open Live Gallery ↗</a></strong>
  &nbsp;·&nbsp;
  <strong><a href="#gift-a-record">Open Sample Gift Box</a></strong>
  &nbsp;·&nbsp;
  <a href="#listen--year-recap">Listen & Recap</a>
  &nbsp;·&nbsp;
  <a href="#curate-your-collection">Curate</a>
  &nbsp;·&nbsp;
  <a href="#run-locally--customize">Run Locally</a>
  &nbsp;·&nbsp;
  <a href="#changelog">Changelog</a>
</p>

[![Bela Records home view showing 12 translucent CD cases arranged across a warm record table](docs/screenshots/collection.webp)][home]

---

## Listen & Year Recap

Pick a **month** along the bottom dial and tap the **track title** to pop the jewel case open — or click any CD on the desk to inspect it in 3D before opening.

| Listen to a Single Track | Replay the Whole Year |
| --- | --- |
| ![April CD opened in Midnight Vinyl Room with synced lyrics on the left and reactive disc rim](docs/screenshots/listening.webp) | ![Year Recap unfolding the linen sleeve and all twelve discs in sequence](docs/screenshots/recap.webp) |
| Try **Month 04** and click the darkest theme dot at top-right. Lyrics scroll in sync on the left sleeve while the disc rim pulses with the beat. | Click **Year Recap** at top-right to crossfade through highlights from January to December; exit anytime. |

- **Three listening rooms**: Switch between **Warm Record Desk**, **Silver Gallery**, and **Midnight Vinyl Room** via the top-right dots.
- **Four shelf layouts**: Browse in **Angled**, **Wave**, **Shelf**, or **Ring** arrangements.
- **Shortcuts**: When viewing a record on desktop, use `←` / `→` to switch tracks, `Space` to open/close the case, and `Esc` to return to the gallery.

---

## Gift a Record

[Open the gallery][home], select a track, and click **Gift Record** at top-right to wrap a shareable 3D sound gift box.

| 1. Pick Discs | 2. Write a Note & Sign the Disc |
| --- | --- |
| ![Selecting tracks, searching Apple Music previews, and picking 1, 3, 7, or 12 discs](docs/screenshots/choose.webp) | ![Drawing a little red boat on the disc face and writing an inside-sleeve note](docs/screenshots/note.webp) |
| Pack **1, 3, 7, or 12 discs** per box. Keep existing songs or **Search → Preview → Select** new ones. | Write a note revealed only when the case opens, sketch or sign directly on the CD, and optionally add a blind-box seal or unlock date. |

| 3. Wrap the Box | 4. Unbox & Send One Back |
| --- | --- |
| ![Addressing recipient, writing enclosure card, and previewing the wrapped mailer](docs/screenshots/pack.webp) | [![Unboxed envelope and silver disc received by a friend — click to try](docs/screenshots/letter.webp)][gift] |
| Add recipient details and an enclosure card, click **Preview Unboxing**, then **Copy Gift Link**. | **[Open the interactive sample gift ↗][gift]**. Break the wax seal or pull the ribbon, tear the case seal, and click **Reply with a Disc** to send one back. |

> **Note**: Gift data is encoded inside the URL's `#gift=` fragment so anyone with the complete link can open it. Seals and unlock dates shape the unboxing ritual and do not provide cryptographic access control.

---

## Curate Your Collection

Open **Tracklist** to reorder months or customize individual discs:

<p align="center">
  <img src="docs/screenshots/reorder.webp" width="30%" alt="Dragging the six-dot handle to move June's record into April">
  <img src="docs/screenshots/cover.webp" width="27.7%" alt="Cover crop editor positioning the portrait away from the CD center hole">
  <img src="docs/screenshots/postcard.webp" width="35.8%" alt="Exported 1080x1920 vertical annual postcard with current scene and 12-track index">
</p>

- **Reorder months**: Drag the handle on the right (or press `Alt`/`Option` + `↑` / `↓`); Year Recap follows your updated sequence.
- **Frame the cover**: Click a track → **Adjust Cover** to pan faces clear of the center spindle hole and zoom smoothly.
- **Swap audio & quote**: Replace cover art or audio, edit the opening quote, and set `chorusStartSec` for Year Recap highlights.
- **Export a postcard**: Click the top-right camera button to download a `1080 × 1920` vertical PNG postcard.

> Customizations stay in your browser (`Export / Import JSON` under Tracklist backs them up). Local image/audio files stay session-only and are never bundled into JSON backups or gift links.

---

## Run Locally & Customize

No login or installation is needed online (requires WebGL 2 & Web Audio). Built with Vite 6, vanilla JavaScript, and Three.js with bundled 3D jewel-case models.

### Ask Your AI Coding Assistant
Send this prompt to Claude Code, Codex, Cursor, Antigravity, or Gemini CLI:

```text
Please run Bela Records locally from https://github.com/belalee-ai/bela-music-gallery.git.
Reuse an existing checkout if present, or clone into bela-records; verify Node.js and npm,
run npm ci and npm run dev, verify the 3D CD shelf and 12 months load in the browser, and keep the server running.
```

### Manual Setup
Requires Git, Node.js (20+ / tested on 24), and npm:

```bash
git clone https://github.com/belalee-ai/bela-music-gallery.git bela-records
cd bela-records
npm ci
npm run dev
```

Open the printed URL (default `http://localhost:5173/`). Opening `index.html` directly from disk will not load the 3D scene. Build with `npm run build` and inspect with `npm run preview`.

<details>
<summary><strong>Replace the 12 Default Tracks & Deploy Your Own Copy</strong></summary>

1. Put shareable covers in `public/covers/` and audio clips in `public/audio/`.
2. Edit `months` in [public/media.json](public/media.json) (paths are relative to `public/`; remove old `lyrics` when swapping tracks; set `"artistType": "MusicGroup"` for bands):

```json
{
  "cover": "covers/january.jpg",
  "audio": "audio/january.mp3",
  "title": "Coastal Highway",
  "trackTitle": "Drive Home",
  "artist": "A-Chuan",
  "memoryQuote": "Recorded this acoustic riff by the ocean.",
  "chorusStartSec": 12
}
```

3. Verify with `npm run build && npm run preview`.
4. To publish on **GitHub Pages**, set **Settings → Pages → Source** to **GitHub Actions** — pushing to `main` triggers [.github/workflows/deploy.yml](.github/workflows/deploy.yml). Update URLs in `README.md`, `scripts/gallery-html.js`, and `wrangler.toml` for your own deployment.

</details>

---

## Boundaries & Credits

- Built-in tracks stream official 30-second Apple Music previews; track search and LRCLIB synced lyrics depend on network availability (gracefully falls back to the opening quote).
- Any files committed to a public repository are publicly accessible — only upload media you have rights to share.

---

## Changelog

- **2026-12-14**: Added bilingual Chinese/English README, streamlined visitor flow, and tucked deployment details into collapsible sections.
- **2026-12-13**: Deployed production site to `2026-music-gallery.belaleeai.com` on Cloudflare Workers, optimized cover payload sizes, and added the illustrated CD mailer guide.
- **2026-12-12**: Redesigned 3D listening rooms, synced lyrics panel, and crossfaded Year Recap playback.
- **2026-12-07**: Launched 3D Sound Gift Box studio with blind-box seals, Sharpie disc signing, reply discs, and 9:16 postcard export.

[home]: https://2026-music-gallery.belaleeai.com/
[gift]: https://2026-music-gallery.belaleeai.com/#gift=z.RVDLbtNAFP2Xy_b6NTOxa-_4A_auhaaO3UYkccg4iUQUqVQ0qqCUFoFSWlWlKpFYtKQLQiCP9mOIHWeVX4BJIlhdzT3nzLnnNKEOjoEQR-BAcvcuHV0BQlgFB-anD8ngAhC2JXTyNdm_XYwP04OT9KKbHnWnk8-_d_cAQcTgQINXS0rEnwFCIQ8O0DwvNDgg5AU4bhMkJ9m_yQY9QODgwGzYz773ZsMHQHgODmQPp9m3u-S-M9-7Tm-ukvHu_MOnbNBLjjuL8eVmOflyNht9nA7byfl58vZlctCev79cjA83y-ntddKdZP0f05-v0_4gu_81O3uVdrrZ8WR1oA8O-FE9qApNJ0pYKxbVSnkbEGp_fXfiuCIcTeO1fCFShCiqhbhWDoTKK5VioPpRSVstFC5EEAvtsSQ-qQb1QtAgxNDqTKOhRi0tNDQaUis0mK4Qyw4Vf4sHSm6L2Yqlc90PbYOaJtdKL3j41GDUtohODJPYlFgWY7ZaKdaEyrmvVtQSk935Ynl5HEdl2bOs8Gj0L2I26MnEb9qAsNMAp7kM-si3GacbK77rusREqnvoUgOJLaeFZMNDlxEklpw6UmO1p0xOHWnOw7XOQ_e_MoeGVFJT_rBETCRSywwk5hqxlghhSCWX2EilC12_qY1UMllOunheq-W1_gA
