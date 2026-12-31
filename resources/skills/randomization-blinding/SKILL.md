---
name: randomization-blinding
description: "选择随机化方法、区组、分层因素与盲法层级，生成可审计的分配序列与揭盲记录。"
license: Apache-2.0
compatibility: "Requires R>=4.3, blockrand, randomizr. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: qc
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "blockrand", "randomizr"]
    inputs: ["样本量", "分层因素", "分配比例"]
    outputs: ["分配序列", "随机化日志", "盲法计划"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id randomization-blinding"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "SPIRIT"
        url: "https://www.spirit-statement.org/"
        license: "CC-BY-4.0"
      - name: "randomizr"
        url: "https://github.com/DeclareDesign/randomizr"
        license: "MIT"
---

# 随机化与盲法设计

## 适用范围

选择随机化方法、区组、分层因素与盲法层级，生成可审计的分配序列与揭盲记录。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 样本量；分层因素；分配比例 |
| 输出 | 分配序列；随机化日志；盲法计划 |

## 工作流

1. 先确定分配比例、区组长度与分层因素。
2. 用可复现种子生成分配序列，保存种子与脚本。
3. 把序列交给独立方保管，研究者不可见。
4. 设计盲法层级：参与者、实施者、评估者、统计者。
5. 记录每次揭盲原因与时间。

## 可执行命令

```bash
Rscript scripts/randomize.R --n 240 --ratio 1:1 --strata site,stage --seed 20261114 --out allocation.csv
Rscript scripts/blinding_plan.R --allocation allocation.csv --out blinding.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 分配序列不可预测
- 分层因素在组间平衡
- 揭盲记录完整

## 常见错误

- 不要用日期/病历号做分配
- 不要忽略区组长度泄露

## 上游与许可

- SPIRIT: https://www.spirit-statement.org/ (CC-BY-4.0)
- randomizr: https://github.com/DeclareDesign/randomizr (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
