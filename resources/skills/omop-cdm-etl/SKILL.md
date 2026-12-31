---
name: omop-cdm-etl
description: "把医院、登记库或理赔数据映射到 OMOP CDM 5.4，产出可审计的 source-to-concept 映射、ETL 脚本与初始质量报告。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas, duckdb, sqlalchemy. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas", "duckdb", "sqlalchemy"]
    inputs: ["源表结构与字段字典", "OMOP CDM 5.4 DDL", "本地术语表与业务口径"]
    outputs: ["字段映射表", "ETL SQL/Python", "未映射字段清单", "初始 DQD 结果"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id omop-cdm-etl"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "OHDSI CommonDataModel"
        url: "https://github.com/OHDSI/CommonDataModel"
        license: "Apache-2.0"
      - name: "OHDSI DataQualityDashboard"
        url: "https://github.com/OHDSI/DataQualityDashboard"
        license: "Apache-2.0"
---

# OMOP CDM ETL 与字段映射

## 适用范围

把医院、登记库或理赔数据映射到 OMOP CDM 5.4，产出可审计的 source-to-concept 映射、ETL 脚本与初始质量报告。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 源表结构与字段字典；OMOP CDM 5.4 DDL；本地术语表与业务口径 |
| 输出 | 字段映射表；ETL SQL/Python；未映射字段清单；初始 DQD 结果 |

## 工作流

1. 先锁定 OMOP 版本与 CDM 表范围，记录 vocabulary release 与源系统快照日期。
2. 逐表建立 source field 到 OMOP field 映射；区分直接映射、单位换算、编码映射与不可映射。
3. 把 person、visit_occurrence、condition_occurrence、drug_exposure、measurement 作为首批验收表。
4. 用 DuckDB 在本地抽样跑通 ETL，再生成行数、空值、外键与 concept 覆盖率报告。
5. 把不可映射字段写入 white-list，不静默丢弃。

## 可执行命令

```bash
python scripts/omop_etl.py --source duckdb:///source.duckdb --cdm duckdb:///omop.duckdb --csv mapping.csv
python scripts/omop_dq.py --cdm duckdb:///omop.duckdb --out dqd-initial.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个目标表有 source row count 与 CDM row count 对账
- concept_id 为 0 的比例逐字段列出
- 主键与外键在抽样库中无孤儿行

## 常见错误

- 不要把 ICD 版本混用后直接映射到同一个 concept
- 不要在未记录 vocabulary release 的情况下比较不同年份队列

## 上游与许可

- OHDSI CommonDataModel: https://github.com/OHDSI/CommonDataModel (Apache-2.0)
- OHDSI DataQualityDashboard: https://github.com/OHDSI/DataQualityDashboard (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
