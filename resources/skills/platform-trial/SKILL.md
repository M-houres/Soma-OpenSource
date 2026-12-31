---
name: platform-trial
description: "设计多臂多阶段平台试验：共享对照、添加/删除臂、主方案与子方案、统计效率与监管沟通。"
license: Apache-2.0
compatibility: "Requires R>=4.3, rpact, gsDesign. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "rpact", "gsDesign"]
    inputs: ["候选干预", "共享对照", "主要终点", "入组节奏"]
    outputs: ["主方案结构", "臂管理规则", "统计模拟"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id platform-trial"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "FDA platform trial guidance"
        url: "https://www.fda.gov/regulatory-information/search-fda-guidance-documents"
        license: "public-domain"
---

# 平台试验与主方案设计

## 适用范围

设计多臂多阶段平台试验：共享对照、添加/删除臂、主方案与子方案、统计效率与监管沟通。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 候选干预；共享对照；主要终点；入组节奏 |
| 输出 | 主方案结构；臂管理规则；统计模拟 |

## 工作流

1. 确定平台目标、共享对照与主要终点。
2. 设计臂添加/删除的决策规则与统计边界。
3. 处理时间漂移、对照共享与多重性。
4. 模拟不同入组场景下的把握度。
5. 与监管预先沟通主方案与子方案。

## 可执行命令

```bash
Rscript scripts/platform_design.R --arms arms.csv --control shared --out design.yaml
Rscript scripts/platform_simulate.R --design design.yaml --scenarios scenarios.csv --out oc.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 共享对照的使用有统计依据
- 臂管理规则预先写定
- 时间漂移已评估

## 常见错误

- 不要把平台试验当成多个独立试验拼接
- 不要忽略对照臂的长期可比性

## 上游与许可

- FDA platform trial guidance: https://www.fda.gov/regulatory-information/search-fda-guidance-documents (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
