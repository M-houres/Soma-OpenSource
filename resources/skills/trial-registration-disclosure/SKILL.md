---
name: trial-registration-disclosure
description: "核对 ClinicalTrials.gov/WHO ICTRP 注册、方案变更、结果摘要与个体数据共享声明。"
license: Apache-2.0
compatibility: "Requires python>=3.10, requests, pandas. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "requests", "pandas"]
    inputs: ["注册号", "protocol 版本", "结果数据"]
    outputs: ["注册一致性表", "披露清单", "差异说明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id trial-registration-disclosure"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ClinicalTrials.gov"
        url: "https://clinicaltrials.gov/"
        license: "public-domain"
      - name: "WHO ICTRP"
        url: "https://www.who.int/ictrp/en/"
        license: "CC-BY-NC-SA-3.0"
---

# 试验注册与结果披露

## 适用范围

核对 ClinicalTrials.gov/WHO ICTRP 注册、方案变更、结果摘要与个体数据共享声明。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 注册号；protocol 版本；结果数据 |
| 输出 | 注册一致性表；披露清单；差异说明 |

## 工作流

1. 拉取注册记录与历史版本。
2. 逐项比对主要终点、样本量、入组标准与方案变更。
3. 检查结果摘要是否按时提交。
4. 核对个体数据共享声明。
5. 把差异写成说明，不隐藏。

## 可执行命令

```bash
python scripts/ctgov_pull.py --nct NCT00000000 --out registry.json
python scripts/registry_diff.py --registry registry.json --protocol protocol.md --out diff.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 注册号与试验一致
- 主要终点变更已披露
- 结果提交时间符合要求

## 常见错误

- 不要在发表前补注册
- 不要隐藏方案变更

## 上游与许可

- ClinicalTrials.gov: https://clinicaltrials.gov/ (public-domain)
- WHO ICTRP: https://www.who.int/ictrp/en/ (CC-BY-NC-SA-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
