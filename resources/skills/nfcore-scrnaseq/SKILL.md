---
name: nfcore-scrnaseq
description: "用 scrnaseq 处理 10x/其他单细胞 FASTQ，校验 samplesheet、barcode 白名单与 aligner。"
license: Apache-2.0
compatibility: "Requires WSL2 or Linux with Java 17-26, Nextflow, nf-core tools, Docker/Apptainer. Nextflow, Java and containers are not bundled; run the detection step first."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: wsl-or-linux
    os: [linux, wsl2]
    gpu: false
    dependencies: ["Java 17-26", "Nextflow", "nf-core tools", "Docker/Apptainer"]
    inputs: ["FASTQ", "samplesheet.csv", "barcode/feature reference"]
    outputs: ["count matrix", "MultiQC", "pipeline info"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-scrnaseq"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/scrnaseq"
        url: "https://github.com/nf-core/scrnaseq"
        license: "MIT"
---

# nf-core/scrnaseq 路由

## 适用范围

用 scrnaseq 处理 10x/其他单细胞 FASTQ，校验 samplesheet、barcode 白名单与 aligner。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FASTQ；samplesheet.csv；barcode/feature reference |
| 输出 | count matrix；MultiQC；pipeline info |

## 工作流

1. 确认建库化学、barcode 长度与 aligner。
2. 校验 samplesheet 的 sample/lane/fastq 与参考。
3. 先跑 test profile，再切 star/alevin/kallisto。
4. 固定 reference 与 pipeline revision。
5. 把 matrix、barcodes、features 与 QC 一起归档。

## 可执行命令

```bash
nextflow run nf-core/scrnaseq -r 3.0.0 -profile test,docker --outdir test-scrnaseq
nextflow run nf-core/scrnaseq -r 3.0.0 -profile docker --input samplesheet.csv --aligner star --genome GRCh38 --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- barcode 白名单与建库匹配
- matrix 三件套完整
- doublet/empty droplet QC 已看

## 常见错误

- 不要用错 barcode 版本
- 不要把 raw matrix 直接当分析矩阵

## 上游与许可

- nf-core/scrnaseq: https://github.com/nf-core/scrnaseq (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
