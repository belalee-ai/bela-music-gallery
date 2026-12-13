# Bela Records

每个月挑一首歌，排成一整年的唱片集。也可以抽出其中一张，在盘面签名，把歌和一封信一起送给朋友。

**[打开唱片集][home]** · **[拆开示例礼盒][gift]** · [本地运行](#本地运行)

[![Bela Records 首页，12 张透明 CD 盒斜排在暖光唱片桌上](docs/screenshots/collection.webp)][home]

## 听歌

点底部的**月份**，再点刻度上方的**歌名**，唱片盒就会打开。也可以直接点桌上的唱片，拿起来转一转，再点「开盒」。

| 听一首歌 | 回顾这一年 |
| --- | --- |
| ![深夜黑胶房中打开四月唱片，左页为同步歌词，盘面外圈显示音乐律动](docs/screenshots/listening.webp) | ![年度复盘开始时，布面封套和十二张唱片依次展开](docs/screenshots/recap.webp) |
| 试试选 **04 月**，再点右上角最深的色点。左页的歌词随歌声滚动，盘面边缘跟着节拍亮起。 | 点右上角 **年度复盘**，从一月听到十二月。每首取一小段，前后两首交叠淡入淡出。点 **结束复盘** 可随时退出。 |

右上角三个色点分别切换暖光唱片桌、银灰展厅和深夜黑胶房。底部可选斜排、波浪、唱片架或环形。

在电脑上查看一张唱片时，用 `←` `→` 换歌，空格开合盒盖，`Esc` 回到唱片集。手机横屏时，开盒键在右下角。

## 送一张唱片

[打开唱片集][home]，选 **02 月**，点右上角 **送唱片**。下面用纵贯线的《公路》做一份礼盒。

| 1. 选唱片 | 2. 写内页 |
| --- | --- |
| ![选唱片，当前选中《公路》，可试听、搜索或选择张数](docs/screenshots/choose.webp) | ![在盘面上画一条红色小船，写下关于绕路看海的留言](docs/screenshots/note.webp) |
| 一盒可装 **1、3、7 或 12 张**。保留当前歌曲，或输入歌名、歌手，点 **搜索 → 试听 → 选用**。 | 写下打开唱片盒才能读到的话。在盘面签个名，或画点什么。想藏住曲名，可以展开 **封条与拆封日期**，写封条或选日期。 |

| 3. 装盒 | 4. 拆开礼盒 |
| --- | --- |
| ![填写收礼人、署名和随盒卡片，预览封好的唱片盒](docs/screenshots/pack.webp) | [![小满收到的信封和银色光盘，点图可以拆封](docs/screenshots/letter.webp)][gift] |
| 填收礼人和随盒卡片，署名可以留空。点 **预览拆盒** 看一遍，再回到原页面 **复制礼盒链接**，把完整链接发给朋友。 | [拆开这份示例][gift]。点击火漆或向右拉缎带，再撕开唱片盒的封条。想回信，点 **回赠唱片**，把新链接发回去。 |

**想把话留到哪一刻？** 打开链接就能读到「随盒卡片」。拆开每张唱片，才会看到左页的「开盒留言」。

请用[在线版][home]制作要发给朋友的礼盒。礼盒内容保存在链接的 `#gift=` 片段中，拿到完整链接的人都能读取。封条和日期控制拆封体验，不提供加密或访问限制。

## 整理唱片集

点 **唱片目录**，可以先排顺序，再单独编辑一张。下面把六月的歌移到四月，然后调整人物在盘面上的位置。

<p align="center">
  <img src="docs/screenshots/reorder.webp" width="30%" alt="拖动六月右侧的六点手柄，把唱片放到四月">
  <img src="docs/screenshots/cover.webp" width="27.7%" alt="四月的封面编辑器，拖动画面避开中心孔，缩放至 110%">
  <img src="docs/screenshots/postcard.webp" width="35.8%" alt="点击相机可以导出的竖版年度明信片，含当前播放画面和十二首歌的目录">
</p>

- **换月份**　拖动曲目右侧的六点手柄，松手即保存。也可以选中一行，按住 `Alt`（Mac 上是 `Option`）再按 `↑` 或 `↓`。年度复盘会跟着新顺序播放。
- **调整封面**　点曲目 → **调整封面** → 拖动图片让人脸避开中心孔。用滚轮、双指或滑杆缩放，点 **完成** 返回。
- **换歌和写字**　点曲目 → **换音频** 或 **换封面**，填写「开盒第一句」。在 **专辑与收听记录** 中可设置起播秒数，点 **试听** 检查。
- **留一张明信片**　关掉编辑面板，选好画面，点右上角的相机，保存 1080 × 1920 的 PNG。上图右侧为应用实际导出，其余图片均截自运行页面。

曲目顺序、文字和原有封面的构图保存在当前浏览器。通过 **唱片目录 → 管理曲目资料 → 导出 JSON / 导入 JSON** 可以备份或还原。本机选取的图片和音频只在当前页面使用，刷新后需要重新选择，文件不会打包进 JSON 或礼盒链接。

## 发布到正式站

[正式站][home] 使用 Cloudflare Worker `bela-music-gallery`。合并或推送到 `main` 后，Workers Builds 从仓库根目录执行 `npm run build` 和 `npx wrangler deploy`，发布 `dist/`。预览分支未启用。可以在 GitHub 提交旁查看 **Workers Builds** 检查，在 Cloudflare 的「部署」中核对版本和流量。

- 封面、场景贴图、礼盒素材、3D 模型和解码器都随仓库发布，不需要 R2。第三方试听和歌词仍从原服务加载。
- 修改 [曲目清单](public/media.json) 会同步更新首页的文字目录和结构化数据。组合或乐队可以填 `"artistType": "MusicGroup"`，个人歌手省略该字段。换歌时一起检查歌手类型和歌词。
- [GitHub Pages 旧地址](https://belalee-ai.github.io/bela-music-gallery/) 保留，方便已经发出的礼盒继续使用。两个域名的浏览器存档各自独立，可用「管理曲目资料」导出和导入 JSON。
- 自动部署令牌仅有当前账户的 Workers 编辑权限，可更新该账户的其他 Worker。请只让可信人员合并到 `main`，不要在仓库中保存令牌。

## 本地运行

在线体验无需登录或安装。浏览器需支持 WebGL 2 和 Web Audio。项目使用 Vite 6、原生 JavaScript 和 Three.js，已包含唱片盒模型和解码器。

本地开发需要 Git、Node.js 和 npm。本地构建使用 Node.js 24，GitHub Actions 使用 Node.js 20。

```bash
git clone https://github.com/belalee-ai/bela-music-gallery.git bela-records
cd bela-records
npm ci
npm run dev
```

打开终端打印的本地地址，默认是 [http://localhost:5173/](http://localhost:5173/)。直接双击 `index.html` 无法加载完整的 3D 场景。构建用 `npm run build`，本地检查构建结果用 `npm run preview`。

<details>
<summary>用 Codex 或 Claude Code 帮忙启动</summary>

可以把这段话交给能访问终端的编程助手。它执行的是上面的项目命令，无需安装专用插件。

> 请在本机运行 Bela Records。优先复用已有项目，否则从 https://github.com/belalee-ai/bela-music-gallery.git 克隆到 bela-records。检查 Node.js 和 npm，按锁文件安装依赖，运行 npm run dev。打开终端返回的地址，确认能看到唱片盒和 12 个月份，保留服务运行。

</details>

<details>
<summary>把默认的十二首歌换成自己的，再部署到 GitHub Pages</summary>

1. 将允许公开分享的图片放到 `public/covers/`，音频放到 `public/audio/`。
2. 编辑 [public/media.json](public/media.json) 的 `months`。例如，只替换 `"01"` 对应的对象，保留其余月份。文件路径相对于 `public/`，更换录音时也要移除旧的 `lyrics`，避免歌词错位。

```json
{
  "cover": "covers/january.jpg",
  "audio": "audio/january.mp3",
  "title": "沿海公路",
  "trackTitle": "回程",
  "artist": "阿川",
  "memoryQuote": "这段吉他是我们在海边录的。",
  "chorusStartSec": 12
}
```

3. 用 `npm run build` 和 `npm run preview` 检查效果。在仓库的 **Settings → Pages → Source** 选择 **GitHub Actions**，推送到 `main` 后，[部署工作流](.github/workflows/deploy.yml) 会发布 `dist/`。部署自己的副本时，记得替换本页的在线地址、`scripts/gallery-html.js` 和 `public/` 中的站点网址，并更新或移除 `wrangler.toml` 中的自定义域名。

</details>

内置歌曲使用 Apple Music 的 30 秒试听片段。搜歌、试听和 LRCLIB 同步歌词依赖网络与曲目可用性。歌词无法匹配时会保留开盒第一句。上传到公开仓库的文件对访客可见。

[home]: https://2026-music-gallery.belaleeai.com/
[gift]: https://2026-music-gallery.belaleeai.com/#gift=z.RVDLbtNAFP2Xy_b6NTOxa-_4A_auhaaO3UYkccg4iUQUqVQ0qqCUFoFSWlWlKpFYtKQLQiCP9mOIHWeVX4BJIlhdzT3nzLnnNKEOjoEQR-BAcvcuHV0BQlgFB-anD8ngAhC2JXTyNdm_XYwP04OT9KKbHnWnk8-_d_cAQcTgQINXS0rEnwFCIQ8O0DwvNDgg5AU4bhMkJ9m_yQY9QODgwGzYz773ZsMHQHgODmQPp9m3u-S-M9-7Tm-ukvHu_MOnbNBLjjuL8eVmOflyNht9nA7byfl58vZlctCev79cjA83y-ntddKdZP0f05-v0_4gu_81O3uVdrrZ8WR1oA8O-FE9qApNJ0pYKxbVSnkbEGp_fXfiuCIcTeO1fCFShCiqhbhWDoTKK5VioPpRSVstFC5EEAvtsSQ-qQb1QtAgxNDqTKOhRi0tNDQaUis0mK4Qyw4Vf4sHSm6L2Yqlc90PbYOaJtdKL3j41GDUtohODJPYlFgWY7ZaKdaEyrmvVtQSk935Ynl5HEdl2bOs8Gj0L2I26MnEb9qAsNMAp7kM-si3GacbK77rusREqnvoUgOJLaeFZMNDlxEklpw6UmO1p0xOHWnOw7XOQ_e_MoeGVFJT_rBETCRSywwk5hqxlghhSCWX2EilC12_qY1UMllOunheq-W1_gA
