---
name: stain-normalization
description: "用 Macenko/Vahadane/Reinhard 等方法做染色归一化，固定参考图并评估下游稳定性。"
license: Apache-2.0
compatibility: "Requires python>=3.10, staintools, numpy, scikit-image. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "staintools", "numpy", "scikit-image"]
    inputs: ["源 WSI tile", "参考图像", "归一化方法"]
    outputs: ["归一化 tile", "参数记录", "前后对比图"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id stain-normalization"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "staintools"
        url: "https://github.com/Peter554/staintools"
        license: "MIT"
      - name: "PathML"
        url: "https://github.com/Dana-Farber-AIOS/pathml"
        license: "GPL-2.0"
---

# H&E 染色归一化

## 适用范围

用 Macenko/Vahadane/Reinhard 等方法做染色归一化，固定参考图并评估下游稳定性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 源 WSI tile；参考图像；归一化方法 |
| 输出 | 归一化 tile；参数记录；前后对比图 |

## 工作流

1. 先选与目标队列扫描仪匹配的参考图。
2. 在组织区域估计染色向量，不把背景算进去。
3. 对训练/验证/测试使用同一参考与参数。
4. 比较归一化前后的颜色分布与模型性能。
5. 保存参考图与参数。

## 可执行命令

```bash
python scripts/stain_normalize.py --input tiles/ --reference ref.png --method macenko --out normalized/
python scripts/stain_qc.py --before tiles/ --after normalized/ --out qc.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 参考图来自训练集或通用标准
- 参数在测试集不重新拟合
- 归一化后无过饱和

## 常见错误

- 不要用测试集拟合参考染色
- 不要把归一化当成批次效应校正的全部

## 上游与许可

- staintools: https://github.com/Peter554/staintools (MIT)
- PathML: https://github.com/Dana-Farber-AIOS/pathml (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
