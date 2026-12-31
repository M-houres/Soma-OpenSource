---
name: ich-e9r1-estimand
description: "把试验问题写成 treatment、population、variable、intercurrent event 与 population-level summary 五要素，绑定统计方法。"
license: Apache-2.0
compatibility: "Requires ICH E9(R1) 文档. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["ICH E9(R1) 文档"]
    inputs: ["试验目标", "终点定义", "intercurrent event 清单"]
    outputs: ["estimand 表", "SAP 对应关系", "敏感性分析计划"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id ich-e9r1-estimand"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ICH E9(R1)"
        url: "https://www.ich.org/page/efficacy-guidelines"
        license: "public-domain"
---

# ICH E9(R1) estimand 定义

## 适用范围

把试验问题写成 treatment、population、variable、intercurrent event 与 population-level summary 五要素，绑定统计方法。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 试验目标；终点定义；intercurrent event 清单 |
| 输出 | estimand 表；SAP 对应关系；敏感性分析计划 |

## 工作流

1. 先写临床问题，不先写统计模型。
2. 逐项定义五要素，尤其 intercurrent event 的处理策略。
3. 为每个 estimand 指定主分析、敏感性分析与缺失处理。
4. 检查 estimand 与终点、样本量、分析集一致。
5. 在 protocol/SAP 中使用同一套术语。

## 可执行命令

```bash
python scripts/estimand.py --protocol protocol.md --out estimand.csv
python scripts/estimand_check.py --estimand estimand.csv --sap sap.md --out check.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 五要素完整
- intercurrent event 有策略
- 主分析与 estimand 一一对应

## 常见错误

- 不要用统计方法反推 estimand
- 不要让不同分析使用不同人群却不说明

## 上游与许可

- ICH E9(R1): https://www.ich.org/page/efficacy-guidelines (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
