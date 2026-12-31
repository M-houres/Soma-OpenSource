---
name: consort-spirit-reporting
description: "按 CONSORT 2010/SPIRIT 2013 清单核对试验方案与报告，覆盖流程图、盲法、样本量、结局与偏差。"
license: Apache-2.0
compatibility: "Requires CONSORT/SPIRIT checklist. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["CONSORT/SPIRIT checklist"]
    inputs: ["protocol", "manuscript", "流程图"]
    outputs: ["清单对照表", "缺项清单", "修订建议"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id consort-spirit-reporting"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CONSORT"
        url: "https://www.consort-statement.org/"
        license: "CC-BY-4.0"
      - name: "SPIRIT"
        url: "https://www.spirit-statement.org/"
        license: "CC-BY-4.0"
---

# CONSORT/SPIRIT 报告核对

## 适用范围

按 CONSORT 2010/SPIRIT 2013 清单核对试验方案与报告，覆盖流程图、盲法、样本量、结局与偏差。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | protocol；manuscript；流程图 |
| 输出 | 清单对照表；缺项清单；修订建议 |

## 工作流

1. 按清单逐项标记页码/段落。
2. 检查流程图人数与各分析集一致。
3. 核对主要/次要终点、盲法与样本量。
4. 把未报告项与不适用项分开。
5. 由未参与写作的人复核。

## 可执行命令

```bash
python scripts/consort_check.py --manuscript manuscript.docx --out consort.csv
python scripts/spirit_check.py --protocol protocol.docx --out spirit.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 流程图人数可对账
- 主要终点与 protocol 一致
- 缺项有解释

## 常见错误

- 不要只贴清单不标页码
- 不要用 CONSORT 替代特定设计指南

## 上游与许可

- CONSORT: https://www.consort-statement.org/ (CC-BY-4.0)
- SPIRIT: https://www.spirit-statement.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
