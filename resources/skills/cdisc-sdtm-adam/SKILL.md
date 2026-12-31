---
name: cdisc-sdtm-adam
description: "按 SDTM IG 与 ADaM IG 组织受试者、暴露、事件、实验室与结局数据，保留可追溯的 derivations。"
license: Apache-2.0
compatibility: "Requires R>=4.3, admiral, metacore, xportr. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "admiral", "metacore", "xportr"]
    inputs: ["原始 CRF/EDC 数据", "SDTM/ADaM IG 版本", "衍生规则"]
    outputs: ["SDTM 域", "ADaM 数据集", "define.xml 输入", "衍生说明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id cdisc-sdtm-adam"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CDISC DataExchange-DatasetJson"
        url: "https://github.com/cdisc-org/DataExchange-DatasetJson"
        license: "Apache-2.0"
      - name: "admiral"
        url: "https://github.com/pharmaverse/admiral"
        license: "Apache-2.0"
---

# CDISC SDTM/ADaM 数据集构建

## 适用范围

按 SDTM IG 与 ADaM IG 组织受试者、暴露、事件、实验室与结局数据，保留可追溯的 derivations。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 原始 CRF/EDC 数据；SDTM/ADaM IG 版本；衍生规则 |
| 输出 | SDTM 域；ADaM 数据集；define.xml 输入；衍生说明 |

## 工作流

1. 锁定 SDTM IG 与 ADaM IG 版本，建立域清单。
2. 先建 DM、EX、AE、LB、VS 等基础域，再建 ADSL。
3. 每个衍生变量写 derivation 与源变量，保留注释。
4. 用 Pinnacle 21 或 define.xml 检查器验证结构与受控术语。
5. 冻结数据集版本并记录传输日期。

## 可执行命令

```bash
Rscript scripts/build_sdtm.R --input raw/ --out sdtm/ --ig 3.4
Rscript scripts/build_adam.R --sdtm sdtm/ --out adam/ --ig 1.3
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- USUBJID 在所有域一致
- 日期变量符合 ISO 8601
- define.xml 中每个变量有 origin 与 derivation

## 常见错误

- 不要在 SDTM 中放入分析衍生变量
- 不要用自由文本替代受控术语

## 上游与许可

- CDISC DataExchange-DatasetJson: https://github.com/cdisc-org/DataExchange-DatasetJson (Apache-2.0)
- admiral: https://github.com/pharmaverse/admiral (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
