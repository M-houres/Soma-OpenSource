---
name: medication-safety-signal
description: "把 FAERS、文献与院内数据信号汇总，按时序、剂量反应、去激发/再激发与生物学合理性评估。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["信号清单", "个案报告", "文献与机制证据"]
    outputs: ["信号评估表", "优先级", "跟进计划"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id medication-safety-signal"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "WHO-UMC causality"
        url: "https://www.who-umc.org/"
        license: "public-domain"
      - name: "FAERS"
        url: "https://open.fda.gov/apis/drug/event/"
        license: "public-domain"
---

# 用药安全信号评估与跟进

## 适用范围

把 FAERS、文献与院内数据信号汇总，按时序、剂量反应、去激发/再激发与生物学合理性评估。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 信号清单；个案报告；文献与机制证据 |
| 输出 | 信号评估表；优先级；跟进计划 |

## 工作流

1. 先按药物-事件对去重并统一编码。
2. 逐条评估时序、剂量反应、去激发/再激发。
3. 结合文献与机制判断生物学合理性。
4. 按严重性、可预防性与新异性排序。
5. 写清需要补的数据与复核时间。

## 可执行命令

```bash
python scripts/signal_review.py --signals signals.csv --cases cases/ --out review.csv
python scripts/signal_priority.py --review review.csv --out priority.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个信号有因果评估
- 优先级标准预先写定
- 跟进责任人与日期明确

## 常见错误

- 不要把信号数量当风险大小
- 不要忽略竞争风险与基础发病率

## 上游与许可

- WHO-UMC causality: https://www.who-umc.org/ (public-domain)
- FAERS: https://open.fda.gov/apis/drug/event/ (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
