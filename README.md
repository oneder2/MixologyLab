# Mixology Bar · 3D 自由调酒实验室

[正式站](https://mixology-bar.pages.dev/) · [优化与验收计划](OPTIMIZATION.md)

从首页进入吧台，或从 33 款灵感酒谱中选一杯微调。选杯与纹样、选冰与醒冰、直调与摇和、装饰与拍摄共四步。点击调酒台上方的风味名称查看五维雷达、调酒师点评和用量。收藏画报有黑胶封面、拍立得和酒票三种样式。

进入装饰步骤后，可直接拖动杯上的水果、香草、签子、小伞和浮花。杯沿盐霜和糖霜保持整圈。拖动杯身可旋转，双指可缩放，松手后可以撤销单次摆放。

酒谱链接默认使用 `#r=`，兼容 `#recipe=MIX-...`、`?recipe=` 和旧版单文件酒谱码。分享的是已回杯的配方，雪克壶内尚未倒出的原料不计入分享码。酒名和署名会随链接传递，编码可读，请避免填写隐私信息。冰块稀释、苦精用量（每次模拟 1 滴，按 1 ml 计算）和酒精度均为游戏估算。

## 复刻度与原创配方

灵感酒谱有 32 款可评分的经典配方和 1 款自由创作。32 款经典酒的风味向量保留作资料，只有本店提供了具体用量、手法和出品标准的配方参与打分。复刻度衡量与这份酒谱的接近程度，不能判断个人口味。点击吧台上方的鉴定结果可以查看配方差异和改法。自由创作保留风味雷达和调酒师手记。

手机点「保存原图」后可长按图片，也可点「下载 PNG」。支持分享文件的浏览器会额外显示「系统分享」。能否直接存入相册取决于浏览器和系统权限。桌面端默认下载 PNG。

## 扫码复刻

三种画报都支持复刻二维码，点击「放大复刻码」可供另一台设备直接扫描。二维码使用 `#r=` 加压缩配方，保留分次倒酒、摇和批次、醒冰、装饰位置、拍摄角度和署名。装饰采用杯内相对坐标，每件移动过的装饰编码为 10 位角度和 8 位半径，旧配方沿用杯型默认位置。旧分享链接仍有效。过长的配方可直接复制链接。社交平台预览使用统一封面，浏览器在打开链接后读取个人配方。

## 镜头操作

拖动空白区域环视，拖动杯身转杯，双指或滚轮缩放。换杯时保留角度和距离，点击特写再切回全景会回到原来的距离。取景时可拖动或滚轮暂停旋转，点「看海报」查看现有画报，点「拍下此刻」使用当前视角。重拍会保留构图，微调会恢复调酒台的缩放。系统开启减少动态效果时会跳过镜头缓动并默认暂停赏杯旋转。

## 本地开发

使用 Node.js 22 和 npm，Vite 入口为 `index.html`。原始 `3d.html` 仅作参考。

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

## 目录

- `src/registry` 管理类型、原料、经典酒款、预设和鉴定规则。
- `src/engine` 负责无 DOM 和 Three.js 依赖的状态、动作历史、风味与配方编码。
- `src/renderer` 负责 WebGL 场景、液体、冰块、实时分辨率与拍摄。
- `src/audio` 通过 Web Audio 播放音效与音乐。倒酒采样来自 carroll27 的 [Water pouring into glass](https://freesound.org/people/carroll27/sounds/151895/)（[CC0](https://creativecommons.org/publicdomain/zero/1.0/)），裁剪、滤波和转码后保存在 `public/pour.mp3`。
- `src/poster` 生成 SVG 雷达图和高分辨率 PNG。
- `src/ui` 使用原生 CSS、状态订阅和浏览器分享 API。
- `public/models` 保存场景模型，参考图只保留在本地，克隆公开仓库后可直接使用现成模型构建。

## 渲染验收

视觉表现优先。以 `3677bb9` 的玻璃为参照，手机、桌面和海报使用同一套切面、双层法线、反射、色散与虹彩。实时渲染保持固定清晰度。优化优先消除重复计算、重复绘制和不必要的内存分配。

改动渲染后，用相同配方、视角和光照对照马天尼杯的放射状杯脚、高球杯的切面和古典杯的厚底。旋转时检查高光变化，起雾后检查前后杯壁与酒液颜色，再核对导出图片。

## Cloudflare Pages

已创建直传项目 `mixology-bar`，生产分支为 `main`。仅上传 `dist/`，无需 Git 仓库或服务端环境变量。用具备 Pages 权限的 Wrangler 账号执行以下命令。预览验收后再运行正式发布。

```sh
npm test && npm run build
npx wrangler@4.173.1 pages deploy dist --project-name mixology-bar --branch preview
node scripts/verify-deployment.mjs https://preview.mixology-bar.pages.dev/
```

```sh
npx wrangler@4.173.1 pages deploy dist --project-name mixology-bar --branch main
node scripts/verify-deployment.mjs
```

校验脚本会按字节比对构建目录与线上资源。回退时在 Cloudflare Pages 项目的 Deployments 中选择上一个已验证的生产版本并执行 Rollback。
