---
name: organ-impairment-dosing
description: "按 eGFR/Child-Pugh、体重与胎龄调整药物剂量，标明证据来源与监测要求。"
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
    inputs: ["eGFR/肌酐", "Child-Pugh 分级", "年龄/体重/胎龄", "药物清单"]
    outputs: ["剂量调整表", "禁忌与监测", "证据来源"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id organ-impairment-dosing"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "FDA Drug Labels"
        url: "https://www.accessdata.fda.gov/scripts/cder/daf/"
        license: "public-domain"
      - name: "Renal Drug Handbook"
        url: "https://www.renal drug handbook.com/"
        license: "commercial"
---

# 肾/肝/儿科/妊娠剂量调整

## 适用范围

按 eGFR/Child-Pugh、体重与胎龄调整药物剂量，标明证据来源与监测要求。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | eGFR/肌酐；Child-Pugh 分级；年龄/体重/胎龄；药物清单 |
| 输出 | 剂量调整表；禁忌与监测；证据来源 |

## 工作流

1. 先确认肾功能公式与单位，儿童用相应公式。
2. 按药物说明书的肾/肝调整段落逐条匹配。
3. 妊娠/哺乳期单独标注证据等级。
4. 给出负荷剂量、维持剂量与监测指标。
5. 把超说明书使用与证据缺口写清楚。

## 可执行命令

```bash
python scripts/renal_dose.py --egfr 35 --drug list.csv --out renal.csv
python scripts/hepatic_dose.py --child-pugh B --drug list.csv --out hepatic.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- eGFR 公式与人群匹配
- 负荷剂量不被肾调整遗漏
- 妊娠分级有来源

## 常见错误

- 不要用成人剂量线性外推到儿童
- 不要忽略透析对药物清除的影响

## 上游与许可

- FDA Drug Labels: https://www.accessdata.fda.gov/scripts/cder/daf/ (public-domain)
- Renal Drug Handbook: https://www.renal drug handbook.com/ (commercial)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
