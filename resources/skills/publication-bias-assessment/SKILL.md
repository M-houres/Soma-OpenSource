---
name: publication-bias-assessment
description: "用漏斗图、Egger/ Harbord、trim-and-fill 与试验注册比对评估发表偏倚，解释局限性。"
license: Apache-2.0
compatibility: "Requires R>=4.3, metafor, meta. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "metafor", "meta"]
    inputs: ["研究级效应与标准误", "检索与筛选记录", "试验注册记录"]
    outputs: ["漏斗图", "Egger/Harbord 检验", "trim-and-fill 结果"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id publication-bias-assessment"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "metafor"
        url: "https://github.com/wviechtb/metafor"
        license: "GPL-2.0"
      - name: "Cochrane Handbook"
        url: "https://training.cochrane.org/handbook"
        license: "CC-BY-NC-ND-4.0"
---

# 发表偏倚与报告偏倚评估

## 适用范围

用漏斗图、Egger/ Harbord、trim-and-fill 与试验注册比对评估发表偏倚，解释局限性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究级效应与标准误；检索与筛选记录；试验注册记录 |
| 输出 | 漏斗图；Egger/Harbord 检验；trim-and-fill 结果 |

## 工作流

1. 先确认研究数足够（通常 >=10）再画漏斗图。
2. 用 Egger/Harbord 检验，注意小样本效应。
3. 做 trim-and-fill 并报告填补研究。
4. 把结果与试验注册、阴性结果检索比对。
5. 说明检验的局限，不轻率下结论。

## 可执行命令

```bash
Rscript scripts/funnel.R --data studies.csv --out funnel.png
Rscript scripts/egger.R --data studies.csv --out egger.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 研究数足够才做检验
- 标准误计算正确
- 结论考虑异质性与小样本效应

## 常见错误

- 不要把漏斗图不对称等同于发表偏倚
- 不要忽略语言与数据库偏倚

## 上游与许可

- metafor: https://github.com/wviechtb/metafor (GPL-2.0)
- Cochrane Handbook: https://training.cochrane.org/handbook (CC-BY-NC-ND-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
