---
name: population-pk-pd
description: "用非线性混合效应模型估计群体 PK 参数、协变量效应与个体暴露，支持剂量模拟。"
license: Apache-2.0
compatibility: "Requires R>=4.3, nlmixr2, mrgsolve, xpose. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "nlmixr2", "mrgsolve", "xpose"]
    inputs: ["浓度-时间数据", "给药记录", "协变量", "模型结构"]
    outputs: ["参数估计", "拟合诊断", "模拟暴露"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id population-pk-pd"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nlmixr2"
        url: "https://github.com/nlmixr2/nlmixr2"
        license: "GPL-3.0"
      - name: "mrgsolve"
        url: "https://github.com/metrumresearchgroup/mrgsolve"
        license: "GPL-2.0"
---

# 群体 PK/PD 建模

## 适用范围

用非线性混合效应模型估计群体 PK 参数、协变量效应与个体暴露，支持剂量模拟。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 浓度-时间数据；给药记录；协变量；模型结构 |
| 输出 | 参数估计；拟合诊断；模拟暴露 |

## 工作流

1. 先做数据探索与可视化，确认给药/采样单位。
2. 从结构模型、误差模型与协变量模型逐步构建。
3. 用 bootstrap/VI 检查参数稳定性与收敛。
4. 做预测校正与个体暴露分布。
5. 用模拟评估剂量方案，不直接 extrapolate 到新人群。

## 可执行命令

```bash
Rscript scripts/pk_fit.R --data pk.csv --model model.R --out fit.rds
Rscript scripts/pk_simulate.R --fit fit.rds --regimen regimen.csv --out sim.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 单位与时间对齐
- 收敛诊断通过
- 预测校正图无明显系统偏差

## 常见错误

- 不要用少量个体拟合复杂协变量模型
- 不要忽略低于定量下限的数据

## 上游与许可

- nlmixr2: https://github.com/nlmixr2/nlmixr2 (GPL-3.0)
- mrgsolve: https://github.com/metrumresearchgroup/mrgsolve (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
