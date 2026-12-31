---
name: ohdsi-cohort-phenotyping
description: "用 OHDSI 表型定义、概念集与 CohortGenerator 构建可复现的暴露、结局与纳入排除队列。"
license: Apache-2.0
compatibility: "Requires R>=4.3, CohortGenerator, CirceR, DatabaseConnector. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "CohortGenerator", "CirceR", "DatabaseConnector"]
    inputs: ["OMOP CDM 实例", "表型 JSON", "概念集与索引日期规则"]
    outputs: ["cohort 表", "队列人数漏斗", "表型版本清单"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id ohdsi-cohort-phenotyping"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "OHDSI CohortGenerator"
        url: "https://github.com/OHDSI/CohortGenerator"
        license: "Apache-2.0"
      - name: "OHDSI PhenotypeLibrary"
        url: "https://github.com/OHDSI/PhenotypeLibrary"
        license: "Apache-2.0"
---

# OHDSI 表型与队列构建

## 适用范围

用 OHDSI 表型定义、概念集与 CohortGenerator 构建可复现的暴露、结局与纳入排除队列。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | OMOP CDM 实例；表型 JSON；概念集与索引日期规则 |
| 输出 | cohort 表；队列人数漏斗；表型版本清单 |

## 工作流

1. 把研究问题写成 index date、target、comparator、outcome 与 washout 五个字段。
2. 从 PhenotypeLibrary 选表型，记录 cohort definition id 与版本，不直接改 JSON。
3. 生成 cohort，先跑 count 与 attrition，确认每一步排除的人数可解释。
4. 对暴露与结局分别做 chart review 抽样，记录阳性预测值或误分类方向。
5. 冻结表型版本后再进入效应估计。

## 可执行命令

```bash
Rscript scripts/build_cohorts.R --cdm omop --cohorts phenotypes.json --out cohorts/
Rscript scripts/cohort_attrition.R --cohorts cohorts/ --out attrition.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- attrition 每一步人数单调不增
- index date 落在观测窗内
- 暴露与结局的 washout 规则被执行

## 常见错误

- 不要在同一队列里同时改表型和索引日期
- 不要把 prevalence 当成 incidence 报告

## 上游与许可

- OHDSI CohortGenerator: https://github.com/OHDSI/CohortGenerator (Apache-2.0)
- OHDSI PhenotypeLibrary: https://github.com/OHDSI/PhenotypeLibrary (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
