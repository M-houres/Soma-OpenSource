---
name: nfcore-sarek
description: "用 sarek 跑 germline/somatic 变异检测，校验 samplesheet、对照配对、interval 与 annotator 配置。"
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
    inputs: ["FASTQ/BAM/CRAM", "samplesheet.csv", "参考基因组与 intervals"]
    outputs: ["VCF", "QC/MultiQC", "pipeline info"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-sarek"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/sarek"
        url: "https://github.com/nf-core/sarek"
        license: "MIT"
---

# nf-core/sarek 路由

## 适用范围

用 sarek 跑 germline/somatic 变异检测，校验 samplesheet、对照配对、interval 与 annotator 配置。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FASTQ/BAM/CRAM；samplesheet.csv；参考基因组与 intervals |
| 输出 | VCF；QC/MultiQC；pipeline info |

## 工作流

1. 确认分析类型：germline、somatic 或 tumor-only。
2. 校验 samplesheet 的 patient/sample/status/lane 与配对关系。
3. 先跑 test profile，再选 aligner、variant caller 与 annotation。
4. 固定 genome 与 intervals 版本。
5. 归档 VCF、QC 与软件版本。

## 可执行命令

```bash
nextflow run nf-core/sarek -r 3.5.0 -profile test,docker --outdir test-sarek
nextflow run nf-core/sarek -r 3.5.0 -profile docker --input samplesheet.csv --genome GRCh38 --tools haplotypecaller,vep --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- tumor/normal 配对正确
- intervals 与 genome 匹配
- VCF 有过滤与注释记录

## 常见错误

- 不要把 tumor-only 结果当 germline
- 不要混用不同 genome build 的 BAM/VCF

## 上游与许可

- nf-core/sarek: https://github.com/nf-core/sarek (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
