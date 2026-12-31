---
name: grade-adolopment-living-review
description: "把现有指南适配到本地情境，建立证据更新监测与 living review 流程，记录改编理由。"
license: Apache-2.0
compatibility: "Requires GRADE-ADOLOPMENT, living review workflow. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["GRADE-ADOLOPMENT", "living review workflow"]
    inputs: ["源指南", "本地情境数据", "更新监测计划"]
    outputs: ["改编决策表", "本地指南", "更新日志"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id grade-adolopment-living-review"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "GRADE-ADOLOPMENT"
        url: "https://www.gradeworkinggroup.org/"
        license: "CC-BY-4.0"
      - name: "Cochrane Living Evidence"
        url: "https://www.cochranelibrary.com/"
        license: "CC-BY-NC-ND-4.0"
---

# GRADE-ADOLOPMENT 与 Living Review

## 适用范围

把现有指南适配到本地情境，建立证据更新监测与 living review 流程，记录改编理由。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 源指南；本地情境数据；更新监测计划 |
| 输出 | 改编决策表；本地指南；更新日志 |

## 工作流

1. 选择源指南并评估其质量与时效。
2. 逐条决定 adopt/adapt/exclude，记录理由。
3. 把本地资源、价值观与可行性纳入。
4. 建立证据监测频率与触发条件。
5. 发布后记录每次更新与撤稿。

## 可执行命令

```bash
python scripts/adolopment.py --guideline source.json --context local.json --out decisions.csv
python scripts/living_review.py --decisions decisions.csv --out update-plan.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每条改编有理由
- 本地情境数据有来源
- 更新触发条件明确

## 常见错误

- 不要直接照搬外地指南
- 不要在没有监测计划时称 living review

## 上游与许可

- GRADE-ADOLOPMENT: https://www.gradeworkinggroup.org/ (CC-BY-4.0)
- Cochrane Living Evidence: https://www.cochranelibrary.com/ (CC-BY-NC-ND-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
