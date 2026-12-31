---
name: wsi-tile-qc
description: "对 WSI 做组织检测、tile 提取、模糊/血迹/折叠过滤与染色质量评估，输出可追溯 tile 清单。"
license: Apache-2.0
compatibility: "Requires python>=3.10, openslide-python, histolab（可选）, numpy. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: qc
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "openslide-python", "histolab（可选）", "numpy"]
    inputs: ["WSI（SVS/NDPI/TIFF）", "tile 大小与倍率", "组织阈值"]
    outputs: ["tile 清单", "质控图", "排除原因统计"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id wsi-tile-qc"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "OpenSlide"
        url: "https://github.com/openslide/openslide"
        license: "LGPL-2.1"
      - name: "PathML"
        url: "https://github.com/Dana-Farber-AIOS/pathml"
        license: "GPL-2.0"
---

# 全切片图像 tile 质控

## 适用范围

对 WSI 做组织检测、tile 提取、模糊/血迹/折叠过滤与染色质量评估，输出可追溯 tile 清单。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | WSI（SVS/NDPI/TIFF）；tile 大小与倍率；组织阈值 |
| 输出 | tile 清单；质控图；排除原因统计 |

## 工作流

1. 先读 level 0 尺寸、MPP 与色彩配置。
2. 用组织掩膜排除背景，再切 tile。
3. 计算模糊、饱和度、组织比例与折叠指标。
4. 按阈值过滤并保留排除原因。
5. 抽样人工复核 tile 质量。

## 可执行命令

```bash
python scripts/wsi_tiles.py --slide slide.svs --tile 256 --out tiles/
python scripts/tile_qc.py --tiles tiles/ --out qc.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- MPP 与倍率记录
- tile 不跨组织边界
- 排除原因可追溯

## 常见错误

- 不要用固定像素阈值跨扫描仪套用
- 不要忽略 pen marking 与气泡

## 上游与许可

- OpenSlide: https://github.com/openslide/openslide (LGPL-2.1)
- PathML: https://github.com/Dana-Farber-AIOS/pathml (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
