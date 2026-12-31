---
name: deseq2-r
description: "用 DESeq2 做 bulk RNA-seq 差异表达，处理设计矩阵、离散估计、LFC 收缩与结果导出。"
license: Apache-2.0
compatibility: "Requires R>=4.3, DESeq2, apeglm, tximeta. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "DESeq2", "apeglm", "tximeta"]
    inputs: ["gene counts", "sample metadata", "设计公式"]
    outputs: ["DESeqDataSet", "差异结果表", "标准化 counts", "QC 图"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id deseq2-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "DESeq2"
        url: "https://bioconductor.org/packages/DESeq2/"
        license: "LGPL-3.0"
---

# DESeq2 差异表达（R）

## 适用范围

用 DESeq2 做 bulk RNA-seq 差异表达，处理设计矩阵、离散估计、LFC 收缩与结果导出。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | gene counts；sample metadata；设计公式 |
| 输出 | DESeqDataSet；差异结果表；标准化 counts；QC 图 |

## 工作流

1. 先做 counts QC 与样本聚类，确认离群样本。
2. 设计公式只放生物学相关变量与已知批次。
3. 跑 DESeq，检查离散估计与 size factor。
4. 用 apeglm 收缩 LFC，导出 shrunken 结果。
5. 做独立过滤与富集前的基因集检查。

## 可执行命令

```bash
Rscript scripts/deseq2.R --counts counts.csv --metadata metadata.csv --design '~ condition + batch' --out dds.rds
Rscript scripts/deseq2_results.R --dds dds.rds --contrast condition_treated_vs_control --out results.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 设计矩阵满秩
- size factor 无极端值
- 结果表含 baseMean/log2FC/lfcSE/padj

## 常见错误

- 不要把技术重复当生物学重复
- 不要用未收缩 LFC 做排序展示

## 上游与许可

- DESeq2: https://bioconductor.org/packages/DESeq2/ (LGPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
