---
name: adaptive-design-trial
description: "设计样本量重估、剂量选择、富集或无缝 II/III 期等适应性方案，控制操作偏倚与 I 类错误。"
license: Apache-2.0
compatibility: "Requires R>=4.3, rpact, gsDesign. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "rpact", "gsDesign"]
    inputs: ["试验阶段", "主要终点", "适应性类型", "模拟场景"]
    outputs: ["设计参数", "操作特征", "偏倚控制计划"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id adaptive-design-trial"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "FDA adaptive designs guidance"
        url: "https://www.fda.gov/regulatory-information/search-fda-guidance-documents"
        license: "public-domain"
      - name: "rpact"
        url: "https://github.com/rpact-com/rpact"
        license: "GPL-3.0"
---

# 适应性试验设计

## 适用范围

设计样本量重估、剂量选择、富集或无缝 II/III 期等适应性方案，控制操作偏倚与 I 类错误。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 试验阶段；主要终点；适应性类型；模拟场景 |
| 输出 | 设计参数；操作特征；偏倚控制计划 |

## 工作流

1. 先写清适应性决策规则与不适应性部分。
2. 用模拟评估 I 类错误、把握度与样本量分布。
3. 设计盲态/非盲态数据访问与防火墙。
4. 预定义停止/继续/富集标准。
5. 把执行细节写进 SAP 与 DSMB 章程。

## 可执行命令

```bash
Rscript scripts/adaptive_design.R --design design.yaml --scenarios scenarios.csv --out oc.csv
Rscript scripts/adaptive_simulate.R --design design.yaml --nsim 10000 --out sim.rds
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- I 类错误在模拟中受控
- 决策规则预先写定
- 非盲数据访问有防火墙

## 常见错误

- 不要事后改适应性规则
- 不要忽略样本量重估后的执行偏倚

## 上游与许可

- FDA adaptive designs guidance: https://www.fda.gov/regulatory-information/search-fda-guidance-documents (public-domain)
- rpact: https://github.com/rpact-com/rpact (GPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
