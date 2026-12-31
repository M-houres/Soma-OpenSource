---
name: difference-in-differences
description: "用处理组/对照组的前后变化估计政策或干预效应，检查平行趋势并给出事件研究图。"
license: Apache-2.0
compatibility: "Requires R>=4.3, fixest, did. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "fixest", "did"]
    inputs: ["面板数据", "处理时点", "结果变量与协变量"]
    outputs: ["DID 估计", "平行趋势检验", "事件研究图"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id difference-in-differences"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "fixest"
        url: "https://cran.r-project.org/package=fixest"
        license: "GPL-3.0"
      - name: "did"
        url: "https://cran.r-project.org/package=did"
        license: "GPL-2.0"
---

# 双重差分（DID）与事件研究

## 适用范围

用处理组/对照组的前后变化估计政策或干预效应，检查平行趋势并给出事件研究图。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 面板数据；处理时点；结果变量与协变量 |
| 输出 | DID 估计；平行趋势检验；事件研究图 |

## 工作流

1. 确认处理时点在观测窗内，且对照组未受同一政策影响。
2. 画原始趋势图，不先跑回归。
3. 估计双向固定效应模型，聚类到处理单位。
4. 做事件研究，检查处理前系数是否接近 0。
5. 用置换检验或替代对照组做稳健性。

## 可执行命令

```bash
Rscript scripts/did.R --data panel.csv --y outcome --treat treat --time year --id id
Rscript scripts/event_study.R --data panel.csv --out event-study.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 处理前事件研究系数联合检验不显著
- 聚类层级与处理分配层级一致
- 面板无重复 id-time

## 常见错误

- 不要在有交错处理时直接用 TWFE 而不检查负权重
- 不要把平行趋势检验不显著当成证明

## 上游与许可

- fixest: https://cran.r-project.org/package=fixest (GPL-3.0)
- did: https://cran.r-project.org/package=did (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
