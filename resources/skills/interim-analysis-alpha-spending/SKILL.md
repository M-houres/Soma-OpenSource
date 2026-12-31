---
name: interim-analysis-alpha-spending
description: "设计期中分析时点、alpha spending 函数、停止边界与执行偏差容忍度，控制整体 I 类错误。"
license: Apache-2.0
compatibility: "Requires R>=4.3, gsDesign, rpact. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "gsDesign", "rpact"]
    inputs: ["样本量/事件数", "期中时点", "单/双侧检验", "停止规则"]
    outputs: ["alpha spending 曲线", "停止边界", "操作特征模拟"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id interim-analysis-alpha-spending"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "gsDesign"
        url: "https://github.com/keaven/gsDesign"
        license: "GPL-3.0"
      - name: "rpact"
        url: "https://github.com/rpact-com/rpact"
        license: "GPL-3.0"
---

# 期中分析与 alpha spending

## 适用范围

设计期中分析时点、alpha spending 函数、停止边界与执行偏差容忍度，控制整体 I 类错误。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 样本量/事件数；期中时点；单/双侧检验；停止规则 |
| 输出 | alpha spending 曲线；停止边界；操作特征模拟 |

## 工作流

1. 先确定期中分析次数与时点（信息比例）。
2. 选择 O'Brien-Fleming、Pocock 或自定义 spending。
3. 计算停止边界与名义 alpha。
4. 模拟无效/有效停止概率与样本量影响。
5. 把执行偏差与数据截止规则写进 DSMB 章程。

## 可执行命令

```bash
Rscript scripts/alpha_spending.R --k 3 --info 0.5,0.75,1 --spend of --out boundaries.csv
Rscript scripts/operating_characteristics.R --design design.rds --scenarios scenarios.csv --out oc.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 整体 alpha 受控
- 期中时点用信息比例定义
- 停止后样本量影响已评估

## 常见错误

- 不要用固定 0.05 做每次期中检验
- 不要在未揭盲前改 spending 函数

## 上游与许可

- gsDesign: https://github.com/keaven/gsDesign (GPL-3.0)
- rpact: https://github.com/rpact-com/rpact (GPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
