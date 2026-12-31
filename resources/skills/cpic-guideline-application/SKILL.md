---
name: cpic-guideline-application
description: "按基因-药物对查 CPIC 指南，提取表型、推荐等级、证据级别与可执行剂量建议，保留指南版本。"
license: Apache-2.0
compatibility: "Requires python>=3.10, requests, pandas. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "requests", "pandas"]
    inputs: ["基因/药物对", "diplotype 或表型", "CPIC 指南版本"]
    outputs: ["指南摘录", "推荐等级表", "版本与日期记录"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id cpic-guideline-application"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC"
        url: "https://cpicpgx.org/guidelines/"
        license: "CC-BY-4.0"
      - name: "cpic-data"
        url: "https://github.com/cpicpgx/cpic-data"
        license: "MIT"
---

# CPIC 指南查询与落地

## 适用范围

按基因-药物对查 CPIC 指南，提取表型、推荐等级、证据级别与可执行剂量建议，保留指南版本。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 基因/药物对；diplotype 或表型；CPIC 指南版本 |
| 输出 | 指南摘录；推荐等级表；版本与日期记录 |

## 工作流

1. 先确认基因、药物与可用的 CPIC 指南版本。
2. 把本地 diplotype 翻译成 CPIC 表型，不跨系统直接比较。
3. 逐条记录 recommendation、strength、evidence level 与适用人群。
4. 把推荐映射到本地处方集与可用剂量规格。
5. 在报告中注明指南版本与最后复核日期。

## 可执行命令

```bash
python scripts/cpic_lookup.py --gene CYP2C19 --drug clopidogrel --out cpic.json
python scripts/cpic_table.py --input cpic.json --out recommendations.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- diplotype 到表型翻译有来源
- 推荐等级与证据级别分开记录
- 指南版本日期可追溯

## 常见错误

- 不要把 CPIC 推荐当成本地处方决策的唯一依据
- 不要混用不同指南体系的表型命名

## 上游与许可

- CPIC: https://cpicpgx.org/guidelines/ (CC-BY-4.0)
- cpic-data: https://github.com/cpicpgx/cpic-data (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
