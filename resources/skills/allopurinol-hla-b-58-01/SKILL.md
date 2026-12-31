---
name: allopurinol-hla-b-58-01
description: "按 HLA-B*58:01 状态评估别嘌醇严重皮肤不良反应风险，讨论替代降尿酸方案与人群筛查。"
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
    inputs: ["HLA-B58:01 结果", "肾功能", "候选降尿酸药"]
    outputs: ["风险分层", "替代方案", "筛查建议"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id allopurinol-hla-b-58-01"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC allopurinol"
        url: "https://cpicpgx.org/guidelines/"
        license: "CC-BY-4.0"
---

# 别嘌醇 HLA-B*58:01 风险解释

## 适用范围

按 HLA-B*58:01 状态评估别嘌醇严重皮肤不良反应风险，讨论替代降尿酸方案与人群筛查。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | HLA-B*58:01 结果；肾功能；候选降尿酸药 |
| 输出 | 风险分层；替代方案；筛查建议 |

## 工作流

1. 确认 HLA 分型方法与等位基因命名。
2. 把携带者标为高风险，未携带者仍需警惕其他超敏反应。
3. 列出非布司他、培戈洛酶等替代方案及禁忌。
4. 结合肾功能调整剂量或选择。
5. 把人群筛查策略与检测可及性写进建议。

## 可执行命令

```bash
python scripts/allopurinol_risk.py --hla 'B*58:01' --egfr 45 --out risk.csv
python scripts/urate_options.py --risk risk.csv --out options.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- HLA 结果分辨率足够
- 替代方案考虑肾功能
- 风险沟通不绝对化

## 常见错误

- 不要把所有痛风患者都做基因筛查
- 不要把 HLA 阴性当成零风险

## 上游与许可

- CPIC allopurinol: https://cpicpgx.org/guidelines/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
