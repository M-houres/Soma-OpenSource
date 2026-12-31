---
name: nfcore-quantms
description: "用 quantms 处理 DDA/DIA 质谱数据，校验 samplesheet、FASTA、实验设计与定量方法。"
license: Apache-2.0
compatibility: "Requires WSL2 or Linux with Java 17-26, Nextflow, nf-core tools, Docker/Apptainer, ThermoRawFileParser（可选）. Nextflow, Java and containers are not bundled; run the detection step first."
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
    dependencies: ["Java 17-26", "Nextflow", "nf-core tools", "Docker/Apptainer", "ThermoRawFileParser（可选）"]
    inputs: ["mzML/raw", "samplesheet.csv", "FASTA", "实验设计"]
    outputs: ["protein/peptide 定量", "MultiQC", "pipeline info"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-quantms"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/quantms"
        url: "https://github.com/nf-core/quantms"
        license: "MIT"
---

# nf-core/quantms 路由

## 适用范围

用 quantms 处理 DDA/DIA 质谱数据，校验 samplesheet、FASTA、实验设计与定量方法。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | mzML/raw；samplesheet.csv；FASTA；实验设计 |
| 输出 | protein/peptide 定量；MultiQC；pipeline info |

## 工作流

1. 确认 DDA/DIA、标记/无标记与搜索酶。
2. 校验 samplesheet 的 raw 文件、样本组与 FASTA。
3. 先跑 test profile，再选 comet/msgf/searchengine。
4. 固定 FDR、定量方法与 pipeline revision。
5. 归档蛋白/肽段定量与 QC。

## 可执行命令

```bash
nextflow run nf-core/quantms -r 1.3.0 -profile test,docker --outdir test-quantms
nextflow run nf-core/quantms -r 1.3.0 -profile docker --input samplesheet.csv --database fasta.db --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- FASTA 与物种匹配
- FDR 阈值明确
- 样本组与实验设计一致

## 常见错误

- 不要混用 DDA/DIA 的定量假设
- 不要忽略批次与上样量差异

## 上游与许可

- nf-core/quantms: https://github.com/nf-core/quantms (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
