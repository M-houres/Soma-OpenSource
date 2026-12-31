---
name: pico-endpoint-definition
description: "把研究问题拆成 PICO，定义主要/次要终点、测量时点、阈值与缺失处理，避免终点漂移。"
license: Apache-2.0
compatibility: "Requires SPIRIT 2013. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["SPIRIT 2013"]
    inputs: ["研究问题", "候选终点", "随访计划"]
    outputs: ["PICO 表", "终点字典", "测量时点"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id pico-endpoint-definition"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "SPIRIT"
        url: "https://www.spirit-statement.org/"
        license: "CC-BY-4.0"
      - name: "COMET"
        url: "https://www.comet-initiative.org/"
        license: "CC-BY-4.0"
---

# PICO 与终点定义

## 适用范围

把研究问题拆成 PICO，定义主要/次要终点、测量时点、阈值与缺失处理，避免终点漂移。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究问题；候选终点；随访计划 |
| 输出 | PICO 表；终点字典；测量时点 |

## 工作流

1. 写清人群、干预、对照与结局。
2. 主要终点只保留一个，其余为次要/探索。
3. 定义测量工具、时点、阈值与缺失处理。
4. 检查终点是否可盲法评估。
5. 让患者代表与统计人员共同审阅。

## 可执行命令

```bash
python scripts/pico.py --question question.md --out pico.csv
python scripts/endpoint_dict.py --pico pico.csv --out endpoints.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 主要终点唯一
- 终点测量时点预先写定
- 缺失处理与 estimand 一致

## 常见错误

- 不要用替代终点冒充临床终点
- 不要在揭盲后改主要终点

## 上游与许可

- SPIRIT: https://www.spirit-statement.org/ (CC-BY-4.0)
- COMET: https://www.comet-initiative.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
