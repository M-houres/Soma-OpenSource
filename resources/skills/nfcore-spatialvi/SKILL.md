---
name: nfcore-spatialvi
description: "用 spatialvi 处理 Visium 空间转录组，校验 samplesheet、图像与 spaceranger 参考。"
license: Apache-2.0
compatibility: "Requires WSL2 or Linux with Java 17-26, Nextflow, nf-core tools, Docker/Apptainer, Space Ranger（按 license）. Nextflow, Java and containers are not bundled; run the detection step first."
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
    dependencies: ["Java 17-26", "Nextflow", "nf-core tools", "Docker/Apptainer", "Space Ranger（按 license）"]
    inputs: ["FASTQ", "samplesheet.csv", "H&E 图像", "参考转录组"]
    outputs: ["spaceranger 输出", "空间矩阵", "MultiQC"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nfcore-spatialvi"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nf-core/spatialvi"
        url: "https://github.com/nf-core/spatialvi"
        license: "MIT"
---

# nf-core/spatialvi 路由

## 适用范围

用 spatialvi 处理 Visium 空间转录组，校验 samplesheet、图像与 spaceranger 参考。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FASTQ；samplesheet.csv；H&E 图像；参考转录组 |
| 输出 | spaceranger 输出；空间矩阵；MultiQC |

## 工作流

1. 确认 Visium 版本、图像与载玻片布局。
2. 校验 samplesheet 的 sample/image/position。
3. 先跑 test profile，再切 spaceranger。
4. 固定参考与 pipeline revision。
5. 检查空间坐标与组织覆盖。

## 可执行命令

```bash
nextflow run nf-core/spatialvi -r 1.0.0 -profile test,docker --outdir test-spatialvi
nextflow run nf-core/spatialvi -r 1.0.0 -profile docker --input samplesheet.csv --outdir results
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 图像与载玻片匹配
- 空间坐标未翻转
- 组织覆盖比例合理

## 常见错误

- 不要忽略 Space Ranger 许可
- 不要把低组织覆盖切片当成功

## 上游与许可

- nf-core/spatialvi: https://github.com/nf-core/spatialvi (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
