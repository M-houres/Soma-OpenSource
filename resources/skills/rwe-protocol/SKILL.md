---
name: rwe-protocol
description: "把真实世界研究写成可执行的 protocol：问题、数据源、队列、estimand、分析计划与偏倚控制。"
license: Apache-2.0
compatibility: "Requires HARPER/RECORD 模板. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["HARPER/RECORD 模板"]
    inputs: ["研究问题", "数据源清单", "监管/伦理要求"]
    outputs: ["protocol.md", "统计分析计划", "预注册记录"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id rwe-protocol"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "HARPER"
        url: "https://www.harperframework.org/"
        license: "CC-BY-4.0"
      - name: "RECORD"
        url: "https://www.record-statement.org/"
        license: "CC-BY-4.0"
---

# RWE 研究方案与预注册

## 适用范围

把真实世界研究写成可执行的 protocol：问题、数据源、队列、estimand、分析计划与偏倚控制。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究问题；数据源清单；监管/伦理要求 |
| 输出 | protocol.md；统计分析计划；预注册记录 |

## 工作流

1. 用 PICO 写问题，再写 target estimand。
2. 列出数据源、可及性、时间窗与链接方法。
3. 预先指定队列、暴露、结局、协变量与敏感性分析。
4. 写清偏倚控制：confounding、selection、misclassification、immortal time。
5. 在分析前冻结版本并登记。

## 可执行命令

```bash
python scripts/rwe_protocol.py --template harper --out protocol.md
python scripts/sap_check.py --protocol protocol.md --out sap-checklist.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- estimand 与统计模型一致
- 所有敏感性分析预先写定
- 数据源许可与伦理审批已记录

## 常见错误

- 不要在看完结果后补主分析
- 不要把 protocol 写成综述

## 上游与许可

- HARPER: https://www.harperframework.org/ (CC-BY-4.0)
- RECORD: https://www.record-statement.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
