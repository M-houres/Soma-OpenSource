---
name: tiatoolbox-pathology
description: "用 TIAToolbox 做 WSI 读取、组织分割、patch 分类、分割与特征提取，统一坐标与倍率。"
license: Apache-2.0
compatibility: "Requires python>=3.10, tiatoolbox, torch, numpy. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "tiatoolbox", "torch", "numpy"]
    inputs: ["WSI", "模型/任务类型", "patch 尺寸与倍率"]
    outputs: ["patch 预测", "分割掩膜", "特征表", "可视化"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id tiatoolbox-pathology"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "TIAToolbox"
        url: "https://github.com/TissueImageAnalytics/tiatoolbox"
        license: "BSD-3-Clause"
---

# TIAToolbox 计算病理分析

## 适用范围

用 TIAToolbox 做 WSI 读取、组织分割、patch 分类、分割与特征提取，统一坐标与倍率。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | WSI；模型/任务类型；patch 尺寸与倍率 |
| 输出 | patch 预测；分割掩膜；特征表；可视化 |

## 工作流

1. 确认 WSI 的 MPP、level 与颜色配置。
2. 用统一 resolution 提取 patch，记录坐标。
3. 加载对应模型并做批量推理。
4. 把 patch 结果映射回 WSI 坐标。
5. 抽样复核边界与假阳性。

## 可执行命令

```bash
python scripts/tiatool_patches.py --slide slide.svs --resolution 0.5 --out patches/
python scripts/tiatool_infer.py --patches patches/ --model model.pth --out preds/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 坐标与倍率一致
- patch 不重叠/不遗漏按设计
- 模型输入归一化一致

## 常见错误

- 不要混用不同 MPP 的模型
- 不要忽略组织分割误差

## 上游与许可

- TIAToolbox: https://github.com/TissueImageAnalytics/tiatoolbox (BSD-3-Clause)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
