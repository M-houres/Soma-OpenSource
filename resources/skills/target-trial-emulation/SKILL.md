---
name: target-trial-emulation
description: "把观察性数据映射成目标试验的 eligibility、treatment、assignment、follow-up 与 estimand，处理换药与延迟入组。"
license: Apache-2.0
compatibility: "Requires R>=4.3, TrialEmulation, survival. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "TrialEmulation", "survival"]
    inputs: ["纵向暴露/结局数据", "目标试验协议", "时间零点定义"]
    outputs: ["克隆-删失数据集", "IPTW 权重", "目标试验效应估计"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id target-trial-emulation"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "TrialEmulation"
        url: "https://github.com/CausalInference/TrialEmulation"
        license: "Apache-2.0"
---

# 目标试验模拟（TTE）

## 适用范围

把观察性数据映射成目标试验的 eligibility、treatment、assignment、follow-up 与 estimand，处理换药与延迟入组。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 纵向暴露/结局数据；目标试验协议；时间零点定义 |
| 输出 | 克隆-删失数据集；IPTW 权重；目标试验效应估计 |

## 工作流

1. 先写目标试验协议：人群、治疗策略、分配、时间零点、结局、随访与 estimand。
2. 把每位患者克隆到所有策略，按实际治疗与换药规则删失。
3. 用时间变化的 IPTW 处理删失与治疗转换。
4. 报告累积 Incidence 与风险差/风险比，并做意图治疗与符合方案两种估计。
5. 用阴性对照与敏感性分析检查偏离。

## 可执行命令

```bash
Rscript scripts/tte.R --data cohort.csv --protocol protocol.yml --out tte/
Rscript scripts/tte_plot.R --input tte/ --out cumulative-incidence.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 时间零点在暴露开始前定义
- 克隆后每行有明确的策略标签
- 删失权重无极端值

## 常见错误

- 不要在暴露后选协变量
- 不要把符合方案效应冒充 ITT

## 上游与许可

- TrialEmulation: https://github.com/CausalInference/TrialEmulation (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
