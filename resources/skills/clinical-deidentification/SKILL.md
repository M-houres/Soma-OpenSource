---
name: clinical-deidentification
description: "对病历、病理与影像报告做 PHI 检测、替换与人工复核，输出可审计的去标识映射。"
license: Apache-2.0
compatibility: "Requires python>=3.10, presidio-analyzer, presidio-anonymizer, spacy. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: qc
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "presidio-analyzer", "presidio-anonymizer", "spacy"]
    inputs: ["临床文本/报告", "机构 PHI 规则", "保留字段清单"]
    outputs: ["去标识文本", "PHI 命中表", "人工复核记录"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id clinical-deidentification"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "Microsoft Presidio"
        url: "https://github.com/microsoft/presidio"
        license: "MIT"
      - name: "HIPAA Safe Harbor"
        url: "https://www.hhs.gov/hipaa/for-professionals/privacy/special-topics/de-identification/"
        license: "public-domain"
---

# 临床文本去标识与风险复核

## 适用范围

对病历、病理与影像报告做 PHI 检测、替换与人工复核，输出可审计的去标识映射。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 临床文本/报告；机构 PHI 规则；保留字段清单 |
| 输出 | 去标识文本；PHI 命中表；人工复核记录 |

## 工作流

1. 先定义保留字段与必须删除的 18 类标识符。
2. 用规则与模型检测人名、日期、电话、地址、病历号与机构名。
3. 对高风险的日期与地名做偏移或泛化，不简单替换成固定值。
4. 抽样人工复核，记录漏检与误检。
5. 把映射表放在分析工作区之外，单独加密保存。

## 可执行命令

```bash
python scripts/deid.py --input notes/ --out deidentified/ --report phi-hits.csv
python scripts/deid_review.py --sample 100 --out review.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 直接标识符命中率为 0 或已人工处理
- 日期偏移保持时间间隔
- 映射表不在输出目录

## 常见错误

- 不要只做正则替换就宣称去标识完成
- 不要把原始文本写进日志

## 上游与许可

- Microsoft Presidio: https://github.com/microsoft/presidio (MIT)
- HIPAA Safe Harbor: https://www.hhs.gov/hipaa/for-professionals/privacy/special-topics/de-identification/ (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
