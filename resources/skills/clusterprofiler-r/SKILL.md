---
name: clusterprofiler-r
description: "用 clusterProfiler 做 GO/KEGG/Reactome 过表征与 GSEA，处理背景基因、物种注释与多重检验。"
license: Apache-2.0
compatibility: "Requires R>=4.3, clusterProfiler, org.Hs.eg.db, ReactomePA. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "clusterProfiler", "org.Hs.eg.db", "ReactomePA"]
    inputs: ["差异基因或 ranked list", "背景基因集", "物种/注释版本"]
    outputs: ["富集表", "气泡图/网络图", "GSEA 曲线"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id clusterprofiler-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "clusterProfiler"
        url: "https://github.com/YuLab-SMU/clusterProfiler"
        license: "Artistic-2.0"
---

# clusterProfiler 富集分析

## 适用范围

用 clusterProfiler 做 GO/KEGG/Reactome 过表征与 GSEA，处理背景基因、物种注释与多重检验。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 差异基因或 ranked list；背景基因集；物种/注释版本 |
| 输出 | 富集表；气泡图/网络图；GSEA 曲线 |

## 工作流

1. 先确定背景基因与 ID 类型。
2. ORA 与 GSEA 分开做，不混用输入。
3. 设置 p/q 阈值与最小基因集大小。
4. 检查冗余通路与驱动基因。
5. 报告注释版本与富集方法。

## 可执行命令

```bash
Rscript scripts/clusterprofiler_ora.R --genes deg.csv --background background.csv --out ora.csv
Rscript scripts/clusterprofiler_gsea.R --ranked ranked.csv --out gsea.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 背景基因集明确
- ID 映射无大量丢失
- 多重检验已校正

## 常见错误

- 不要用全基因组当背景而不说明
- 不要把富集结果当因果机制

## 上游与许可

- clusterProfiler: https://github.com/YuLab-SMU/clusterProfiler (Artistic-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
