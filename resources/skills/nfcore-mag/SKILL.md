---
name: nfcore-mag
description: "用 mag 做宏基因组组装、分箱与分类，校验 samplesheet、宿主过滤与 bin QC。"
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
    inputs: ["FASTQ", "samplesheet.csv", "宿主参考（可选）"]
    outputs: ["contigs", "MAG bins", "分类/QC", "MultiQC"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-mag"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/mag"
        url: "https://github.com/nf-core/mag"
        license: "MIT"
---

# nf-core/mag 路由

## 适用范围

用 mag 做宏基因组组装、分箱与分类，校验 samplesheet、宿主过滤与 bin QC。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FASTQ；samplesheet.csv；宿主参考（可选） |
| 输出 | contigs；MAG bins；分类/QC；MultiQC |

## 工作流

1. 确认测序类型、宿主与预期复杂度。
2. 校验 samplesheet 与 reads 配对。
3. 先跑 test profile，再选 assembler/binner。
4. 固定数据库版本与 pipeline revision。
5. 检查 bin 完整度/污染与分类一致性。

## 可执行命令

```bash
nextflow run nf-core/mag -r 3.2.0 -profile test,docker --outdir test-mag
nextflow run nf-core/mag -r 3.2.0 -profile docker --input samplesheet.csv --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 宿主过滤是否启用有记录
- bin QC 达阈值
- 数据库版本固定

## 常见错误

- 不要忽略低生物量污染
- 不要把 bin 当纯培养基因组

## 上游与许可

- nf-core/mag: https://github.com/nf-core/mag (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
