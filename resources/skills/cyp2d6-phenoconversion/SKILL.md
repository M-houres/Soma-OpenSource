---
name: cyp2d6-phenoconversion
description: "处理 CYP2D6 基因型、拷贝数、底物与强抑制剂导致的 phenoconversion，避免只看基因型。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["CYP2D6 diplotype/CNV", "合并用药", "表型转换规则"]
    outputs: ["校正后表型", "药物相互作用清单", "解释说明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id cyp2d6-phenoconversion"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC CYP2D6"
        url: "https://cpicpgx.org/genes-drugs/"
        license: "CC-BY-4.0"
      - name: "PharmGKB"
        url: "https://www.pharmgkb.org/"
        license: "CC-BY-SA-4.0"
---

# CYP2D6 表型转换与药物抑制

## 适用范围

处理 CYP2D6 基因型、拷贝数、底物与强抑制剂导致的 phenoconversion，避免只看基因型。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | CYP2D6 diplotype/CNV；合并用药；表型转换规则 |
| 输出 | 校正后表型；药物相互作用清单；解释说明 |

## 工作流

1. 先确定 CYP2D6 拷贝数与 star allele 判定。
2. 列出强/中抑制剂与底物，标注起止时间。
3. 按本地规则做 phenoconversion，记录规则来源。
4. 把校正后表型用于药物选择或剂量讨论。
5. 在报告中同时给出基因型表型与校正表型。

## 可执行命令

```bash
python scripts/cyp2d6_phenoconvert.py --diplotype '*1/*4' --cnv 2 --meds meds.csv --out phenotype.csv
python scripts/ddi_table.py --meds meds.csv --out ddi.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- CNV 与 diplotype 不矛盾
- 抑制剂强度有来源
- 校正表型与用药时间窗匹配

## 常见错误

- 不要忽略停药后的酶活性恢复时间
- 不要把弱抑制剂按强抑制剂处理

## 上游与许可

- CPIC CYP2D6: https://cpicpgx.org/genes-drugs/ (CC-BY-4.0)
- PharmGKB: https://www.pharmgkb.org/ (CC-BY-SA-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
