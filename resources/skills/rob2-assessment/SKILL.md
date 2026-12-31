---
name: rob2-assessment
description: "按 RoB 2 五个领域评估随机试验偏倚，使用信号问题、判断依据与总体风险分级。"
license: Apache-2.0
compatibility: "Requires R>=4.3 and jsonlite. The bundled traffic-light plot uses base R; robvis is optional."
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
    dependencies: ["R>=4.3", "jsonlite"]
    inputs: ["试验报告", "随机化/分配/盲法信息", "结局数据"]
    outputs: ["领域判断表", "总体风险", "交通灯图"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id rob2-assessment"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "RoB 2"
        url: "https://www.riskofbias.info/"
        license: "CC-BY-4.0"
      - name: "robvis"
        url: "https://github.com/mcguinlu/robvis"
        license: "GPL-3.0"
---

# RoB 2 随机试验偏倚评估

## 适用范围

按 RoB 2 五个领域评估随机试验偏倚，使用信号问题、判断依据与总体风险分级。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 试验报告；随机化/分配/盲法信息；结局数据 |
| 输出 | 领域判断表；总体风险；交通灯图 |

## 输入格式

`study.json` 可以是单个研究、研究数组，或 `{"studies": [...]}`。每个研究：

```json
{
  "study": "Trial A",
  "outcome": "All-cause mortality",
  "timepoint": "12 weeks",
  "domains": {
    "randomization": {"judgement": "low", "support": "Table 1, p.3"},
    "deviations": {"judgement": "some concerns", "support": "Methods, p.4"},
    "missing": {"judgement": "low"},
    "measurement": {"judgement": "low"},
    "selection": {"judgement": "low"}
  }
}
```

判断值：`low`、`some concerns`、`high` 或 `no information`。总体风险按 RoB 2 算法：
任一领域 high，或至少两个领域 some concerns，则总体 high；一个 some concerns 则总体 some concerns。

## 工作流

1. 先确定评估的结局与时间点。
2. 逐领域回答信号问题，引用页码。
3. 按算法得出领域风险与总体风险。
4. 用 `robvis_plot.R` 画交通灯图。
5. 由第二人独立复核分歧。

## 可执行命令

```bash
Rscript scripts/rob2.R --study examples/study.json --out rob2.csv
Rscript scripts/robvis_plot.R --input rob2.csv --out rob2.png
```

`rob2.R` 输出 `<out>` 汇总 CSV、`<base>.domains.csv` 领域明细和 `<base>.json` 机器可读证据。
`robvis_plot.R` 用 base R 绘制交通灯图，不强制安装 robvis；robvis 仅作为方法参考。

## 验收检查

- 每个判断有原文引用
- 总体风险按算法得出
- 双人复核分歧已解决

## 常见错误

- 不要只评总体不评领域
- 不要把低风险等同于高质量

## 上游与许可

- RoB 2: https://www.riskofbias.info/ (CC-BY-4.0)
- robvis: https://github.com/mcguinlu/robvis (GPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14