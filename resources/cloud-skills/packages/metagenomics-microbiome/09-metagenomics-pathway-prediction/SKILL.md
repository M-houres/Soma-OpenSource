---
name: "扩增子功能组成预测"
displayName: "扩增子功能组成预测"
description: "用于从16S ASV推测基因家族和通路组成；仅当没有宏基因组数据且用户接受预测性结果时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0730"
    group: "宏基因组与微生物组"
    phase: "qc"
    runtime: "python"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metagenomics-microbiome/0.3.0/package.tar.gz"
      commit: "155c29260681d5217d4e203a19a7a309b541815290f85472b947f8d150cc4696"
      kind: soma-import
    references: []
  source:
    package: "09 宏基因组与微生物组"
    sourceId: "09-metagenomics-pathway-prediction"
---

# 扩增子功能组成预测

> Soma 云市场技能 · SOMA-SK-0730 · 宏基因组与微生物组

1. 输入应为去噪后的ASV序列与丰度表，确认序列方向、标记区域和样本对应关系。
2. 使用PICRUSt2或等价方法完成参考树放置、拷贝数校正、基因家族预测和通路推断，保留各步日志。
3. 检查NSTI分布；参考覆盖差或NSTI高的样本必须单独标记或剔除。
4. 差异检验同时报告预测不确定性、效应量与FDR，不把小差异包装成机制证据。
5. 输出预测基因家族、通路表、NSTI质控和限制说明。

必须明确标注“由扩增子推测”，不能把预测结果写成真实宏基因组测量值。

## PICRUSt2 执行契约

执行前检查 `picrust2_pipeline.py`、参考数据库和线程资源；ASV FASTA 的序列 ID 必须与丰度表特征 ID 一致。可使用 `scripts/run_picrust2.py` 调用完整流程并保存输入哈希、命令、工具版本和退出状态。保存放置失败序列、NSTI、EC/KO 或基因家族表、通路丰度表和参数。若大批序列无法放入参考树或 NSTI 显著偏高，应停止生物学解释并建议使用宏基因组测序。
