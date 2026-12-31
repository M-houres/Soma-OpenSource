---
name: hla-adr-risk
description: "解释 HLA-B*57:01、HLA-B*15:02、HLA-B*58:01 等位点与阿巴卡韦、卡马西平、别嘌醇的风险，区分携带与未携带。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["HLA 分型结果", "候选药物", "人群背景"]
    outputs: ["风险分层表", "阴性/阳性解释", "复核建议"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id hla-adr-risk"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC HLA"
        url: "https://cpicpgx.org/genes-drugs/"
        license: "CC-BY-4.0"
      - name: "PharmGKB"
        url: "https://www.pharmgkb.org/"
        license: "CC-BY-SA-4.0"
---

# HLA 药物超敏风险解释

## 适用范围

解释 HLA-B*57:01、HLA-B*15:02、HLA-B*58:01 等位点与阿巴卡韦、卡马西平、别嘌醇的风险，区分携带与未携带。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | HLA 分型结果；候选药物；人群背景 |
| 输出 | 风险分层表；阴性/阳性解释；复核建议 |

## 工作流

1. 确认 HLA 分型方法、分辨率与等位基因命名。
2. 把结果与药物-等位基因对匹配。
3. 报告携带者的风险增加与可采取的替代方案。
4. 说明阴性结果不能排除所有超敏反应。
5. 把人群背景与检测局限性写进报告。

## 可执行命令

```bash
python scripts/hla_risk.py --hla 'B*57:01' --drug abacavir --out risk.csv
python scripts/hla_report.py --risk risk.csv --out hla-report.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 等位基因命名符合 IMGT/HLA
- 药物-等位基因对有指南来源
- 阴性结果有局限性说明

## 常见错误

- 不要把 HLA 阴性当成绝对安全
- 不要忽略不同人群的等位基因频率

## 上游与许可

- CPIC HLA: https://cpicpgx.org/genes-drugs/ (CC-BY-4.0)
- PharmGKB: https://www.pharmgkb.org/ (CC-BY-SA-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
