---
name: cdisc-submission-package
description: "组织 SDTM/ADaM、define.xml、临床研究报告与 eCTD 模块，跑一致性检查并生成递交清单。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas, Pinnacle 21（可选）. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas", "Pinnacle 21（可选）"]
    inputs: ["SDTM/ADaM 数据集", "define.xml", "CSR", "eCTD 骨架"]
    outputs: ["递交包目录", "一致性报告", "递交清单"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id cdisc-submission-package"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CDISC"
        url: "https://www.cdisc.org/standards"
        license: "CC-BY-4.0"
      - name: "ICH eCTD"
        url: "https://www.ich.org/page/ectd"
        license: "public-domain"
---

# CDISC 递交包与 eCTD 准备

## 适用范围

组织 SDTM/ADaM、define.xml、临床研究报告与 eCTD 模块，跑一致性检查并生成递交清单。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | SDTM/ADaM 数据集；define.xml；CSR；eCTD 骨架 |
| 输出 | 递交包目录；一致性报告；递交清单 |

## 工作流

1. 锁定 CTD 模块与数据集版本。
2. 检查 SDTM/ADaM 与 define.xml 的变量一致性。
3. 核对 CSR 中的表与数据集输出。
4. 生成文件清单与校验和。
5. 在提交前做一次冷启动复核。

## 可执行命令

```bash
python scripts/submission_package.py --root submission/ --out manifest.csv
python scripts/submission_check.py --manifest manifest.csv --out check.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个数据集有 define 元数据
- CSR 表格可追溯到数据集
- 文件校验和完整

## 常见错误

- 不要手工改递交包内数据集
- 不要忽略 eCTD 生命周期操作

## 上游与许可

- CDISC: https://www.cdisc.org/standards (CC-BY-4.0)
- ICH eCTD: https://www.ich.org/page/ectd (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
