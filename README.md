# Bela Music Gallery — 2026 3D CD 年度音乐画廊

一个基于 **Three.js + WebGL Shader + Web Audio API** 打造的浏览器端 3D 交互式 CD 收藏与年度 12 个月音乐回忆播放器。

## 核心特性

- **真实感 3D 透明亚克力 CD 盒**：程序化构建标准比例 CD 盒、斜切倒角、铰链转轴、四缺口内托盘、中心花瓣卡扣与做旧纸质侧脊。
- **自定义 WebGL 彩虹衍射着色器**：翻转光盘背面时，随视角流动呈现真实激光彩虹干涉效果。
- **开盒自动旋转播歌 & 左页回忆小卡**：合盖时保持全透明露盘；掀盖 180° 时左页渐显复古印刷风月度记忆卡，光盘平滑加速旋转并淡入音乐（支持 Web Audio 合成与自定义 MP3/WAV/M4A 副歌起播）。
- **4 种空间阵型 & 3 套 3D 听歌环境**：支持 `Skewed`、`Wave`、`Shelf`、`Arc` 丝滑切换，以及「暖光唱片桌」「银灰展厅」「深夜黑胶房」三套实时光照环境。
- **2026 年度 12 月巡演 & 实时定制抽屉**：支持一键从 1 月到 12 月自动巡演，并可在侧边抽屉逐月编辑歌名、歌手、金句、循环次数、替换封面/音频及导入导出 JSON。

## 本地运行

```bash
npm install
npm run dev
```

## 生产构建

```bash
npm run build
npm run preview
```

## 在线预览

已通过 GitHub Actions 自动部署至 GitHub Pages：
- https://belalee-ai.github.io/bela-music-gallery/
