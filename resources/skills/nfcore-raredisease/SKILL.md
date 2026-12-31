---
name: nfcore-raredisease
description: "用 raredisease 做罕见病三联/家系分析，校验 pedigree、samplesheet、参考与注释。"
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
    inputs: ["FASTQ/BAM", "samplesheet.csv", "pedigree", "参考与注释"]
    outputs: ["VCF", "prioritized variants", "MultiQC"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-raredisease"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/raredisease"
        url: "https://github.com/nf-core/raredisease"
        license: "MIT"
---

# nf-core/raredisease 路由

## 适用范围

用 raredisease 做罕见病三联/家系分析，校验 pedigree、samplesheet、参考与注释。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FASTQ/BAM；samplesheet.csv；pedigree；参考与注释 |
| 输出 | VCF； prioritized variants；MultiQC |

## 工作流

1. 确认家系结构与受影响状态。
2. 校验 samplesheet 与 pedigree 的 sample id 一致。
3. 先跑 test profile，再选 variant caller 与注释。
4. 固定 genome、interval 与 annotation 版本。
5. 检查候选变异与家系共分离。

## 可执行命令

```bash
nextflow run nf-core/raredisease -r 2.1.0 -profile test,docker --outdir test-raredisease
nextflow run nf-core/raredisease -r 2.1.0 -profile docker --input samplesheet.csv --ped pedigree.ped --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- pedigree 与样本一致
- 候选变异有过滤依据
- 注释数据库版本固定

## 常见错误

- 不要把家系分析当单人分析
- 不要忽略近亲与群体频率

## 上游与许可

- nf-core/raredisease: https://github.com/nf-core/raredisease (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
