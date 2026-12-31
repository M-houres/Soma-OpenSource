---
name: survival-r
description: "用 survival 做 KM、Cox、时间依赖协变量与比例风险检验，报告绝对风险与校准。"
license: Apache-2.0
compatibility: "Requires R>=4.3, survival, survminer. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "survival", "survminer"]
    inputs: ["时间到事件数据", "协变量", "截断/分层因素"]
    outputs: ["KM 曲线", "Cox 模型", "PH 检验", "风险表"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id survival-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "survival"
        url: "https://github.com/therneau/survival"
        license: "GPL-2.0"
---

# survival 生存分析（R）

## 适用范围

用 survival 做 KM、Cox、时间依赖协变量与比例风险检验，报告绝对风险与校准。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 时间到事件数据；协变量；截断/分层因素 |
| 输出 | KM 曲线；Cox 模型；PH 检验；风险表 |

## 工作流

1. 先检查时间、事件编码与随访完整性。
2. 画 KM 与风险表，不只看 log-rank。
3. 拟合 Cox，检查 PH 假设与线性。
4. 报告 HR、绝对风险差与校准。
5. 做分层/时间依赖/敏感性分析。

## 可执行命令

```bash
Rscript scripts/survival_km.R --data followup.csv --time time --event event --group group --out km.png
Rscript scripts/cox.R --data followup.csv --time time --event event --covariates covariates.json --out cox.rds
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 事件编码正确
- PH 假设已检验
- 风险表与随访时间一致

## 常见错误

- 不要忽略竞争风险
- 不要把 HR 当绝对风险

## 上游与许可

- survival: https://github.com/therneau/survival (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
