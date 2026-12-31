---
name: "临床药物安全性信号评估"
displayName: "临床药物安全性信号评估"
description: "当用户需要综合药品标签、临床试验、自发不良事件、药物基因组和文献证据，评估已进入临床使用药物的安全性信号时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0874"
    group: "药物基因组学"
    phase: "validate"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-precision-medicine/0.3.0/package.tar.gz"
      commit: "9e75ce3ddd49c0af7dbcbf33863690f2abd6f200c4f6673ddfc7957a40393fcf"
      kind: soma-import
    references: []
  source:
    package: "18 精准医学"
    sourceId: "17-pharmacogenomics-adverse-drug-reaction-prediction"
---

# 临床药物安全性信号评估

> Soma 云市场技能 · SOMA-SK-0874 · 药物基因组学

明确药物、适应证、剂量/疗程、人群、事件定义和风险时间窗。商品名先映射到成分，联合用药和同类药不能无说明混在一起。

自发报告可用报告比值等方法发现“报告不成比例”，但受漏报、刺激性报告和适应证混杂影响，不能直接估计发生率。临床试验、队列、标签、病例系列和机制证据应分层整理，并检查事件发生顺序、去挑战/再挑战、替代原因和剂量关系。

输出信号强度、病例数与分母可用性、各来源的一致或冲突、重点亚组及需要进一步验证的数据。没有经过监管或临床审核时，不自行给出停药、换药或剂量指令；发现紧急风险则明确建议交由相应专业人员处理。
