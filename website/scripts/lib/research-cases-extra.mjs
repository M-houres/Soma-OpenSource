const asset = (name) => `assets/research-cases/${name}`;

export const extraImageSizes = {
  'breast-cover.webp': [1800, 1205],
  'breast-score.webp': [1800, 1196],
  'breast-pcr.webp': [1800, 1006],
  'breast-prognosis.webp': [1800, 1164],
  'htn-cover.webp': [1800, 1235],
  'htn-manhattan.webp': [1800, 868],
  'htn-ranking.webp': [1800, 1129],
  'htn-eqtl.webp': [1800, 1331],
  'htn-drug.webp': [1800, 1041],
  'hf-cover.webp': [920, 880],
  'hf-calibration.webp': [920, 880],
  'hf-dca.webp': [1040, 800],
  'hf-km.webp': [1080, 840],
  'hf-or.webp': [1040, 880],
  'micro-cover.webp': [696, 520],
  'micro-fields.webp': [1800, 972],
  'micro-size.webp': [1280, 680],
  'micro-density.webp': [1400, 680],
  'iface-cover.webp': [1440, 1120],
  'iface-profile.webp': [1480, 960],
  'il7ra-cover.webp': [1800, 1240],
  'il7ra-metrics.webp': [1800, 689],
  'geo-cover.webp': [1800, 1258],
  'geo-missing.webp': [1800, 478]
};

const imageSizeAttributes = (name) => {
  const size = extraImageSizes[name];
  return size ? ` width="${size[0]}" height="${size[1]}"` : '';
};

const figure = (name, alt, caption, className = '') =>
  `<figure class="rc-figure${className ? ` ${className}` : ''}"><img src="${asset(name)}" alt="${alt}"${imageSizeAttributes(name)} loading="lazy" decoding="async" /><figcaption>${caption}</figcaption></figure>`;

const metricTable = (rows) =>
  `<div class="rc-table-wrap"><table class="rc-table"><thead><tr>${rows.head.map((cell) => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${rows.body
    .map((row) => `<tr>${row.map((cell, index) => `<td${index === 0 ? ' class="rc-table-key"' : ''}>${cell}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;

const fileList = (files) =>
  `<ul class="rc-files">${files.map((file) => `<li><code>${file.name}</code><span>${file.copy}</span></li>`).join('')}</ul>`;

const limitList = (items) =>
  `<ul class="rc-limits">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;

const flowList = (steps) => `<ol class="rc-flow">${steps.map((step) => `<li>${step}</li>`).join('')}</ol>`;

export const extraCases = [
  {
    slug: 'breast-immune',
    file: 'research-case-breast-immune.html',
    domain: '肿瘤免疫 · 多队列',
    title: '乳腺癌免疫热，能复现多少',
    eyebrow: '两个独立人群，逐条比对同一个评分',
    question: '免疫热在乳腺癌里到底占多少、集中在哪些亚型，它能不能预测 pCR 和预后？',
    homeSummary: '4,026 例、7 个队列。亚型梯度稳，预后和 pCR 的结论没有复现。',
    summary:
      '免疫热高度集中在基底样和 claudin-low，LumA 系统性偏冷，两套人群方向一致。但这个评分既不能独立预测 pCR，也没有可复现的预后价值。',
    cover: 'breast-cover.webp',
    coverAlt: 'TCGA 与 METABRIC 各分子亚型的免疫热比例',
    hero: 'breast-cover.webp',
    heroAlt: 'TCGA 与 METABRIC 各分子亚型的免疫热比例与置信区间',
    heroCaption: '左：TCGA（1,082 例）；右：METABRIC（1,980 例）。虚线为 25% 总体热比例。',
    cardMetric: 'claudin-low 84% vs LumA 9%',
    cardNote: '两个独立人群方向一致；预后没有复现',
    facts: [
      ['数据', 'TCGA-BRCA 1,082 · METABRIC 1,980'],
      ['外部队列', '5 个新辅助 GEO 队列 · 964 例'],
      ['方法', '8 条 Hallmark 免疫通路 · 前 25% 为热'],
      ['结果', '亚型梯度复现 · 预后与 pCR 不复现']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '把「免疫热」拆成三个可以分别验证的问题。',
        html: `<p>免疫热经常被当成一个整体打包使用：热肿瘤免疫治疗更好、热肿瘤预后更好。这个案例不追求再给一个评分，而是把同一套定义放到两个独立人群里，逐个问题看它能不能站住。</p>
<div class="rc-question"><span>三个问题</span><ul><li>免疫热在乳腺癌里占多少，是否均匀分布在分子亚型之间？</li><li>热肿瘤是否真的同时表达检查点、杀伤基因和免疫抑制模块？</li><li>这个评分能不能独立预测 pCR 和生存，还是只是 ER 状态的影子？</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '两个独立人群，加五个新辅助队列。',
        html: `<p>主分析用 TCGA-BRCA 和 METABRIC 两套独立人群，各自从头算一遍；pCR 部分再加 5 个新辅助化疗的 GEO 队列做外部验证。</p>
${metricTable({
  head: ['来源', '可用样本', '用途'],
  body: [
    ['TCGA-BRCA', '1,082', '主分析：亚型、相关模块、生存'],
    ['METABRIC', '1,980', '独立复现：同一套代码重跑'],
    ['GEO 新辅助队列', '964 / 1,178', 'pCR 外部验证，剔除无标签样本后可用']
  ]
})}
<p class="rc-note">合计 4,026 例、7 个队列。GEO 原始 1,178 例中 964 例有可用的 pCR 标签。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '评分固定、切点固定，只让数据变。',
        html: `<ol class="rc-method"><li><b>评分。</b>取 8 条 Hallmark 免疫通路，基因在队列内做 z-score，通路内取均值，再对 8 条通路取均值。</li><li><b>冷热划分。</b>每个队列内按评分前 25% 定义为热，其余为冷。切点固定，避免按结果调阈值。</li><li><b>亚型与统计。</b>按各队列自带的 PAM50 注释分层，用卡方检验看热比例是否随亚型变化，并给 Wilson 95% 置信区间。</li><li><b>pCR 与生存。</b>GEO 队列做 logistic 回归并合并 OR；TCGA、METABRIC 做 Cox，报告未调整与调整亚型后的 HR。所有不显著结果照样保留。</li></ol>`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '亚型梯度复现，预后和 pCR 没有。',
        html: `<p>先看亚型。四个两队列共有的类别排序完全一致，偏离 25% 的方向也一致。</p>
${figure('breast-cover.webp', 'TCGA 与 METABRIC 各亚型免疫热比例', '两队列各亚型的免疫热比例与 Wilson 95% 置信区间。基底样和 claudin-low 远高于 25%，LumA 远低于 25%。', 'rc-figure-wide')}
${metricTable({
  head: ['亚型', 'TCGA 热比例', 'METABRIC 热比例', '判定'],
  body: [
    ['Basal', '53.8%（92/171）', '45.0%（94/209）', '富集，复现'],
    ['claudin-low', '—（TCGA 无此类）', '84.4%（184/218）', '富集，仅 METABRIC 可用'],
    ['Her2', '34.6%（27/78）', '29.0%（65/224）', '轻度富集，复现'],
    ['LumB', '13.7%（27/197）', '13.5%（64/475）', '贫乏，复现'],
    ['LumA', '16.4%（82/499）', '8.6%（60/700）', '强贫乏，复现'],
    ['Normal', '61.1%（22/36）', '18.2%（27/148）', '方向相反，未复现']
  ]
})}
<p>卡方检验：TCGA χ²(4)=136，p=2.5e-28；METABRIC χ²(6)=595，p=2.9e-125。唯一明确翻车的是 Normal 类，TCGA 只有 36 例，不能当作免疫热解读。</p>
${figure('breast-score.webp', '两队列各亚型的免疫评分分布', '免疫评分按亚型的小提琴图。分布整体右移的亚型与热比例一致，两队列形态相近。', 'rc-figure-wide')}
<p>再看 pCR。未调整时合并 OR 1.42（1.21–1.68），看起来可用；加入 ER 状态后塌到 1.16（0.97–1.40，p=0.10）。在 GSE25066 里改用 PAM50 调整，OR 0.85（0.61–1.19，p=0.34）。</p>
${figure('breast-pcr.webp', '五个新辅助队列的 pCR 森林图', '未调整与调整 ER 后的合并 OR。未调整的关联主要由 ER 状态混杂带来。')}
<p>预后同样没有站住。TCGA 里免疫热方向偏保护，DFS 的 HR 0.85（p=0.17）；样本量更大的 METABRIC 里，RFS 的 HR 0.98（p=0.61），基本是零效应。</p>
${figure('breast-prognosis.webp', '两队列多个生存终点的森林图', 'TCGA 的 OS/PFS/DFS 与 METABRIC 的 RFS/OS。热 vs 冷在 5 个终点上没有一项稳健显著。')}
<div class="rc-finding"><span>结果解读</span><ul><li>亚型梯度是这套数据里最稳的结论：热几乎被基底样和 claudin-low 承包，LumA 系统性偏冷。</li><li>「热肿瘤同时免疫抑制」不成立。METABRIC 里 FOXP3 与评分的相关从 +0.67 掉到 +0.02，IL10、TGFB1 同样崩塌。</li><li>pCR 的关联主要是 ER 混杂；预后在更大的队列里归零。两者都不支持把它当独立生物标志物。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '8 张图、7 张表、1 份报告。',
        html: `<p>每一条结论都能回到对应的图和表，未复现的部分也保留在原位。</p>${fileList([
          { name: 'results/figures/F1–F8', copy: '评分分布、热比例、森林图、相关性热图、pCR 与预后' },
          { name: 'results/tables/S1–S6', copy: '亚型热比例、检查点差异、基因相关、pCR、Cox、逐样本评分' },
          { name: 'results/case02_breast_immune_report.md', copy: '逐条结论、复现判定与方法学局限' },
          { name: 'scripts/', copy: '取数、评分、QC 与统计脚本，参数与切点固定' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '能复现的是亚型分布，不是临床效用。',
        html: `<p>这套评分能稳定回答「哪类肿瘤更热」，但回答不了「热肿瘤治疗更好」。把亚型梯度当成生物学背景是合理的，把它当成疗效标志物则超出了数据能支撑的范围。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于亚型层面的免疫背景描述，以及冷热分层的探索性分析。</li><li>做 pCR 或预后模型时，必须把 ER 状态和分子亚型作为协变量。</li><li>不要用未调整的 OR 或 HR 对外声明预测价值。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '热/冷按队列内前 25% 定义，热比例必然是 25%，绝对患病率不可估。',
          '未做去卷积，Hallmark 通路包含基质基因，评分可能部分反映肿瘤纯度。',
          'TCGA 与 METABRIC 的生存终点不同（DFS/PFS vs RFS），跨队列比较不严格等价。',
          'GEO 队列只调整了 ER，治疗方案、分期和年龄未纳入。',
          '除基因层面 BH-FDR 外未做多重比较校正，边缘显著值不应单独引用。'
        ])
      }
    ],
    related: ['pancancer', 'geo-feasibility', 'hypertension-targets']
  },
  {
    slug: 'hypertension-targets',
    file: 'research-case-hypertension-targets.html',
    domain: '遗传学 · 靶点',
    title: '血压遗传证据，落到成药靶点',
    eyebrow: '从 576 个候选筛到 4 个',
    question: '血压的遗传证据，能不能收敛到真正可以成药的靶点上？',
    homeSummary: '三条规则从 576 个候选筛到 14 个，最后剩 4 个，每个都带药物证据。',
    summary:
      'GWAS 显著、风险等位基因确实改变表达、已有药可查，三条同时满足才留下。576 个候选最后剩 4 个，22 个淘汰项逐条写了原因。',
    cover: 'htn-cover.webp',
    coverAlt: '14 个血压靶点的遗传、表达与药物证据矩阵',
    hero: 'htn-cover.webp',
    heroAlt: '14 个血压靶点的遗传关联、eQTL、方向与药物数量矩阵',
    heroCaption: '每一行是一个基因，五列分别是遗传关联、GWAS p、cis-eQTL p、风险等位基因对表达的方向、血压相关药物数。',
    cardMetric: '576 → 14 → 4',
    cardNote: '4 个靶点均有已批准降压药',
    facts: [
      ['数据', 'GWAS Catalog · GTEx · Open Targets'],
      ['候选', '576 个（SBP/DBP 各取前 400 合并）'],
      ['终筛', '14 个 · 保留 4 个 · 淘汰 22 个'],
      ['结果', 'ADRB1 / CACNA1C / ACE / KCNJ11']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '不是找关联最强的基因，而是找证据闭合的靶点。',
        html: `<p>GWAS 能给出几百个位点，但大部分落在非编码区，离「能做成药」很远。这个案例把三条规则同时压上去，看最后还能剩几个。</p>
<div class="rc-question"><span>三条规则</span><ul><li>和血压显著相关：GWAS p 达到全基因组显著。</li><li>风险等位基因确实改变表达：在动脉或血液里有方向一致的 cis-eQTL。</li><li>已经有药可查：Open Targets 里有血压相关药物记录。</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '三个公开库，统一到同一套基因标识。',
        html: `<p>三个库各说各的话：GWAS 用 rsID，GTEx 用变异和基因，Open Targets 用 Ensembl 基因 ID。先把它们映射到同一套基因标识，后面的筛选才有意义。</p>
${metricTable({
  head: ['来源', '提供什么', '在本案例中的用途'],
  body: [
    ['GWAS Catalog v2', '血压关联、风险等位基因、credible set', '确定候选基因与方向'],
    ['GTEx', '动脉与全血的 cis-eQTL', '验证风险等位基因是否改变表达'],
    ['Open Targets', '靶点-疾病证据、药物与临床阶段', '判断是否已有药可查']
  ]
})}
<p class="rc-note">候选池为收缩压、舒张压各取前 400 个关联后合并去重，得到 576 个基因。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '先并集，再逐层收紧。',
        html: `${flowList([
          '把 GWAS 的 lead variant、credible set 与 GTEx 的 cis-eQTL 按基因组位置对齐。',
          '只保留风险等位基因与表达方向一致的配对：升表达配升血压，或降表达配降血压。',
          '在动脉（主动脉、冠状动脉、胫动脉）和全血两种组织里分别查，任一组织成立即保留。',
          '查 Open Targets 的药物记录，按血压适应症和临床阶段分层计数。',
          '最后人工核对每个淘汰项，写明是缺 GWAS、缺 eQTL，还是方向不一致。'
        ])}`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '四个靶点，三种已经在用，一种开发不足。',
        html: `<p>14 个基因通过前两道筛，其中 4 个同时满足药物条件。它们正好对应三类一线降压机制，外加一个证据强、开发少的位置。</p>
${figure('htn-cover.webp', '14 个候选靶点的证据矩阵', '红色横线以上为最终保留的 4 个靶点。每一列都是独立证据，缺一列就不能进最终名单。', 'rc-figure-wide')}
${metricTable({
  head: ['靶点', '组织', 'GWAS p', 'cis-eQTL p', '血压相关药物'],
  body: [
    ['ADRB1', '全血', '2e-17', '5e-11', '29 个（已批准 24）'],
    ['CACNA1C', '主动脉', '7e-09', '5e-06', '24 个（已批准 19）'],
    ['ACE', '主动脉', '7e-14', '2e-06', '23 个（已批准 19）'],
    ['KCNJ11', '主动脉', '5e-12', '7e-05', '4 个（已批准 3）']
  ]
})}
<p>ADRB1、CACNA1C、ACE 分别对应 β 受体阻滞剂、钙通道阻滞剂和 ACE 抑制剂，是已经在用的一线机制。KCNJ11 只有 3 个已批准药物，但遗传和表达证据都强，是这份名单里「证据强、开发少」的位置。</p>
${figure('htn-manhattan.webp', '576 个候选基因的 -log10 p 分布', '按染色体位置排列的关联强度。候选来自两个血压性状的合并，最高点超过 200 个数量级。', 'rc-figure-wide')}
${figure('htn-eqtl.webp', '风险等位基因对表达的方向', '每个点是一个 credible-set 变异与基因的配对。方向一致才保留；KCNJ11 与 PDE1A 是降表达方向。')}
<p>未进入最终名单的 22 个基因，主要卡在同一处：credible set 里的变异在动脉和血液里都找不到 cis-eQTL。不是关联不强，而是证据链断在表达这一层。</p>
${figure('htn-drug.webp', '14 个靶点的药物阶段分布', '按临床阶段拆分药物数量。4 个保留靶点的药物覆盖已批准到早期临床，其余 10 个大多为 0。')}
<div class="rc-finding"><span>结果解读</span><ul><li>576 个候选里，真正能闭合到药物的只有 4 个，比例不到 1%。</li><li>淘汰的主要原因不是 GWAS 不显著，而是缺少方向一致的 cis-eQTL。</li><li>KCNJ11 是唯一一个证据强、药物少的位置，适合作为后续开发问题的起点。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '候选表、证据矩阵与 5 张图。',
        html: `<p>576 条候选、14 条终筛和 22 条淘汰理由都在同一份证据表里。</p>${fileList([
          { name: 'results/target_ranking.csv', copy: '14 个终筛靶点的遗传、eQTL、方向与药物计数' },
          { name: 'results/figures/fig1–fig5', copy: '曼哈顿图、证据矩阵、排序、eQTL 方向、药物阶段' },
          { name: 'handoff/evidence.json', copy: '576 条候选的逐条证据与淘汰原因' },
          { name: 'run.json', copy: '116 个执行单元，含失败重试记录' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '证据闭合比关联强度更有用。',
        html: `<p>这份名单的价值不在于又找到几个血压基因，而在于把「遗传关联」推进到了「有药可查」。4 个保留项和 22 个淘汰项一样重要：后者说明大多数候选卡在哪一步。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于靶点立项前的快速筛查，先看证据链是否闭合。</li><li>KCNJ11 这类「证据强、药物少」的位置，适合作为后续开发或重定位的起点。</li><li>药物计数只能说明已有记录，不代表疗效或安全性。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          'eQTL 只覆盖 GTEx 的动脉和全血，其他组织里的调控关系没有查。',
          'cis-eQTL 成立不等于因果，方向一致性只是必要条件。',
          '药物计数按 Open Targets 记录统计，适应症标注不完整会影响计数。',
          '没有做共定位或孟德尔随机化，不能排除 LD 带来的混淆。',
          '全部为计算证据，没有湿实验验证。'
        ])
      }
    ],
    related: ['breast-immune', 'geo-feasibility', 'pancancer']
  },
  {
    slug: 'heart-failure-risk',
    file: 'research-case-heart-failure-risk.html',
    domain: '临床预测 · 生存',
    title: '心衰死亡风险，能不能预测',
    eyebrow: '299 例、12 个常规指标',
    question: '只用常规临床指标，能不能把心衰患者的死亡风险分出高低？',
    homeSummary: '299 例、96 个死亡事件。交叉验证 AUC 0.79，但只有单队列，不能直接上临床。',
    summary:
      '12 个常规指标，五折交叉验证。随机森林 AUC 0.791，逻辑回归 0.747；射血分数、肌酐和年龄是主要方向。校准和决策曲线一起看，避免只看 AUC。',
    cover: 'hf-cover.webp',
    coverAlt: '心衰死亡风险模型的 ROC 曲线',
    hero: 'hf-cover.webp',
    heroAlt: '逻辑回归与随机森林的 ROC 曲线',
    heroCaption: '五折交叉验证的折外预测。随机森林 AUC 0.791，逻辑回归 0.747。',
    cardMetric: '299 例 · AUC 0.791',
    cardNote: '单队列，尚无外部验证',
    facts: [
      ['数据', '心衰随访队列 · 299 例'],
      ['结局', '96 例死亡（32.1%）'],
      ['方法', '12 个临床指标 · 五折交叉验证'],
      ['结果', 'AUC 0.791 · Brier 0.167']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '先问能不能分开，再问能不能用。',
        html: `<p>心衰的死亡风险预测有很多模型，但多数停留在论文里。这个案例只用一份公开的随访数据，把建模、校准、决策曲线和生存分层一次做完，看这套流程能给出什么样的证据。</p>
<div class="rc-question"><span>三个问题</span><ul><li>12 个常规指标能把死亡风险分开吗？</li><li>预测概率准不准，而不只是排序对不对？</li><li>把患者按风险分组，生存曲线能不能分开？</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '299 例，12 个指标，一个二分类结局。',
        html: `<p>数据包含年龄、贫血、肌酐磷酸激酶、糖尿病、射血分数、高血压、血小板、血肌酐、血钠、性别、吸烟和随访时间，结局是随访期内是否死亡。</p>
${metricTable({
  head: ['项目', '数值', '说明'],
  body: [
    ['样本量', '299', '全部进入分析'],
    ['死亡事件', '96（32.1%）', '类别不均衡，需要分层抽样'],
    ['预测变量', '12 个', '常规化验与临床信息'],
    ['中位随访', '115 天', '随访时间同时用于生存分析']
  ]
})}`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '两个模型、同一套折外预测。',
        html: `<ol class="rc-method"><li><b>预处理。</b>连续变量标准化，类别变量保持 0/1；所有变换只在训练折内拟合。</li><li><b>交叉验证。</b>按结局分层做五折，逻辑回归和随机森林各跑一遍，取折外概率统一评估。</li><li><b>评估。</b>同时报告 AUC、Brier 分数、校准曲线和决策曲线；AUC 只说明排序，后三项才说明概率能不能用。</li><li><b>生存分层。</b>按预测风险的中位数分高低两组，用 Kaplan-Meier 和 log-rank 检验看曲线是否分开。</li><li><b>方向解释。</b>用多变量 logistic 回归给出 OR，说明每个指标的方向和量级。</li></ol>`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '排序能力尚可，概率需要校准。',
        html: `<p>随机森林的 AUC 比逻辑回归高约 0.04，但两者的校准都不完美。单看 AUC 会高估模型的可用性。</p>
${figure('hf-cover.webp', '逻辑回归与随机森林的 ROC 曲线', '五折折外预测的 ROC。随机森林 0.791，逻辑回归 0.747；差距不大，但方向一致。', 'rc-figure-wide')}
<div class="rc-metrics"><div><b>0.791</b><span>随机森林 AUC</span><small>逻辑回归 0.747</small></div><div><b>0.167</b><span>随机森林 Brier</span><small>越低越好</small></div><div><b>96</b><span>死亡事件</span><small>32.1%</small></div><div><b>&lt;0.001</b><span>log-rank p</span><small>高低风险两组</small></div></div>
${figure('hf-calibration.webp', '预测概率的校准曲线', '横轴为预测死亡概率，纵轴为实际观察比例。对角线是完美校准，两端样本少，估计不稳定。')}
${figure('hf-dca.webp', '决策曲线分析', '在不同阈值概率下比较净获益。中间阈值区间内模型优于「全部干预」和「都不干预」。')}
<p>按预测风险中位数分组后，两条生存曲线分得很开，log-rank p 小于 0.001。这说明模型至少能把人群分成两个风险层。</p>
${figure('hf-km.webp', '高低风险两组的 Kaplan-Meier 曲线', '按预测风险中位数分组。两组曲线在随访早期就分开，之后保持间距。')}
${figure('hf-or.webp', '多变量 logistic 回归的 OR 森林图', '射血分数每升高一个单位，死亡风险下降（OR 0.44）；肌酐和年龄升高则风险上升。')}
<div class="rc-finding"><span>结果解读</span><ul><li>射血分数是最强的保护因素（OR 0.44），肌酐（1.98）和年龄（1.94）是最强的危险因素。</li><li>AUC 0.79 属于中等偏上，但单队列、样本小，不能直接外推到其他医院。</li><li>校准曲线两端偏离明显，说明极端概率不可信；临床使用前必须做外部校准。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '5 张图加一份指标汇总。',
        html: `<p>ROC、校准、决策曲线、生存曲线和 OR 森林图都在同一套折外预测上生成。</p>${fileList([
          { name: 'out/01_roc.png', copy: '两个模型的 ROC 曲线与 AUC' },
          { name: 'out/02_calibration.png', copy: '预测概率的校准曲线' },
          { name: 'out/03_dca.png', copy: '决策曲线与净获益' },
          { name: 'out/04_km.png', copy: '高低风险两组生存曲线' },
          { name: 'out/05_or_forest.png', copy: '多变量 OR 森林图' },
          { name: 'out/summary.json', copy: '样本量、事件数、AUC、Brier、OR 汇总' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '可以作为一个基线模型，不是临床工具。',
        html: `<p>这套流程说明，常规指标确实带有风险信息，模型能把人群分成两层。但 299 例、单中心、没有外部验证，离临床决策还有距离。</p><div class="rc-advice"><b>使用建议</b><ul><li>作为方法学基线，用于比较新增标志物是否带来增量。</li><li>报告 AUC 时同时给校准和决策曲线，不单独引用 AUC。</li><li>进入临床前需要外部队列、前瞻验证和阈值预设。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '单队列 299 例，事件 96 个，样本量不足以稳定估计 12 个变量。',
          '没有外部队列，AUC 和校准都可能高估。',
          '随访时间较短，中位 115 天，长期风险未知。',
          '未纳入治疗方案、合并症严重程度和心功能分级。',
          '缺失值、测量误差和中心差异没有系统评估。'
        ])
      }
    ],
    related: ['breast-immune', 'geo-feasibility', 'pancancer']
  },
  {
    slug: 'microscopy-nuclei',
    file: 'research-case-microscopy-nuclei.html',
    domain: '显微图像 · 定量',
    title: '显微图像里的细胞核计数',
    eyebrow: '不训练模型，先把计数做稳',
    question: '一批荧光显微图像，能不能在不训练模型的情况下，稳定地数出细胞核？',
    homeSummary: '8 个视野、406 个细胞核。经典图像处理流程，给出计数、面积和密度。',
    summary:
      '高斯平滑、Otsu 阈值、形态学去噪、距离变换分水岭，一套不依赖标注的流程。8 个视野数出 406 个核，单视野 28 到 85 个，中位面积 698 像素。',
    cover: 'micro-cover.webp',
    coverAlt: '显微图像中分割出的细胞核轮廓',
    hero: 'micro-fields.webp',
    heroAlt: '8 个视野的分割结果缩略图',
    heroCaption: '8 个视野的原图与分割轮廓。颜色只用于区分相邻细胞核，不代表生物学分类。',
    cardMetric: '8 个视野 · 406 个核',
    cardNote: '单视野 28–85 个，无需标注',
    facts: [
      ['数据', '8 个荧光显微视野（TIFF）'],
      ['结果', '406 个细胞核'],
      ['方法', 'Otsu 阈值 + 距离变换分水岭'],
      ['交付', '计数、面积、密度、5 张图']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '没有标注数据，也能先把数数这件事做对。',
        html: `<p>细胞核计数是很多实验的第一步，但手工数既慢又不一致。深度学习方案需要标注，小实验室往往没有。这个案例用一套经典图像处理流程，先把可复现的基线立起来。</p>
<div class="rc-question"><span>三个问题</span><ul><li>同一套参数能不能跨视野稳定工作？</li><li>粘连的细胞核能不能被分开？</li><li>不同视野的细胞大小和密度差异有多大？</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '同一块板上的 8 个视野。',
        html: `<p>图像来自同一批显微拍摄，文件名保留孔位与视野编号。8 个视野覆盖不同孔位，亮度与对比度有差异，正好用来检验参数是否稳。</p>
${metricTable({
  head: ['项目', '数值', '说明'],
  body: [
    ['视野数', '8', '来自同一批拍摄'],
    ['细胞核总数', '406', '面积 ≥80 像素才计入'],
    ['单视野范围', '28–85', '最低 I23，最高 B12'],
    ['中位面积', '698 像素', '等效直径约 30 像素']
  ]
})}`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '四步，没有一步依赖标注。',
        html: `<ol class="rc-method"><li><b>平滑与阈值。</b>高斯滤波 σ=2，减去 5% 分位后做 Otsu 全局阈值，得到前景掩膜。</li><li><b>形态学清理。</b>开运算与闭运算各 2 次，再填洞，去掉孤立噪点和内部空洞。</li><li><b>分离粘连。</b>对掩膜做 3 次腐蚀得到核芯，标记连通域后用距离变换把核芯生长回原掩膜，避免相邻核被算成一个。</li><li><b>测量。</b>面积小于 80 像素的连通域丢弃；每个核计算面积、等效直径、伸长率和中心坐标。</li></ol>`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '计数稳定，大小差异主要来自视野。',
        html: `<p>8 个视野全部跑通，没有出现整视野失败。细胞核数量从 28 到 85，差异接近三倍，说明密度本身不均匀。</p>
${figure('micro-cover.webp', '单个视野的细胞核分割结果', '绿色轮廓为分割边界，颜色用于区分相邻核。粘连区域被距离变换分开。')}
${figure('micro-density.webp', '8 个视野的细胞核计数', '按数量排序。B12 最多（85），I23 最少（28）。', 'rc-figure-wide')}
<p>面积分布右偏，中位 698 像素。C02 视野明显偏大，中位面积 1,251 像素、平均等效直径 38.8 像素，可能是细胞类型或焦平面不同，不能直接和其他视野合并成一个分布。</p>
${figure('micro-size.webp', '细胞核面积分布', '全部 406 个核的面积直方图。右尾较长，少量大核把均值拉高。', 'rc-figure-wide')}
${figure('micro-fields.webp', '8 个视野的分割结果', '每个视野的原图与轮廓缩略图。亮度差异没有导致整视野丢失。', 'rc-figure-wide')}
<div class="rc-finding"><span>结果解读</span><ul><li>同一套参数跨 8 个视野工作，说明流程对亮度差异有一定容忍度。</li><li>粘连分离依赖腐蚀核芯，核特别密集时仍可能合并，需要在更密的数据上复核。</li><li>C02 的核明显更大，跨视野比较面积前应先确认拍摄条件。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '逐核测量表加 5 张图。',
        html: `<p>每个核的面积、直径、伸长率和坐标都在 CSV 里，图只是汇总视图。</p>${fileList([
          { name: 'out/nuclei_counts.csv', copy: '逐核面积、等效直径、伸长率与中心坐标' },
          { name: 'out/summary.json', copy: '逐视野计数、中位面积、平均直径' },
          { name: 'out/01_raw.png', copy: '原始图像（I01）' },
          { name: 'out/02_segmentation.png', copy: '分割轮廓叠加' },
          { name: 'out/03–05', copy: '面积分布、视野计数、8 视野总览' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '先有可复现的基线，再谈模型。',
        html: `<p>这套流程没有用任何标注，适合作为计数基线：参数固定、结果可复现、失败模式清楚。真正的提升要靠人工标注的子集做验证，而不是继续调参数。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于同一批拍摄、同一染色条件下的相对计数和密度比较。</li><li>更换物镜、曝光或染色后，需要重新确认阈值。</li><li>要报告绝对细胞数时，先用人工计数的小样本估计偏差。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '没有人工标注的金标准，计数误差没有被量化。',
          '只处理二维图像，厚组织或重叠细胞会低估。',
          'Otsu 是全局阈值，背景不均时可能整片丢失。',
          '面积下限 80 像素会漏掉小核或碎片。',
          '不同视野的拍摄条件未完全记录，C02 的尺寸差异原因不明。'
        ])
      }
    ],
    related: ['protein-interface', 'pathology', 'geo-feasibility']
  },
  {
    slug: 'protein-interface',
    file: 'research-case-protein-interface.html',
    domain: '结构生物 · 蛋白设计',
    title: '结合剂界面，稳不稳',
    eyebrow: '从一个复合物结构读出界面质量',
    question: '一个设计出来的结合剂，界面到底靠什么维持，有没有明显的结构问题？',
    homeSummary: '57 对界面作用、2,156.7 Å² 埋藏面积、4 处轻微原子重叠，逐项拆开看。',
    summary:
      '2,275 个重原子、57 对界面作用、埋藏面积 2,156.7 Å²。10 个极性接触撑住方向，4 处轻微范德华重叠需要回看；热点集中在 A58、A77、A80、A82。',
    cover: 'iface-cover.webp',
    coverAlt: '结合剂与靶蛋白的残基接触图',
    hero: 'iface-profile.webp',
    heroAlt: '界面残基的接触数与最近距离剖面',
    heroCaption: '界面残基的接触数与最近原子距离。接触多的残基是后续突变验证的优先位置。',
    cardMetric: '57 对作用 · 2,156.7 Å²',
    cardNote: '4 处轻微重叠需复核',
    facts: [
      ['结构', '靶蛋白 193 aa · 结合剂 83 aa'],
      ['界面', '25 + 23 个残基 · 57 对作用'],
      ['埋藏面积', '2,156.7 Å²'],
      ['结果', '10 个极性接触 · 4 处轻微重叠']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '不看总分，先看界面是怎么撑起来的。',
        html: `<p>蛋白设计工具会给一个总分，但总分不告诉你界面靠什么维持。这个案例只看复合物结构本身：哪些残基在接触、有多少极性作用、埋了多少面积、有没有原子撞在一起。</p>
<div class="rc-question"><span>三个问题</span><ul><li>界面由哪些残基组成，是否集中在少数热点？</li><li>极性接触够不够，还是主要靠疏水堆积？</li><li>有没有明显的范德华重叠，需要回看结构？</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '一个复合物，两条链。',
        html: `<p>结构文件包含两条链：A 链 193 个残基，B 链 83 个残基，共 2,275 个重原子。只保留 ATOM 记录，氢原子不参与几何计算。</p>
${metricTable({
  head: ['项目', '数值', '说明'],
  body: [
    ['重原子', '2,275', '不含氢'],
    ['A 链', '193 个残基', '靶蛋白'],
    ['B 链', '83 个残基', '结合剂'],
    ['判定阈值', '接触 4.5 Å · 氢键 3.6 Å · 重叠 2.0 Å', '统一几何标准']
  ]
})}`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '几何判定，参数全部写死。',
        html: `<ol class="rc-method"><li><b>原子对。</b>用 KD 树找两条链之间距离小于 4.5 Å 的重原子对，作为接触。</li><li><b>界面残基。</b>任一原子参与接触的残基即计入界面，分别统计两条链。</li><li><b>埋藏面积。</b>按 1.4 Å 探针半径计算单体与复合物的溶剂可及面积之差。</li><li><b>极性与重叠。</b>N/O 之间距离小于 3.6 Å 记为极性接触；范德华半径和减去距离超过 2.0 Å 记为重叠。</li><li><b>热点。</b>统计每个界面残基的接触伙伴数与最近距离，找出接触最集中的位置。</li></ol>`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '界面不小，但有两处需要回看。',
        html: `<p>57 对界面作用、2,156.7 Å² 埋藏面积，对一个 83 残基的结合剂来说是正常量级。极性接触 10 个，说明方向性不差。</p>
${figure('iface-cover.webp', '两条链之间的残基接触图', '横纵轴分别是 A 链和 B 链的残基编号，格子颜色表示接触原子对数。接触集中在少数几行几列。', 'rc-figure-wide')}
${figure('iface-profile.webp', '界面残基的接触数与最近距离', '上：每个界面残基的接触原子数；下：最近原子距离。A58、A77、A80、A82 是接触最集中的位置。')}
${metricTable({
  head: ['指标', '数值', '解释'],
  body: [
    ['界面残基', 'A 链 25 · B 链 23', '两条链都有成片接触'],
    ['界面作用对', '57', '距离 <4.5 Å 的原子对'],
    ['埋藏面积', '2,156.7 Å²', '复合物形成后埋掉的溶剂可及面'],
    ['极性接触', '10', 'N/O 距离 <3.6 Å'],
    ['范德华重叠', '4 处', '最大 0.63 Å，属轻微']
  ]
})}
<p>4 处重叠都在 0.29 到 0.63 Å 之间，最大的一处是 A 链 Lys194 的氮与 B 链 Asp7 的氧，距离 2.44 Å。这个量级通常可以通过局部侧链调整消掉，但在静态结构里仍需标注。热点集中在 A58、A77、A80、A82，适合作为后续突变验证的优先位点。</p>
<div class="rc-finding"><span>结果解读</span><ul><li>界面以疏水堆积为主，10 个极性接触提供方向性，整体不算单靠形状贴合。</li><li>4 处轻微重叠不足以否定设计，但说明结构需要做一次局部能量优化。</li><li>热点残基是湿实验突变的优先选择，不是「一定结合」的证明。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '接触表、界面剖面与汇总。',
        html: `<p>逐对接触和逐残基统计都可复核，图只是把表可视化。</p>${fileList([
          { name: 'out/interface_pairs.csv', copy: '57 对界面原子的距离、类型与所属残基' },
          { name: 'out/01_contact_map.png', copy: '两条链的残基接触热图' },
          { name: 'out/02_interface_profile.png', copy: '界面残基接触数与最近距离' },
          { name: 'out/summary.json', copy: '埋藏面积、极性接触、重叠与热点汇总' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '结构上说得通，结合强度还要实验。',
        html: `<p>这份结构没有明显的致命缺陷：界面成片、极性接触够、重叠轻微。但几何合理不等于结合强，亲和力和特异性都必须回到实验。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于设计候选的初筛，先排除界面过小或重叠明显的结构。</li><li>热点残基优先做丙氨酸扫描或饱和突变。</li><li>不要用埋藏面积替代亲和力或热稳定性。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '只有一个静态结构，没有分子动力学或系综采样。',
          '几何阈值是固定值，侧链柔性没有考虑。',
          '范德华重叠不等于真实冲突，力场优化后可能消失。',
          '没有计算结合自由能，也没有实验亲和力。',
          '复合物来源与设计轮次未在结构文件中标注。'
        ])
      }
    ],
    related: ['il7ra-binder', 'microscopy-nuclei', 'hypertension-targets']
  },
  {
    slug: 'geo-feasibility',
    file: 'research-case-geo-feasibility.html',
    domain: '公共数据 · 质量控制',
    title: '一个公共数据集，能不能用',
    eyebrow: '先判数据，再谈分析',
    question: 'GSE25066 这份数据，能不能支撑乳腺癌疗效与生存分析？',
    homeSummary: '508 例、四个中心。五项检查给出「能用」，也给出三条不能碰的红线。',
    summary:
      '508 例、单平台、无重复样本。pCR 488 例可用，生存数据完整；但组织类型和紫杉醇种类按队列整块缺失，HER2 的 IHC 与 mRNA 判定完全不重叠。',
    cover: 'geo-cover.webp',
    coverAlt: 'GSE25066 的队列构成、pCR 比例、随访与缺失热图',
    hero: 'geo-cover.webp',
    heroAlt: 'GSE25066 数据集可行性评估的五面板图',
    heroCaption: '队列构成、各队 pCR 率、随访时间、缺失热图与终点可用数，五个面板来自同一份矩阵。',
    cardMetric: '508 例 · pCR 488 可用',
    cardNote: '三条硬约束写在结论里',
    facts: [
      ['数据', 'GSE25066 · 508 例 · GPL96'],
      ['中心', 'MDACC 313 · ISPY 83 · LBJ 58 · USO 54'],
      ['结局', 'pCR 488 · DRFS 508 · RCB 417'],
      ['结论', '能用，但有三条硬约束']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '不是「有没有数据」，而是「这份数据能回答什么」。',
        html: `<p>公共数据集最常见的坑，是下载完就直接跑分析，跑到一半才发现关键协变量整块缺失。这个案例把可行性评估单独做成一件事：先判断能做什么、不能做什么，再决定要不要投入。</p>
<div class="rc-question"><span>五项检查</span><ul><li>样本与分组：数量够不够，组间是否均衡。</li><li>结局变量：pCR、生存、RCB 各有多少可用。</li><li>平台注释：探针能不能映射到基因。</li><li>批次结构：多中心是否带来技术分层。</li><li>致命缺陷：混入其他疾病、重复样本、随访异常。</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '一次取回元数据、矩阵和平台注释。',
        html: `<p>GSE25066 是一个 SuperSeries，包含两个 SubSeries、四个中心，共 508 例，全部使用 GPL96 平台。除了表达矩阵，还必须拿到平台注释表，否则探针无法落到基因。</p>
${metricTable({
  head: ['队列', '样本数', '占比'],
  body: [
    ['MDACC', '313', '61.6%'],
    ['ISPY', '83', '16.3%'],
    ['LBJ/IN/GEI', '58', '11.4%'],
    ['USO', '54', '10.6%']
  ]
})}
<p class="rc-note">最大队列与最小队列之比为 5.8:1；若要四队等权，每队应为 127 例。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '五项检查，判定写进同一份报告。',
        html: `<ol class="rc-method"><li><b>样本核查。</b>GSM、样本标题和 CEL 文件名三者逐一比对，排除重复上样。</li><li><b>结局清点。</b>分别统计 pCR、DRFS 事件与时间、RCB 分级的可用与缺失。</li><li><b>平台映射。</b>用 GPL96 注释表把 22,283 个探针映射到基因，统计多探针基因。</li><li><b>批次检验。</b>比较同队与跨队的样本相关中位数，并检查芯片级统计量。</li><li><b>红线核查。</b>病种、重复、零随访逐项检查，任何一项不通过就写进结论。</li></ol>
<p class="rc-note">整个评估跑了 35 个执行单元、6 分 54 秒，中间报错 8 次，均由执行端改写后重跑，没有停在等人。</p>`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '能用，但限制写得很具体。',
        html: `<p>pCR 可用 488 例（96.1%），DRFS 508 例全有，RCB 417 例。平台是单一 GPL96，22,283 个探针中 95.2% 能映射到基因，去重后 13,515 个基因。</p>
${figure('geo-cover.webp', 'GSE25066 五面板可行性图', 'A 队列构成；B 各队 pCR 率；C 随访时间；D 变量缺失热图；E 终点可用数。', 'rc-figure-wide')}
<p>批次这一项反而没有问题：同队样本相关中位 0.807，跨队 0.814，跨队略高。四个队列的芯片均值、标准差和 99 分位几乎一致，没有按中心的技术分层。</p>
${figure('geo-missing.webp', '缺失热图与终点可用数', '组织类型缺失全部落在 MDACC，紫杉醇种类在 ISPY 整队缺失；RCB 在 USO 整队缺失。', 'rc-figure-wide')}
${metricTable({
  head: ['变量', '缺失', '分布'],
  body: [
    ['组织类型 tissue', '224 / 508（44.1%）', '全部在 MDACC'],
    ['紫杉醇种类 taxane', '310 / 508（61.0%）', 'ISPY 全缺 + MDACC 227'],
    ['RCB 分级', '91 / 508（17.9%）', 'USO 54 例整队缺失'],
    ['HER2 IHC', '13 / 508（2.6%）', '与 mRNA 判定零重叠']
  ]
})}
<p>最隐蔽的一处是 HER2：IHC 判阳性只有 6 例，mRNA 判阳性 29 例，两套判定交集为 0。这一列在本数据集中基本不可用，涉及 HER2 分层的问题只能退回 mRNA 或 PAM50，样本量都很小。</p>
<div class="rc-finding"><span>结果解读</span><ul><li>「化疗前表达谱能否预测 pCR」「表达谱与 DRFS 的关联」这两类问题，数据可用。</li><li>依赖紫杉醇种类、RCB 分级或 HER2 IHC 分层的问题，不能用，或只能在一两个队里做。</li><li>缺失是按队列整块发生的，不能当随机缺失去填补。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '一份报告加一张五面板图。',
        html: `<p>报告里的每个数字都能回到矩阵和注释表，脚本与中间矩阵一并保留。</p>${fileList([
          { name: 'results/GSE25066_可行性.md', copy: '五项检查、判定与三条硬约束' },
          { name: 'results/GSE25066_分组与缺失.png', copy: '五面板汇总图' },
          { name: 'handoff/gse25066_clinical.json', copy: '508 例的逐样本临床字段' },
          { name: 'run.json', copy: '35 个执行单元，含 8 次失败重试记录' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '先判数据，能省掉后面很多返工。',
        html: `<p>这份数据的价值不在于「大」，而在于结局完整、平台单一、批次干净。真正限制它的是协变量的整块缺失，而不是样本量。</p><div class="rc-advice"><b>使用建议</b><ul><li>把队列标识作为显式分层变量，不要当可忽略的批次。</li><li>用 RCB 做终点时，先接受样本量从 508 降到 417。</li><li>HER2 相关分析改用 mRNA 或 PAM50，并在报告中说明样本量。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '只评估了这一份数据集，结论不能外推到其他 GEO 系列。',
          '没有做差异表达或生存建模，只回答「能不能用」。',
          '缺失机制按队列判断，未做正式的小缺失检验。',
          '没有核对原始 CEL 的探针级信号，只用了 series matrix。',
          '评估基于 2026-11-30 的 GEO 版本，后续更新可能改变字段。'
        ])
      }
    ],
    related: ['breast-immune', 'pancancer', 'microscopy-nuclei']
  },
  {
    slug: 'il7ra-binder',
    file: 'research-case-il7ra-binder.html',
    domain: '蛋白设计 · 结合剂',
    title: 'IL-7Rα 迷你结合蛋白设计',
    eyebrow: '从靶点到 4 个可复核的候选',
    question: '针对 IL-7Rα，能不能设计出长度不到 90 个残基、界面合理的迷你结合蛋白？',
    homeSummary: '4 个候选，最优预测结合能 −51.8 kcal/mol，pLDDT 0.90，界面 18 个残基。',
    summary:
      'BindCraft 四阶段流程，从靶点热点出发生成骨架、序列和复合物，再按 pLDDT、iPTM、结合能、形状互补和界面氢键过滤，最后留下 4 个候选。全部为计算预测，尚无实验验证。',
    cover: 'il7ra-cover.webp',
    coverAlt: '四个 IL-7Rα 迷你结合蛋白候选的指标对比',
    hero: 'il7ra-metrics.webp',
    heroAlt: '四个候选的结合能与置信度对比',
    heroCaption: '左：预测结合能；右：pLDDT 与 iPTM。四个候选都通过了预设过滤阈值。',
    cardMetric: '4 个候选 · dG −51.8',
    cardNote: 'pLDDT 0.90 · 尚无湿实验',
    facts: [
      ['靶点', 'IL-7Rα（IL7RA）'],
      ['方法', 'BindCraft 四阶段设计'],
      ['候选', '4 个 · 长度 80–85 aa'],
      ['最优', 'dG −51.83 · pLDDT 0.90 · iPTM 0.81']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '先拿到可复核的候选，再谈实验。',
        html: `<p>迷你结合蛋白的优势是尺寸小、可表达、易改造，难点是界面小、亲和力不容易做上去。这个案例把设计流程完整跑一遍，输出的是可复核的结构和指标，而不是一句「设计成功」。</p>
<div class="rc-question"><span>三个问题</span><ul><li>针对指定热点，能不能生成稳定的迷你结合蛋白骨架？</li><li>复合物界面的置信度和结合能是否达标？</li><li>候选之间的差异在哪里，下一步该验证哪一个？</li></ul></div>`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '一个靶点结构，四个热点残基。',
        html: `<p>输入是 IL-7Rα 的靶点结构和指定热点（A58、A77、A80、A82）。设计流程只在这些热点附近生成结合界面，避免盲目对接。</p>
${metricTable({
  head: ['项目', '设置', '说明'],
  body: [
    ['靶点', 'IL-7Rα', '单链靶点结构'],
    ['热点', 'A58 / A77 / A80 / A82', '界面生成的约束位置'],
    ['骨架长度', '80–85 aa', '迷你结合蛋白'],
    ['流程', 'BindCraft 四阶段', '骨架生成、序列设计、复合物预测、过滤']
  ]
})}`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '生成、设计、预测、过滤。',
        html: `<ol class="rc-method"><li><b>骨架生成。</b>在热点周围生成大量候选骨架，只保留能与靶点形成连续界面的构型。</li><li><b>序列设计。</b>用 ProteinMPNN 为每个骨架生成多条序列，控制螺旋含量与疏水暴露。</li><li><b>复合物预测。</b>用 AlphaFold2 预测结合剂-靶点复合物，得到 pLDDT、iPTM、PAE 和界面指标。</li><li><b>过滤。</b>按 pLDDT、iPTM、结合能、形状互补、界面氢键和热点 RMSD 设阈值，逐轮淘汰。</li><li><b>输出。</b>保留 4 个候选的序列、结构、逐项指标和排名。</li></ol>`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '四个候选，差异主要在结合能和界面。',
        html: `<p>四个候选长度 80 到 85 个残基，pLDDT 都在 0.89 以上，iPTM 0.79 到 0.81。排名第一的候选结合能最低，界面氢键 3 个，热点 RMSD 1.11 Å。</p>
${figure('il7ra-cover.webp', '四个候选的指标对比', '原始设计输出的指标汇总。四个候选在置信度上接近，差异主要在结合能与形状互补。', 'rc-figure-wide')}
${metricTable({
  head: ['排名', '长度', 'pLDDT', 'iPTM', 'dG (kcal/mol)', '界面残基', '氢键'],
  body: [
    ['1', '85', '0.90', '0.81', '−51.83', '18', '3'],
    ['2', '85', '0.89', '0.80', '−47.28', '17', '3.5'],
    ['3', '80', '0.91', '0.79', '−41.87', '19.5', '3.5'],
    ['4', '80', '0.91', '0.79', '−47.73', '17.5', '3.5']
  ]
})}
${figure('il7ra-metrics.webp', '结合能与置信度对比', '左：预测结合能，越负越好；右：pLDDT 与 iPTM。排名 1 的结合能最低，排名 3/4 的置信度略高。')}
<div class="rc-finding"><span>结果解读</span><ul><li>四个候选都通过了预设过滤，但没有一个在全部指标上同时领先。</li><li>排名 1 的结合能最好，排名 3/4 的 pLDDT 更高，选哪个取决于后续实验更看重亲和力还是稳定性。</li><li>这些都是预测值，不能替代表达、结合和亲和力实验。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '候选表、序列和复合物结构。',
        html: `<p>每个候选的序列、指标和结构都在同一目录，可以直接进入下一轮筛选。</p>${fileList([
          { name: 'results/candidates.csv', copy: '4 个候选的序列与逐项指标' },
          { name: 'results/candidates.md', copy: '候选对比表' },
          { name: 'results/rank1_complex.pdb', copy: '排名 1 的结合剂-靶点复合物' },
          { name: 'results/p12_final_design_stats.csv', copy: '设计与过滤阶段的完整统计' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '设计流程跑通，实验还没开始。',
        html: `<p>这份结果说明流程能产出结构合理、指标达标的候选，但离「能用」还差表达、纯化、结合测定和亲和力优化。</p><div class="rc-advice"><b>使用建议</b><ul><li>优先合成排名 1 和排名 3，一个看亲和力，一个看稳定性。</li><li>先做小规模表达与结合筛选，再谈亲和力成熟。</li><li>把预测指标当作筛选依据，不要当作结论。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '全部为计算预测，没有表达、结合或亲和力实验。',
          'AlphaFold2 的置信度不等于真实结构，界面预测尤其如此。',
          '没有做分子动力学，界面稳定性未知。',
          '没有评估免疫原性和可开发性。',
          '候选数量少，不能用来估计设计成功率。'
        ])
      }
    ],
    related: ['protein-interface', 'hypertension-targets', 'geo-feasibility']
  }
];