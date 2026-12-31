---
name: clopidogrel-cyp2c19
description: "按 CYP2C19 表型评估氯吡格雷活性代谢物暴露与心血管事件风险，讨论替代 P2Y12 抑制剂。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["CYP2C19 diplotype", "适应证与出血风险", "合并用药"]
    outputs: ["表型分层", "替代方案讨论", "证据等级"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id clopidogrel-cyp2c19"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC clopidogrel"
        url: "https://cpicpgx.org/guidelines/"
        license: "CC-BY-4.0"
---

# 氯吡格雷 CYP2C19 反应性评估

## 适用范围

按 CYP2C19 表型评估氯吡格雷活性代谢物暴露与心血管事件风险，讨论替代 P2Y12 抑制剂。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | CYP2C19 diplotype；适应证与出血风险；合并用药 |
| 输出 | 表型分层；替代方案讨论；证据等级 |

## 工作流

1. 确认 CYP2C19 表型与适应证（PCI/ACS/卒中）。
2. 区分中间代谢与慢代谢的表型风险。
3. 列出替格瑞洛/普拉格雷的适用性与禁忌。
4. 结合出血风险与药物可及性给建议。
5. 标注证据等级与指南版本。

## 可执行命令

```bash
python scripts/clopidogrel_risk.py --cyp2c19 '*2/*2' --indication ACS --out risk.csv
python scripts/p2y12_options.py --risk risk.csv --out options.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 表型与 diplotype 一致
- 适应证分层正确
- 替代方案考虑出血风险

## 常见错误

- 不要把所有携带者都升级治疗
- 不要忽略药物可及性与费用

## 上游与许可

- CPIC clopidogrel: https://cpicpgx.org/guidelines/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
