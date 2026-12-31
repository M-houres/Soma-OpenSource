---
name: competing-risks
description: "在存在竞争事件时估计 cause-specific hazard 与 cumulative incidence function，避免把竞争事件当删失。"
license: Apache-2.0
compatibility: "Requires R>=4.3, survival, cmprsk, tidycmprsk. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "survival", "cmprsk", "tidycmprsk"]
    inputs: ["时间到事件数据", "事件类型", "协变量"]
    outputs: ["CIF 曲线", "cause-specific 与 Fine-Gray 模型", "竞争事件计数"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id competing-risks"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "survival"
        url: "https://github.com/therneau/survival"
        license: "GPL-2.0"
      - name: "cmprsk"
        url: "https://cran.r-project.org/package=cmprsk"
        license: "GPL-2.0"
---

# 竞争风险分析

## 适用范围

在存在竞争事件时估计 cause-specific hazard 与 cumulative incidence function，避免把竞争事件当删失。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 时间到事件数据；事件类型；协变量 |
| 输出 | CIF 曲线；cause-specific 与 Fine-Gray 模型；竞争事件计数 |

## 工作流

1. 先列全事件类型，明确哪个是主事件、哪些是竞争事件。
2. 估计 cause-specific hazard 与 CIF，两者回答的问题不同。
3. 报告每个时点的 CIF 与风险差，不只报 HR。
4. 检查竞争事件比例与随访完整性。
5. 做竞争事件定义变化的敏感性分析。

## 可执行命令

```bash
Rscript scripts/competing_risks.R --data followup.csv --time time --status status --covariates covariates.json
Rscript scripts/cif_plot.R --fit cr.rds --out cif.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 竞争事件没有被编码为删失
- CIF 在无穷远处趋于 1
- 每个事件类型有足够事件数

## 常见错误

- 不要用 1-KM 代替 CIF
- 不要把 Fine-Gray 系数解释成 cause-specific hazard

## 上游与许可

- survival: https://github.com/therneau/survival (GPL-2.0)
- cmprsk: https://cran.r-project.org/package=cmprsk (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
