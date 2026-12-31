---
name: pyradiomics-feature-extraction
description: "按 IBSI 口径提取形状、一阶与纹理特征，固定重采样、离散化与 ROI，输出可复现特征表。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pyradiomics, SimpleITK, pandas. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pyradiomics", "SimpleITK", "pandas"]
    inputs: ["影像与 ROI mask", "重采样/离散化参数", "特征类别"]
    outputs: ["特征表", "参数文件", "质控报告"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id pyradiomics-feature-extraction"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "PyRadiomics"
        url: "https://github.com/AIM-Harvard/pyradiomics"
        license: "BSD-3-Clause"
      - name: "IBSI"
        url: "https://theibsi.github.io/"
        license: "CC-BY-4.0"
---

# PyRadiomics 影像组学特征提取

## 适用范围

按 IBSI 口径提取形状、一阶与纹理特征，固定重采样、离散化与 ROI，输出可复现特征表。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 影像与 ROI mask；重采样/离散化参数；特征类别 |
| 输出 | 特征表；参数文件；质控报告 |

## 工作流

1. 先固定重采样间距、bin width 与插值方法。
2. 检查 ROI 与影像配准、空 mask 与极小 ROI。
3. 按形状/一阶/纹理分别提取并记录参数。
4. 做重复扫描或勾画者间 ICC。
5. 把特征表与参数文件一起归档。

## 可执行命令

```bash
python scripts/radiomics_extract.py --image image.nii.gz --mask roi.nii.gz --params params.yaml --out features.csv
python scripts/radiomics_qc.py --features features.csv --out qc.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 参数文件随特征表保存
- 空/极小 ROI 被标记
- ICC 或重复性结果报告

## 常见错误

- 不要在不同中心用不同离散化参数直接合并
- 不要把影像组学特征当生物标志物验证

## 上游与许可

- PyRadiomics: https://github.com/AIM-Harvard/pyradiomics (BSD-3-Clause)
- IBSI: https://theibsi.github.io/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
