---
name: nfcore-oncoanalyser
description: "用 oncoanalyser 整合 WGS/WES/RNA 肿瘤分析，校验配对样本、参考与输出契约。"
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
    inputs: ["肿瘤/正常 FASTQ/BAM", "samplesheet.csv", "参考基因组"]
    outputs: ["somatic VCF", "CNV/fusion/表达", "MultiQC"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-oncoanalyser"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/oncoanalyser"
        url: "https://github.com/nf-core/oncoanalyser"
        license: "MIT"
---

# nf-core/oncoanalyser 路由

## 适用范围

用 oncoanalyser 整合 WGS/WES/RNA 肿瘤分析，校验配对样本、参考与输出契约。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 肿瘤/正常 FASTQ/BAM；samplesheet.csv；参考基因组 |
| 输出 | somatic VCF；CNV/fusion/表达；MultiQC |

## 工作流

1. 确认肿瘤/正常配对与测序类型。
2. 校验 samplesheet 与参考。
3. 先跑 test profile，再切全流程。
4. 固定 pipeline revision 与资源估算。
5. 检查 somatic 过滤、CNV 与融合输出。

## 可执行命令

```bash
nextflow run nf-core/oncoanalyser -r 2.0.0 -profile test,docker --outdir test-oncoanalyser
nextflow run nf-core/oncoanalyser -r 2.0.0 -profile docker --input samplesheet.csv --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 配对样本正确
- somatic VCF 有过滤
- 资源估算与实际相符

## 常见错误

- 不要用肿瘤-only 冒充配对分析
- 不要忽略 FFPE 伪影

## 上游与许可

- nf-core/oncoanalyser: https://github.com/nf-core/oncoanalyser (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
