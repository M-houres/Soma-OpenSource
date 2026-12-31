---
name: pharmgkb-clinpgx-evidence
description: "检索 PharmGKB/ClinPGx 的基因-药物证据、临床注释与指南，区分证据等级并保留访问日期。"
license: Apache-2.0
compatibility: "Requires python>=3.10, requests, pandas. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "requests", "pandas"]
    inputs: ["基因/药物/表型关键词", "证据等级过滤", "API key（若需要）"]
    outputs: ["证据表", "临床注释摘录", "检索日志"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id pharmgkb-clinpgx-evidence"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "PharmGKB"
        url: "https://www.pharmgkb.org/"
        license: "CC-BY-SA-4.0"
      - name: "ClinPGx"
        url: "https://www.clinpgx.org/"
        license: "CC-BY-SA-4.0"
---

# PharmGKB/ClinPGx 证据检索

## 适用范围

检索 PharmGKB/ClinPGx 的基因-药物证据、临床注释与指南，区分证据等级并保留访问日期。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 基因/药物/表型关键词；证据等级过滤；API key（若需要） |
| 输出 | 证据表；临床注释摘录；检索日志 |

## 工作流

1. 把问题拆成基因、药物、表型与人群四个检索词。
2. 检索 clinical annotation、guideline、drug label 与 pathway。
3. 记录证据等级、来源、最后更新日期与 PMID。
4. 把高等级证据与低等级机制证据分开呈现。
5. 在输出中保留检索式与访问日期。

## 可执行命令

```bash
python scripts/pharmgkb_search.py --gene CYP2C9 --drug warfarin --out evidence.csv
python scripts/evidence_table.py --input evidence.csv --out evidence.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每条证据有来源与日期
- 证据等级不被夸大
- 重复条目按 PMID 去重

## 常见错误

- 不要把机制研究当成临床推荐
- 不要忽略 PharmGKB 的许可与署名要求

## 上游与许可

- PharmGKB: https://www.pharmgkb.org/ (CC-BY-SA-4.0)
- ClinPGx: https://www.clinpgx.org/ (CC-BY-SA-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
