---
name: complexheatmap-r
description: "用 ComplexHeatmap 做可复现的聚类热图、注释条、行/列拆分与显著性标记，避免视觉误导。"
license: Apache-2.0
compatibility: "Requires R>=4.3, ComplexHeatmap, circlize. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "ComplexHeatmap", "circlize"]
    inputs: ["标准化表达矩阵", "样本/基因注释", "差异结果"]
    outputs: ["热图 PDF/PNG", "聚类参数", "图注"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id complexheatmap-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ComplexHeatmap"
        url: "https://github.com/jokergoo/ComplexHeatmap"
        license: "MIT"
---

# ComplexHeatmap 表达热图

## 适用范围

用 ComplexHeatmap 做可复现的聚类热图、注释条、行/列拆分与显著性标记，避免视觉误导。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 标准化表达矩阵；样本/基因注释；差异结果 |
| 输出 | 热图 PDF/PNG；聚类参数；图注 |

## 工作流

1. 先确定矩阵是否已标准化，避免重复缩放。
2. 按样本注释分组，保留缺失与批次信息。
3. 设置聚类距离/方法并固定 seed。
4. 用行/列拆分展示亚群，不隐藏离群样本。
5. 输出矢量图与图注。

## 可执行命令

```bash
Rscript scripts/complexheatmap.R --matrix expr.csv --annotation samples.csv --out heatmap.pdf
Rscript scripts/heatmap_qc.R --matrix expr.csv --out matrix-qc.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 矩阵标准化状态明确
- 聚类参数与 seed 记录
- 图注说明缩放与缺失

## 常见错误

- 不要对行和列同时 z-score 却不说明
- 不要用热图代替统计检验

## 上游与许可

- ComplexHeatmap: https://github.com/jokergoo/ComplexHeatmap (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
