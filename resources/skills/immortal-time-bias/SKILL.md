---
name: immortal-time-bias
description: "识别 immortal time、landmark 与时间依赖暴露偏倚，给出时间零点、landmark 与敏感性分析方案。"
license: Apache-2.0
compatibility: "Requires R>=4.3, survival, dplyr. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "survival", "dplyr"]
    inputs: ["暴露/结局时间数据", "时间零点候选", "随访规则"]
    outputs: ["偏倚检查表", "landmark 分析", "时间依赖模型"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id immortal-time-bias"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "RECORD"
        url: "https://www.record-statement.org/"
        license: "CC-BY-4.0"
---

# Immortal time 与时间相关偏倚检查

## 适用范围

识别 immortal time、landmark 与时间依赖暴露偏倚，给出时间零点、landmark 与敏感性分析方案。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 暴露/结局时间数据；时间零点候选；随访规则 |
| 输出 | 偏倚检查表；landmark 分析；时间依赖模型 |

## 工作流

1. 画每条记录的时间线：诊断、暴露、landmark、结局、删失。
2. 找出暴露前必须存活才能定义暴露的区间。
3. 用 landmark 分析或时间依赖 Cox 避免 immortal time。
4. 比较不同时间零点的结果。
5. 把偏倚方向写进限制。

## 可执行命令

```bash
Rscript scripts/immortal_time.R --data followup.csv --out timeline.csv
Rscript scripts/landmark.R --data followup.csv --landmark 90 --out landmark.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 暴露定义不依赖未来生存
- landmark 后人群重新定义
- 时间依赖协变量按区间更新

## 常见错误

- 不要把暴露后的时间算进暴露前随访
- 不要用固定 landmark 掩盖不同入组时间

## 上游与许可

- RECORD: https://www.record-statement.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
