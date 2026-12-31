---
name: external-control-regulatory
description: "把外部对照证据放到监管证据链中解释：可接受性、偏倚、敏感性分析与沟通要点。"
license: Apache-2.0
compatibility: "Requires ICH E10. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["ICH E10"]
    inputs: ["单臂试验结果", "外部对照分析", "监管沟通记录"]
    outputs: ["证据链摘要", "偏倚解释", "沟通要点"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id external-control-regulatory"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ICH E10"
        url: "https://www.ich.org/page/efficacy-guidelines"
        license: "public-domain"
---

# 外部对照的监管解释

## 适用范围

把外部对照证据放到监管证据链中解释：可接受性、偏倚、敏感性分析与沟通要点。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 单臂试验结果；外部对照分析；监管沟通记录 |
| 输出 | 证据链摘要；偏倚解释；沟通要点 |

## 工作流

1. 明确外部对照在证据链中的角色，不替代随机化。
2. 列出人群、终点、时间窗与背景治疗差异。
3. 解释加权/匹配后残余偏倚的方向。
4. 准备监管可能追问的敏感性分析。
5. 把结论写成条件性、可证伪的表述。

## 可执行命令

```bash
python scripts/regulatory_evidence.py --trial trial.json --external external.json --out evidence.md
python scripts/regulatory_qa.py --evidence evidence.md --out qa.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 外部对照角色写清
- 偏倚方向有解释
- 结论不绝对化

## 常见错误

- 不要把外部对照包装成随机证据
- 不要忽略监管对单臂试验的固有保留

## 上游与许可

- ICH E10: https://www.ich.org/page/efficacy-guidelines (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
