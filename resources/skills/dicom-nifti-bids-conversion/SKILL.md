---
name: dicom-nifti-bids-conversion
description: "把 DICOM 序列整理成 NIfTI 与 BIDS 结构，保留空间信息、去标识与扫描参数，供下游建模复现。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pydicom, dcm2niix, bids-validator. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pydicom", "dcm2niix", "bids-validator"]
    inputs: ["DICOM 目录", "扫描协议", "受试者/会话编号"]
    outputs: ["BIDS 数据集", "NIfTI 文件", "侧车 JSON", "校验报告"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id dicom-nifti-bids-conversion"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "BIDS"
        url: "https://bids.neuroimaging.io/"
        license: "CC-BY-4.0"
      - name: "dcm2niix"
        url: "https://github.com/rordenlab/dcm2niix"
        license: "BSD-3-Clause"
---

# DICOM/NIfTI/BIDS 影像整理

## 适用范围

把 DICOM 序列整理成 NIfTI 与 BIDS 结构，保留空间信息、去标识与扫描参数，供下游建模复现。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | DICOM 目录；扫描协议；受试者/会话编号 |
| 输出 | BIDS 数据集；NIfTI 文件；侧车 JSON；校验报告 |

## 工作流

1. 先按受试者/会话/模态建 BIDS 目录，不按日期堆文件。
2. 用 dcm2niix 转 NIfTI，保留 JSON 侧车与方向信息。
3. 检查重复序列、缺失侧车与异常层厚。
4. 运行 bids-validator，记录错误与警告。
5. 把 PHI 去标识与原始数据访问分开。

## 可执行命令

```bash
dcm2niix -b y -z y -o bids/sub-001/anat dicom/sub-001/
bids-validator bids/ --json > bids-validation.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- NIfTI 方向与原点可追溯
- 每个序列有 JSON 侧车
- bids-validator 无 error

## 常见错误

- 不要用文件名承载受试者身份
- 不要忽略不同扫描仪的层厚/间距差异

## 上游与许可

- BIDS: https://bids.neuroimaging.io/ (CC-BY-4.0)
- dcm2niix: https://github.com/rordenlab/dcm2niix (BSD-3-Clause)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
