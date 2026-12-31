---
name: faers-disproportionality
description: "从 FAERS/openFDA 构建药物-事件 2x2 表，计算 ROR/PRR/IC，处理重复报告与混杂，输出信号清单。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas, scipy, openfda API. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas", "scipy", "openfda API"]
    inputs: ["FAERS 季度数据/API 结果", "药物与事件 MedDRA PT", "去重规则"]
    outputs: ["2x2 表", "ROR/PRR/IC", "信号分级"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id faers-disproportionality"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "openFDA FAERS"
        url: "https://open.fda.gov/apis/drug/event/"
        license: "public-domain"
      - name: "MedDRA"
        url: "https://www.meddra.org/"
        license: "commercial"
---

# FAERS 不成比例分析

## 适用范围

从 FAERS/openFDA 构建药物-事件 2x2 表，计算 ROR/PRR/IC，处理重复报告与混杂，输出信号清单。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FAERS 季度数据/API 结果；药物与事件 MedDRA PT；去重规则 |
| 输出 | 2x2 表；ROR/PRR/IC；信号分级 |

## 工作流

1. 按报告版本去重，保留最新 follow-up。
2. 规范化药物名与事件 PT。
3. 构建药物-事件 2x2 表，计算 ROR、PRR 与 IC 及 CI。
4. 按报告数、时间窗与适应证做分层。
5. 把信号当假设，不当作因果结论。

## 可执行命令

```bash
python scripts/faers_pull.py --drug metformin --event lactic acidosis --out faers.json
python scripts/disproportionality.py --input faers.json --out signals.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 重复报告已去重
- 事件 PT 版本一致
- 信号阈值预先写定

## 常见错误

- 不要把自发报告率当成发病率
- 不要忽略适应证混杂与报告偏倚

## 上游与许可

- openFDA FAERS: https://open.fda.gov/apis/drug/event/ (public-domain)
- MedDRA: https://www.meddra.org/ (commercial)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
