---
name: vancomycin-auc-tdm
description: "用贝叶斯或两点采样估算万古霉素 AUC24/MIC，按肾功能与感染部位设定目标，避免只看谷浓度。"
license: Apache-2.0
compatibility: "Requires python>=3.10, numpy, scipy, pandas. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "numpy", "scipy", "pandas"]
    inputs: ["给药记录", "采血时间与浓度", "体重/肾功能", "MIC 与感染部位"]
    outputs: ["AUC24 估计", "剂量调整建议", "监测计划"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id vancomycin-auc-tdm"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ASHP/IDSA/SIDP vancomycin guideline"
        url: "https://www.ashp.org/"
        license: "public-domain"
---

# 万古霉素 AUC 导向 TDM

## 适用范围

用贝叶斯或两点采样估算万古霉素 AUC24/MIC，按肾功能与感染部位设定目标，避免只看谷浓度。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 给药记录；采血时间与浓度；体重/肾功能；MIC 与感染部位 |
| 输出 | AUC24 估计；剂量调整建议；监测计划 |

## 工作流

1. 核对给药时间、采血时间与剂量单位。
2. 选择经验证的贝叶斯工具或两点 AUC 计算。
3. 按感染部位与 MIC 设定 AUC24 目标。
4. 结合肾功能与合并用药调整剂量。
5. 记录下一次监测时点与调整依据。

## 可执行命令

```bash
python scripts/vanco_auc.py --doses doses.csv --levels levels.csv --scr 1.2 --out auc.csv
python scripts/vanco_adjust.py --auc auc.csv --target 400-600 --out adjust.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 采血时间与给药时间对齐
- AUC 单位与目标一致
- 肾功能变化后重新评估

## 常见错误

- 不要只追求谷浓度 15-20
- 不要在未达稳态时估算 AUC

## 上游与许可

- ASHP/IDSA/SIDP vancomycin guideline: https://www.ashp.org/ (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
