---
name: nfcore-rnaseq
description: "检测 Nextflow/Java/容器环境，校验 samplesheet，用 test profile 跑通 nf-core/rnaseq，再切本地或远程执行。"
license: Apache-2.0
compatibility: "Requires WSL2 or Linux with Java 17-26, Nextflow 24+, nf-core tools, Docker/Apptainer 或远程调度器. Nextflow, Java and containers are not bundled; run the detection step first."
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
    dependencies: ["Java 17-26", "Nextflow 24+", "nf-core tools", "Docker/Apptainer 或远程调度器"]
    inputs: ["FASTQ 或 SRA accession", "samplesheet.csv", "参考基因组与注释"]
    outputs: ["gene counts", "MultiQC", "pipeline info/版本", "运行日志"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-rnaseq"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/rnaseq"
        url: "https://github.com/nf-core/rnaseq"
        license: "MIT"
---

# nf-core/rnaseq 路由

## 适用范围

检测 Nextflow/Java/容器环境，校验 samplesheet，用 test profile 跑通 nf-core/rnaseq，再切本地或远程执行。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FASTQ 或 SRA accession；samplesheet.csv；参考基因组与注释 |
| 输出 | gene counts；MultiQC；pipeline info/版本；运行日志 |

## 工作流

1. 先检测 java、nextflow、docker/apptainer 与网络，缺一不可直接开跑。
2. 用 nf-core samplesheet 校验 FASTQ 路径、strandedness 与重复样本。
3. 先跑 -profile test 验证环境，再换 -profile docker 或远程 profile。
4. 固定 pipeline revision 与参考基因组版本。
5. 把 counts、MultiQC 与 pipeline info 一起归档。

## 可执行命令

```bash
nextflow run nf-core/rnaseq -r 3.14.0 -profile test,docker --outdir test-rnaseq
nextflow run nf-core/rnaseq -r 3.14.0 -profile docker --input samplesheet.csv --genome GRCh38 --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- samplesheet 无重复样本
- test profile 成功
- pipeline revision 与参考版本已记录

## 常见错误

- 不要在没有 Java/容器时假装本地可跑
- 不要把 strandedness 猜错后继续解释 counts

## 上游与许可

- nf-core/rnaseq: https://github.com/nf-core/rnaseq (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
