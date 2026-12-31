---
name: external-control-arm
description: "为单臂试验或罕见病研究设计外部对照，评估人群可比性、终点一致性与监管可接受性。"
license: Apache-2.0
compatibility: "Requires R>=4.3, CohortMethod, survival. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "CohortMethod", "survival"]
    inputs: ["试验纳入排除标准", "外部数据源", "终点定义"]
    outputs: ["可比性表", "加权/匹配方案", "偏倚评估报告"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id external-control-arm"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ICH E10"
        url: "https://www.ich.org/page/efficacy-guidelines"
        license: "public-domain"
      - name: "OHDSI CohortMethod"
        url: "https://github.com/OHDSI/CohortMethod"
        license: "Apache-2.0"
---

# 外部对照臂设计与偏倚控制

## 适用范围

为单臂试验或罕见病研究设计外部对照，评估人群可比性、终点一致性与监管可接受性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 试验纳入排除标准；外部数据源；终点定义 |
| 输出 | 可比性表；加权/匹配方案；偏倚评估报告 |

## 工作流

1. 先写清外部对照要替代哪一部分试验信息，以及监管问题。
2. 把试验资格标准映射到外部数据，列出无法映射的条目。
3. 比较基线、背景治疗、诊断路径与终点 ascertainment。
4. 用倾向评分或标准化对齐，做负对照与 E-value。
5. 预先与监管沟通外部对照的可接受性。

## 可执行命令

```bash
Rscript scripts/external_control.R --trial trial.csv --external rwd.csv --out comparison/
Rscript scripts/bias_evalue.R --estimate 0.72 --ci 0.55,0.94 --out evalue.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 所有关键预后因素可对齐
- 终点定义在两地一致
- 外部数据时间窗覆盖试验期

## 常见错误

- 不要用外部对照掩盖单臂试验缺乏随机化
- 不要忽略背景治疗随时间变化

## 上游与许可

- ICH E10: https://www.ich.org/page/efficacy-guidelines (public-domain)
- OHDSI CohortMethod: https://github.com/OHDSI/CohortMethod (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
