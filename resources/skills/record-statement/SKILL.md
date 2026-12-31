---
name: record-statement
description: "按 RECORD 清单报告数据来源、选择、编码、偏倚与可及性，把数据库研究写清楚。"
license: Apache-2.0
compatibility: "Requires RECORD checklist. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["RECORD checklist"]
    inputs: ["研究方案", "数据来源说明", "分析结果"]
    outputs: ["RECORD 对照表", "报告段落", "数据可及性声明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id record-statement"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "RECORD statement"
        url: "https://www.record-statement.org/"
        license: "CC-BY-4.0"
---

# RECORD 声明与观察性研究报告

## 适用范围

按 RECORD 清单报告数据来源、选择、编码、偏倚与可及性，把数据库研究写清楚。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究方案；数据来源说明；分析结果 |
| 输出 | RECORD 对照表；报告段落；数据可及性声明 |

## 工作流

1. 逐条对照 RECORD 清单，标记已覆盖、部分覆盖与不适用。
2. 写清数据来源、链接方法、编码算法与验证研究。
3. 报告纳入排除流程与未参与者特征。
4. 把残余偏倚与数据可及性写进限制。
5. 让未参与分析的人按清单复核。

## 可执行命令

```bash
python scripts/record_checklist.py --protocol protocol.md --out record.csv
python scripts/report_sections.py --record record.csv --out sections/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每条清单有页码或段落引用
- 数据可及性声明与许可一致
- 未覆盖项有理由

## 常见错误

- 不要用 STROBE 替代 RECORD
- 不要把数据库研究写成前瞻性队列

## 上游与许可

- RECORD statement: https://www.record-statement.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
