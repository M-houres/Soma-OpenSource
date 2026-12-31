---
name: livertox-rucam
description: "结合 LiverTox 证据与 RUCAM 量表评估药物性肝损伤的可能性，列出替代病因与因果权重。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["用药史与时间线", "肝功能/胆红素/凝血", "病毒/自身免疫等替代病因"]
    outputs: ["RUCAM 评分", "因果分类", "替代病因清单"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id livertox-rucam"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "LiverTox"
        url: "https://www.ncbi.nlm.nih.gov/books/NBK547852/"
        license: "public-domain"
      - name: "RUCAM"
        url: "https://pubmed.ncbi.nlm.nih.gov/"
        license: "public-domain"
---

# 药物性肝损伤评估（LiverTox/RUCAM）

## 适用范围

结合 LiverTox 证据与 RUCAM 量表评估药物性肝损伤的可能性，列出替代病因与因果权重。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 用药史与时间线；肝功能/胆红素/凝血；病毒/自身免疫等替代病因 |
| 输出 | RUCAM 评分；因果分类；替代病因清单 |

## 工作流

1. 建立完整用药时间线与停药反应。
2. 排除病毒性肝炎、自身免疫、胆道梗阻等替代病因。
3. 按 RUCAM 七个维度逐项评分，保留依据。
4. 用 LiverTox 核对药物已知肝毒性模式。
5. 报告评分、分类与不确定性。

## 可执行命令

```bash
python scripts/rucam.py --case case.json --out rucam.csv
python scripts/livertox_lookup.py --drug isoniazid --out livertox.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 时间线完整
- 替代病因已排除
- 评分依据可复核

## 常见错误

- 不要把 RUCAM 高分当成确诊
- 不要忽略中草药与保健品

## 上游与许可

- LiverTox: https://www.ncbi.nlm.nih.gov/books/NBK547852/ (public-domain)
- RUCAM: https://pubmed.ncbi.nlm.nih.gov/ (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
