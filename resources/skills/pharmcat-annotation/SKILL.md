---
name: pharmcat-annotation
description: "用 PharmCAT 从 VCF 提取 PGx 位点、判定 diplotype、输出表型与 CPIC 推荐，并检查位点覆盖与矛盾。"
license: Apache-2.0
compatibility: "Requires Java 17+, PharmCAT, bcftools. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: qc
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["Java 17+", "PharmCAT", "bcftools"]
    inputs: ["VCF/BCF", "参考基因组版本", "PharmCAT 版本"]
    outputs: ["PharmCAT JSON/HTML", "diplotype 表", "位点覆盖报告"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id pharmcat-annotation"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "PharmCAT"
        url: "https://github.com/PharmGKB/PharmCAT"
        license: "MPL-2.0"
---

# PharmCAT 基因型注释

## 适用范围

用 PharmCAT 从 VCF 提取 PGx 位点、判定 diplotype、输出表型与 CPIC 推荐，并检查位点覆盖与矛盾。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | VCF/BCF；参考基因组版本；PharmCAT 版本 |
| 输出 | PharmCAT JSON/HTML；diplotype 表；位点覆盖报告 |

## 工作流

1. 确认 VCF 参考版本、样本 ID 与 PGx 位点覆盖。
2. 用 PharmCAT 跑 named alleles 与 outside caller，保留原始输出。
3. 检查 diplotype 是否有矛盾或低覆盖位点。
4. 把表型映射到 CPIC 推荐，标注证据来源。
5. 对关键基因做正交方法复核。

## 可执行命令

```bash
java -jar pharmcat.jar -v input.vcf -o pharmcat-out/
python scripts/pharmcat_summary.py --input pharmcat-out/ --out pgx-summary.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 关键位点覆盖深度足够
- diplotype 与表型一致
- 矛盾位点已人工复核

## 常见错误

- 不要用低覆盖位点直接判定表型
- 不要把 PharmCAT 输出当临床报告直接发出

## 上游与许可

- PharmCAT: https://github.com/PharmGKB/PharmCAT (MPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
