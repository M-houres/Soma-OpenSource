---
name: edger-limma-r
description: "用 edgeR/limma-voom 做 bulk 或芯片差异表达，处理 TMM 标准化、权重与对照定义。"
license: Apache-2.0
compatibility: "Requires R>=4.3, edgeR, limma. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "edgeR", "limma"]
    inputs: ["counts 或 logCPM", "sample metadata", "对照矩阵"]
    outputs: ["DGEList", "差异结果", "标准化因子", "诊断图"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id edger-limma-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "edgeR"
        url: "https://bioconductor.org/packages/edgeR/"
        license: "GPL-2.0"
      - name: "limma"
        url: "https://bioconductor.org/packages/limma/"
        license: "GPL-2.0"
---

# edgeR/limma 差异表达（R）

## 适用范围

用 edgeR/limma-voom 做 bulk 或芯片差异表达，处理 TMM 标准化、权重与对照定义。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | counts 或 logCPM；sample metadata；对照矩阵 |
| 输出 | DGEList；差异结果；标准化因子；诊断图 |

## 工作流

1. 先做 library size 与 MDS，检查批次。
2. 用 TMM 标准化并估计离散。
3. 按设计矩阵拟合，定义明确对照。
4. limma-voom 时检查 mean-variance 趋势。
5. 导出 topTable 与诊断图。

## 可执行命令

```bash
Rscript scripts/edger.R --counts counts.csv --metadata metadata.csv --design '~ group + batch' --out dge.rds
Rscript scripts/limma_voom.R --counts counts.csv --metadata metadata.csv --design '~ group + batch' --out fit.rds
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 对照定义明确
- 离散估计合理
- 标准化因子可追溯

## 常见错误

- 不要对已经 TPM 的数据再用 TMM
- 不要忽略 voom 权重诊断

## 上游与许可

- edgeR: https://bioconductor.org/packages/edgeR/ (GPL-2.0)
- limma: https://bioconductor.org/packages/limma/ (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
