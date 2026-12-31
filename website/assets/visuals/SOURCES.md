# Soma 官网视觉素材来源

站内视觉分三类：Soma 1.6.x 的真实产品截图、用户提供的生成素材，以及公开图库素材。产品截图用于说明界面与流程；生成素材和公开图库只用于氛围与识别，不模拟产品 UI。
所有图片都经过等比缩放与 WebP 压缩，未改变画面内容。

## 真实产品截图

由 `e2e/soma-website-screenshot-capture.spec.ts` 从本地 Soma 1.6.x Electron 构建中直接截取。截图使用中文、浅色主题、未登录的干净资料，不含账号、本机路径或研究数据。原始 1800x1125 PNG 保存在 `assets/screenshots/_source/`，官网发布 1440x900 PNG 与 1440/720 WebP。

| 站内文件 | 产品界面 | 使用位置 |
| --- | --- | --- |
| `new-research.png` | 新建研究 | 首页主视觉 |
| `skills.png` | 科研技能库 | 首页与技能市场 |
| `specialists.png` | 科研专家库 | 首页与专家市场 |
| `databases.png` | 科研数据库 | 首页与数据连接 |

产品截图不是 HTML 重绘或合成图。界面中的产品名称、数量与安装状态以当前 1.6.x 桌面端为准。

## 用户提供的生成素材

由用户使用图像生成模型制作，2026-10-30 交付。统一为青蓝与珊瑚粉的玻璃质感科研视觉。

| 站内文件 | 原始文件 | 使用位置 |
| --- | --- | --- |
| `protein-dna.webp` | `protein-dna.png` | 关于页主视觉 |
| `cell-organoid.webp` | `cell-organoid.png` | 保留备用，当前公开页面未使用 |
| `dna-origami-lattice.webp` | `dna-origami-lattice.png` | 保留备用，当前公开页面未使用 |
| `molecule-isolated.webp` | `molecule-isolated.png` | 保留备用，当前公开页面未使用 |
| `membrane-receptor.webp` | `membrane-receptor.png` | 保留备用，当前公开页面未使用 |
| `antibody-receptor.webp` | `antibody-receptor.png` | 保留备用，当前公开页面未使用 |
| `neural-branch.webp` | `neural-branch.png` | 保留备用，当前公开页面未使用 |
| `molecular-motor.webp` | `molecular-motor.png` | 保留备用，当前公开页面未使用 |
| `protein-crystal.webp` | `protein-crystal.png` | 保留备用，当前公开页面未使用 |
| `cell-droplet.webp` | `cell-droplet.png` | 保留备用，当前公开页面未使用 |
| `microfluidic-channel.webp` | `microfluidic-channel.png` | 保留备用，当前公开页面未使用 |

原始 PNG 保存在 `.artifacts/user-generated/20261030`。

## 公开图库素材

以下图片下载自 Pexels，下载日期：2026-10-30。

| 站内文件 | 原始文件 | 作者 / 来源 | 原始页面 |
| --- | --- | --- | --- |
| `glass-dataflow.webp` | `glass-dataflow.png` | Google DeepMind / Pexels | 社交分享预览图（og:image）；[原始页面](https://www.pexels.com/photo/an-artist-s-illustration-of-artificial-intelligence-ai-this-image-was-inspired-by-neural-networks-used-in-deep-learning-it-was-created-by-novoto-studio-as-part-of-the-visualising-ai-pr-17483874/) |
| `neural-coral.webp` | `neural-coral.png` | Google DeepMind / Pexels | 保留备用；案例商店默认隐藏，当前公开页面未使用 |
| `cell-neural.webp` | `cell-neural.jpg` | Google DeepMind / Pexels | 保留备用，当前公开页面未使用 |
| `molecule-chain.webp` | `molecule-chain.png` | Santhosh Kanthala / Pexels | 保留备用，当前公开页面未使用 |
| `capsule-molecule.webp` | `capsule-molecule.png` | Santhosh Kanthala / Pexels | 保留备用，当前公开页面未使用 |

## License

Pexels License: https://www.pexels.com/license/

Pexels 授权允许免费使用和修改，不要求署名；本文件保留署名与原始链接，便于后续审计与替换。
请勿把图片中的画面当作真实实验数据、医学影像或研究结论。官网叙述以产品真实能力和可复核记录为准。
