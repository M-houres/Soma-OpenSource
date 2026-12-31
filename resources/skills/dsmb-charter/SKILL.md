---
name: dsmb-charter
description: "编写独立数据监查委员会章程：成员、职责、数据范围、会议节奏、停止建议与保密规则。"
license: Apache-2.0
compatibility: "Requires FDA DSMB guidance. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["FDA DSMB guidance"]
    inputs: ["试验方案", "期中分析计划", "安全事件清单"]
    outputs: ["DSMB 章程", "会议模板", "建议记录"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id dsmb-charter"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "FDA DSMB guidance"
        url: "https://www.fda.gov/regulatory-information/search-fda-guidance-documents"
        license: "public-domain"
---

# DSMB 章程与数据监查

## 适用范围

编写独立数据监查委员会章程：成员、职责、数据范围、会议节奏、停止建议与保密规则。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 试验方案；期中分析计划；安全事件清单 |
| 输出 | DSMB 章程；会议模板；建议记录 |

## 工作流

1. 确定 DSMB 独立性、成员构成与利益冲突声明。
2. 写清可见数据范围与揭盲规则。
3. 定义会议节奏、法定人数与建议形成方式。
4. 准备安全事件与有效性停止的模板。
5. 记录每次建议与申办方回应。

## 可执行命令

```bash
python scripts/dsmb_charter.py --protocol protocol.md --out dsmb-charter.md
python scripts/dsmb_minutes.py --template dsmb-charter.md --out minutes.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 成员独立性有记录
- 揭盲规则明确
- 建议与申办方回应闭环

## 常见错误

- 不要让申办方参与 DSMB 闭门讨论
- 不要把 DSMB 建议写成命令

## 上游与许可

- FDA DSMB guidance: https://www.fda.gov/regulatory-information/search-fda-guidance-documents (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
