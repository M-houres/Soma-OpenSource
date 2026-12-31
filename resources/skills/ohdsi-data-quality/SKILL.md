---
name: ohdsi-data-quality
description: "运行 DataQualityDashboard，按 completeness、conformance、plausibility 三类检查定位 OMOP 数据的系统性缺陷。"
license: Apache-2.0
compatibility: "Requires R>=4.3, DataQualityDashboard, DatabaseConnector. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "DataQualityDashboard", "DatabaseConnector"]
    inputs: ["OMOP CDM", "CDM source 描述", "检查阈值"]
    outputs: ["DQD JSON", "失败检查清单", "修复优先级"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id ohdsi-data-quality"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "OHDSI DataQualityDashboard"
        url: "https://github.com/OHDSI/DataQualityDashboard"
        license: "Apache-2.0"
---

# OHDSI 数据质量诊断（DQD）

## 适用范围

运行 DataQualityDashboard，按 completeness、conformance、plausibility 三类检查定位 OMOP 数据的系统性缺陷。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | OMOP CDM；CDM source 描述；检查阈值 |
| 输出 | DQD JSON；失败检查清单；修复优先级 |

## 工作流

1. 先确认 CDM 版本、vocabulary 版本与数据库方言。
2. 跑全量 DQD，保留原始 JSON，不只看汇总分数。
3. 按表与检查类型聚合失败项，区分数据缺失、编码错误、时间逻辑错误。
4. 对影响队列构建的失败项先修复，再重跑并比较前后差异。
5. 把接受的残余缺陷写入分析限制。

## 可执行命令

```bash
Rscript scripts/run_dqd.R --cdm omop --out dqd.json --threshold 0.05
Rscript scripts/summarize_dqd.R --input dqd.json --out dqd-failures.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 关键表的 person_id 非空且可连接
- 日期顺序符合 start <= end
- 概念覆盖率与源系统编码一致

## 常见错误

- 不要把 DQD 通过当成临床真实性验证
- 不要忽略方言导致的假失败

## 上游与许可

- OHDSI DataQualityDashboard: https://github.com/OHDSI/DataQualityDashboard (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
