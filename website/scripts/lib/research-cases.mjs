import { extraCases, extraImageSizes } from './research-cases-extra.mjs';

const asset = (name) => `assets/research-cases/${name}`;

export const researchCaseImageSize = {
  'pathology-cover.webp': [1700, 1102],
  'spatial-cover.webp': [1900, 959],
  'singlecell-cover.webp': [1700, 1294],
  'pancancer-cover.webp': [1600, 879],
  'soma-spatial-window.webp': [1600, 1167],
  'soma-pathology-window.webp': [1600, 1167],
  'soma-pancancer-window.webp': [1600, 1167],
  'pathology-domains.webp': [1700, 870],
  'pathology-roc.webp': [1400, 1222],
  'pathology-confusion.webp': [1200, 1008],
  'spatial-heatmap.webp': [1400, 966],
  'spatial-signatures.webp': [1700, 1580],
  'spatial-neighborhood.webp': [1300, 1095],
  'singlecell-dotplot.webp': [1700, 858],
  'singlecell-treatment.webp': [1500, 574],
  'pancancer-km.webp': [1900, 424],
  'pancancer-heatmap.webp': [1500, 693]
};

Object.assign(researchCaseImageSize, extraImageSizes);

const imageSizeAttributes = (name) => {
  const size = researchCaseImageSize[name];
  return size ? ` width="${size[0]}" height="${size[1]}"` : '';
};

const figure = (name, alt, caption, className = '') =>
  `<figure class="rc-figure${className ? ` ${className}` : ''}"><img src="${asset(name)}" alt="${alt}"${imageSizeAttributes(name)} loading="lazy" decoding="async" /><figcaption>${caption}</figcaption></figure>`;

const metricTable = (rows) =>
  `<div class="rc-table-wrap"><table class="rc-table"><thead><tr>${rows.head.map((cell) => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${rows.body
    .map((row) => `<tr>${row.map((cell, index) => `<td${index === 0 ? ' class="rc-table-key"' : ''}>${cell}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;

const runSteps = (steps) =>
  `<div class="rc-run-steps">${steps
    .map(
      (step) =>
        `<article><span>${step.number}</span><h3>${step.title}</h3><p>${step.copy}</p></article>`
    )
    .join('')}</div>`;

const fileList = (files) =>
  `<ul class="rc-files">${files.map((file) => `<li><code>${file.name}</code><span>${file.copy}</span></li>`).join('')}</ul>`;

const limitList = (items) =>
  `<ul class="rc-limits">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;

const flowList = (steps) =>
  `<ol class="rc-flow">${steps.map((step) => `<li>${step}</li>`).join('')}</ol>`;

const baseCases = [
  {
    slug: 'pathology',
    file: 'research-case-pathology.html',
    domain: '病理 · 空间组学',
    title: '病理切片 AI 分区',
    eyebrow: '从 H&E 形态复现分子区域',
    question: '只看一张 H&E 切片，模型能在多大程度上复现空间转录组定义的组织区域？',
    homeSummary: '用一张 H&E 切片识别组织区域，同时说明哪些类型判断可靠、哪些还不行。',
    summary:
      '3,795 个 spot、402 维形态特征、5 类组织区域。模型对肿瘤上皮的排序能力最好，免疫区域几乎无法从形态区分。结果按五类区域分别报告。',
    cover: 'pathology-cover.webp',
    coverAlt: '乳腺癌 H&E 切片中五类组织区域的代表性 tile',
    hero: 'pathology-domains.webp',
    heroAlt: '空间转录组真实区域与 H&E 形态学预测的区域对照图',
    heroCaption: '左：表达 signature 定义的真实区域；右：只看 H&E 形态的模型预测。',
    cardMetric: '肿瘤上皮 AUC 0.836',
    cardNote: '免疫类 AUC 0.504，接近随机',
    facts: [
      ['数据', '10x Visium 人乳腺癌 Block A Section 1'],
      ['样本量', '3,795 个 spot · 5 类组织区域'],
      ['方法', '402 维 H&E 特征 · 空间块交叉验证'],
      ['结果', '准确率 52.5% · 宏平均 AUC 0.729']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '评估 H&E 形态学能否复现空间转录组的组织区域。',
        html: `<p>这张切片来自 10x Genomics 人乳腺癌 Visium。数据里既有 H&E 图像，也有每个 spot 的空间表达标签。我们只从 H&E 提取形态特征，再把预测放回同一张切片，看看哪些区域能从形态上认出来，哪些不能。</p>
<div class="rc-question"><span>研究目标</span><ul><li>建立从 64×64 H&E tile 到五类组织区域的分类基线。</li><li>用空间块交叉验证，避免相邻 tile 把答案泄露给模型。</li><li>按区域报告排序能力与召回率，明确哪些结果可以用于后续筛选。</li></ul></div>
<div class="rc-question"><span>拟解决的关键问题</span><ul><li>不看表达量，只凭 H&E 形态，能区分哪几类组织区域？</li><li>模型在哪些区域可靠，哪些区域接近随机？</li><li>单切片和推导标签，会把结论限制在哪里？</li></ul></div>`
      },
      {
        id: 'background',
        kicker: '研究背景',
        title: 'H&E 切片比空间转录组更易获得。',
        html: `<p>空间转录组能给出分子层面的组织分区，但成本高、通量有限。H&E 是病理科的常规流程，几乎每个项目都会留下切片。如果形态特征能稳定找回一部分区域，就可以先做切片初筛，再决定把分子检测放在哪里。</p>
<p>难点在于不同区域的可分性并不一样。肿瘤和基质往往有清楚的形态边界，免疫细胞在 64×64 tile 内不一定形成可辨结构。总体准确率会把这种差异平均掉，所以这里逐类报告。</p>`
      },
      {
        id: 'flow',
        kicker: '分析流程',
        html: `<p>整条流程只使用 H&E 和原始区域标签，表达量不进入模型。</p>${flowList([
          '按 spot 坐标从 H&E 中裁出 64×64 tile，并与五类区域标签逐一对齐。',
          '提取颜色、纹理、边缘、连通域和染色分离等 402 维形态特征。',
          '按 420×420 像素空间块做五折交叉验证，同一块的 spot 不跨训练集和测试集。',
          '每折剔除与测试 spot 相距 34 像素以内的训练样本，降低相邻 tile 的信息泄漏。',
          '拼接五折折外概率，计算逐类 AUC、召回率和混淆矩阵，再把预测放回切片检查空间结构。'
        ])}`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '10x Genomics 人乳腺癌 Visium 切片。',
        html: `<p>数据来自 10x Genomics 公共 Visium 人乳腺癌 Block A Section 1。高分辨率 H&E 为 2000×2000 像素，spot 坐标、scalefactors 和区域标签都来自同一张芯片。区域标签由表达 signature 加置信门槛推导，并不是病理学家逐区勾画。</p>
<div class="rc-data-grid"><div><b>3,795</b><span>个 spot 全部进入分析</span></div><div><b>402</b><span>维形态特征</span></div><div><b>5</b><span>类组织区域</span></div><div><b>19</b><span>个 420×420 像素空间块</span></div></div>
<p class="rc-note">区域构成：肿瘤上皮 1,250（32.9%）、免疫 210（5.5%）、基质 633（16.7%）、内皮 215（5.7%）、混合/无主导程序 1,487（39.2%）。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '提取形态特征并按空间块做交叉验证。',
        html: `<ol class="rc-method"><li><b>特征提取。</b>每个 spot 取 64×64 tile，提取 RGB 网格统计、灰度缩略图、梯度与熵、H&E 染色分离、连通域形态和 LBP 纹理，共 402 维。表达量、空间坐标和标签都不进入特征。</li><li><b>空间块交叉验证。</b>按 420×420 像素空间块分组，做 5 折 GroupKFold，保证同一空间块的 spot 不跨训练与测试；每折再剔除距离测试 spot 34 像素以内的训练样本，降低相邻 tile 重叠带来的信息泄漏。</li><li><b>模型与评估。</b>使用 HistGradientBoosting，按类别频率反比加权。五折折外概率拼接后，一次性计算准确率、宏平均 AUC、逐类 AUC、召回率和混淆矩阵。</li><li><b>空间复核。</b>把预测概率和区域标签放回 H&E 坐标，检查大尺度结构是否被复现，并用最高置信度的 tile 检查模型关注的组织特征。</li></ol>`
      },
      {
        id: 'run',
        kicker: '用户操作教程',
        title: '四步完成一次可复核的运行。',
        html: `<p>案例已经准备好输入和参数。打开项目后，先核对切片、坐标和标签是否来自同一张芯片，再开始运行。</p>
${runSteps([
          {
            number: '01',
            title: '新建研究',
            copy: '在 Soma 中新建研究，按下面的数据清单载入 H&E、spot 坐标和区域标签，确认三者已经对齐。'
          },
          {
            number: '02',
            title: '核对输入',
            copy: '检查 64×64 tile、3,795 个 spot 和五类标签；39.2% 的混合区域会保留，不强行分配。'
          },
          {
            number: '03',
            title: '执行分析',
            copy: '按空间块完成五折训练与预测，同时生成 ROC、混淆矩阵和空间域图。'
          },
          {
            number: '04',
            title: '检查交付',
            copy: '逐项打开指标、逐 spot 概率、图件和完整报告；需要复核时直接查看原图。'
          }
        ])}`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '肿瘤上皮可分而免疫区域接近随机。',
        html: `<p>先看每一类，再看总体。肿瘤上皮的排序能力最好；免疫区域几乎无法从形态上区分。总体准确率只作为辅助指标。</p>
${figure('pathology-domains.webp', '真实空间域与模型预测的空间域对照', '真实区域（左）与模型预测（右）共用同一张 H&E 背景。大尺度肿瘤块被复现，但预测的肿瘤区向上方扩展，内皮也被过量标注。', 'rc-figure-wide')}
<div class="rc-metrics"><div><b>52.5%</b><span>总体准确率</span><small>1,994 / 3,795</small></div><div><b>0.729</b><span>宏平均 AUC</span><small>one-vs-rest</small></div><div><b>+13.4</b><span>高于多数类基线</span><small>基线 39.2%</small></div><div><b>0.836</b><span>肿瘤上皮 AUC</span><small>表现最好</small></div></div>
${metricTable({
  head: ['空间域', 'spot 数', '每类 AUC', '召回率', '解释'],
  body: [
    ['肿瘤上皮', '1,250', '0.836', '69.9%', '大尺度癌区能被形态学复现'],
    ['基质', '633', '0.749', '40.6%', '有排序能力，但与内皮混淆'],
    ['内皮', '215', '0.797', '30.7%', '排序尚可，召回偏低'],
    ['混合/无主导', '1,487', '0.762', '53.0%', '形态上本就不对应单一类型'],
    ['免疫', '210', '0.504', '4.3%', '接近随机，不能用于筛查']
  ]
})}
<div class="rc-figure-pair">${figure('pathology-roc.webp', '五类组织区域的 ROC 曲线', '五条 one-vs-rest ROC。肿瘤上皮 0.84 明显高于其他类；免疫 0.50 几乎贴住对角线。')}${figure('pathology-confusion.webp', '行归一化的混淆矩阵', '免疫行对角线仅 0.04；内皮有 34.4% 被判为基质，是准确率只有约一半的直观来源。')}</div>
<div class="rc-finding"><span>结果解读</span><ul><li>肿瘤上皮：AUC 0.836、召回 69.9%。大尺度癌区能被形态学找回，适合做切片初筛。</li><li>免疫：AUC 0.504、召回 4.3%，与随机排序没有实质差别，不应进入下游判断。</li><li>基质和内皮有一定排序能力，但彼此容易混淆；模型给出的是区域倾向，不是病理诊断。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '结果文件与复现路径。',
        html: `<p>运行结束后，逐 spot 概率、指标、图件和报告都留在项目里。</p>${fileList([
          { name: 'results/metrics.json', copy: '总体准确率、宏平均 AUC、逐类指标与混淆矩阵' },
          { name: 'results/predictions.csv', copy: '3,795 个 spot 的折外概率与预测标签' },
          { name: 'results/figures/', copy: '5 张图 × SVG/PNG，共 10 个文件' },
          { name: 'results/soma-run-report.md', copy: '数据、方法、指标、图件说明与边界' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '可作形态学基线但不能替代病理诊断。',
        html: `<p>这组结果说明，H&E 形态足以找回一部分肿瘤和基质区域，但还不足以识别免疫区域。更合适的用法是先缩小需要分子验证的范围，而不是替代病理判读。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于切片初筛、区域抽样和形态学基线比较。</li><li>换到真实项目时，补充多切片、多中心和染色归一化，并让病理医生复核。</li><li>不要用于诊断、分级、预后或治疗决策。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '只有一张切片，没有外部队列或扫描仪批次验证，结果不能外推到乳腺癌总体。',
          '区域标签由表达 signature 推导，不是病理金标准；39.2% 的混合区域本身就构成性能上限。',
          '模型只使用单尺度 64×64 tile，没有多尺度、邻域聚合或全切片上下文。',
          '手工形态特征对不同染色条件敏感，本案例没有做逐切片染色归一化。',
          '用途限于研究中的形态学基线，不构成临床诊断、分级、预后或治疗建议。'
        ])
      }
    ],
    workspace: {
      projectImage: 'soma-pathology-window.webp',
      projectAlt: 'Soma 项目窗口：左侧为项目列表，中间为病理切片案例的会话与运行结论，右侧为结果文件',
      projectCaption: 'Soma 项目窗口。项目、运行结论和结果文件都留在同一次运行里。'
    },
    related: ['spatial', 'single-cell', 'pancancer']
  },
  {
    slug: 'spatial',
    file: 'research-case-spatial.html',
    domain: '空间转录组',
    title: '空间转录组肿瘤微环境',
    eyebrow: '一张切片上的组织分区',
    question: '一张乳腺癌 Visium 切片，能不能把肿瘤、免疫、基质和血管区域分开？',
    homeSummary: '把乳腺癌切片分成肿瘤、免疫、基质和血管区域，观察它们在组织中的分布。',
    summary:
      '3,795 个 spot、14 个 Leiden 簇、5 个空间域。肿瘤与基质在空间上相互排斥，免疫呈斑片状分布，39.2% 的 spot 没有单一主导程序。',
    cover: 'spatial-cover.webp',
    coverAlt: '乳腺癌 Visium 切片的 Leiden 聚类与空间域注释',
    hero: 'spatial-cover.webp',
    heroAlt: '乳腺癌 Visium 切片的 14 个 Leiden 簇与 5 个空间域',
    heroCaption: '左：14 个 Leiden 簇；右：归并后的 5 个空间域。',
    cardMetric: '5 个空间域 · 3,795 spot',
    cardNote: '肿瘤 32.9% · 免疫 5.5% · 混合 39.2%',
    facts: [
      ['数据', '10x Visium 人乳腺癌 Block A Section 1'],
      ['样本量', '3,795 个 spot · 19,690 个基因'],
      ['方法', 'Leiden 聚类 · signature 注释 · 邻域置换'],
      ['结果', '14 个簇 → 5 个空间域']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '把 Visium spot 归并为可解释的组织区域。',
        html: `<p>这是一张人乳腺癌 Visium 切片。我们先按表达把 3,795 个 spot 聚成转录组簇，再用四类 signature 和空间邻接关系给簇命名。无法明确归类的部分保留为混合，不强行贴标签。</p>
<div class="rc-question"><span>研究目标</span><ul><li>从 14 个 Leiden 簇中得到可解释的空间域。</li><li>描述肿瘤、免疫、基质和内皮在切片上的分布与邻接关系。</li><li>把无法归类的 spot 单独保留，并解释它代表什么。</li></ul></div>
<div class="rc-question"><span>拟解决的关键问题</span><ul><li>14 个转录组簇能否归并为稳定的组织区域？</li><li>肿瘤、免疫、基质和内皮在空间上如何相邻？</li><li>39.2% 的混合区域，是分析失败还是真实的不确定性？</li></ul></div>`
      },
      {
        id: 'background',
        kicker: '研究背景',
        title: '聚类结构不等于组织区域。',
        html: `<p>空间转录组保留了组织坐标，但每个 spot 仍包含多个细胞。聚类回答的是“哪些 spot 表达相近”，命名回答的是“这片组织是什么”。如果直接把每个簇都贴上组织标签，混合区域的不确定性就会被藏起来。</p>
<p>这里把两件事分开：先让数据自己形成结构，再用 signature 得分和邻域关系统一命名。</p>`
      },
      {
        id: 'flow',
        kicker: '分析流程',
        html: `<p>从原始矩阵到空间域，每一步都能回到切片坐标。</p>${flowList([
          '读取表达矩阵、spot 坐标、scalefactors 和 H&E，先确认四者在同一张芯片上对齐。',
          '过滤低质量 spot，完成归一化、log1p 和高变基因筛选。',
          '运行 PCA、近邻图和 Leiden 聚类，保留 14 个转录组簇。',
          '计算四类 signature 得分，只有最高分和领先幅度都过阈值时才命名，否则记为混合。',
          '用 Visium 六邻接关系检查域共现，再用 marker 热图复核每个域的转录组依据。'
        ])}`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '同一张芯片上的表达矩阵、坐标和 H&E 图像。',
        html: `<p>数据来自 10x Genomics 公共 Visium 人乳腺癌 Block A Section 1。原始矩阵包含 3,798 个组织内 spot × 36,601 个基因；H&E 高分辨率图像、spot 坐标和 scalefactors 来自同一张芯片。</p>
<div class="rc-data-grid"><div><b>3,795</b><span>质控后 spot</span></div><div><b>19,690</b><span>质控后基因</span></div><div><b>20,778</b><span>中位 counts / spot</span></div><div><b>3.50%</b><span>中位线粒体比例</span></div></div>
<p class="rc-note">质控剔除 3 个低质量 spot（0.1%）；保留 spot 的中位基因数为 6,030。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '先聚类再用 signature 和邻域关系命名。',
        html: `<ol class="rc-method"><li><b>预处理。</b>counts 按每 spot 10,000 归一化并 log1p；选择 3,000 个高变基因，z-score 标准化。</li><li><b>降维聚类。</b>PCA 30 维，取前 25 个 PC 用于近邻图，kNN k=15，Leiden resolution=1.0，得到 14 个簇。</li><li><b>Signature 注释。</b>对每个簇计算肿瘤上皮、免疫、基质、内皮四类 signature 的平均得分，并在簇间做 z-score；只有最高 z≥0.5 且领先次高 ≥0.25 时才赋标签，否则记为“混合/无主导程序”。</li><li><b>空间复核。</b>以 Visium 六邻接关系统计域共现，500 次标签置换计算邻域富集 z-score；再用 Wilcoxon marker 和热图检查域定义是否有转录组依据。</li></ol>`
      },
      {
        id: 'run',
        kicker: '用户操作教程',
        title: '四步把表达矩阵读成空间域。',
        html: `<p>按下面步骤复现时，先核对矩阵、坐标和图像是否对应，再按固定参数运行。</p>
${runSteps([
          {
            number: '01',
            title: '新建研究',
            copy: '新建空间转录组研究，载入表达矩阵、spot 坐标、scalefactors 和 H&E 图像。'
          },
          {
            number: '02',
            title: '核对输入',
            copy: '确认 3,795 个 spot、19,690 个基因和 14 个聚类结果，先看清混合区域的判定规则。'
          },
          {
            number: '03',
            title: '执行分析',
            copy: '完成聚类、signature 注释、邻域置换和 marker 热图，不跳过空间复核。'
          },
          {
            number: '04',
            title: '检查交付',
            copy: '打开空间域图、组成表、邻域统计和完整报告，核对结果与切片位置是否一致。'
          }
        ])}`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '14 个簇归并为 5 个空间域。',
        html: `<p>把域标签放回切片后，肿瘤、免疫、基质和内皮的空间关系就清楚了。域组成和邻接统计如下。</p>
${figure('spatial-cover.webp', '乳腺癌 Visium 切片的 14 个 Leiden 簇与 5 个空间域', '左：14 个 Leiden 簇；右：归并后的 5 个空间域。肿瘤与免疫/基质高值区在空间上互补，混合区域不强行归入单一类型。', 'rc-figure-wide')}
<div class="rc-metrics"><div><b>14</b><span>Leiden 簇</span><small>resolution 1.0</small></div><div><b>5</b><span>空间域</span><small>含混合类</small></div><div><b>91.8%</b><span>spot 落在组织上</span><small>组织面积占 42.8%</small></div><div><b>0.73</b><span>域一致度</span><small>随机期望 0.30</small></div></div>
${metricTable({
  head: ['空间域', 'spot 数', '比例', '空间分布'],
  body: [
    ['肿瘤上皮', '1,250', '32.9%', '集中于切片下半部与中左部'],
    ['免疫', '210', '5.5%', '斑片状，符合淋巴细胞聚集'],
    ['基质', '633', '16.7%', '下部右侧至右下缘，与肿瘤域交错'],
    ['内皮', '215', '5.7%', '中部偏右的斑片/短条带，偏血管周'],
    ['混合/无主导', '1,487', '39.2%', '无单一 signature 在簇间领先']
  ]
})}
${figure('spatial-heatmap.webp', '各簇代表性 marker 的簇水平表达', '列是 Leiden 簇，行是各簇的代表性 marker；色阶为该簇内的平均表达（z-score），用来核对簇的身份。', 'rc-figure-wide')}
<div class="rc-figure-pair">${figure('spatial-signatures.webp', '四类 signature 的空间分布', '肿瘤上皮、免疫、基质、内皮四类得分在 H&E 上的空间分布。肿瘤与免疫/基质高值区互补。')}${figure('spatial-neighborhood.webp', '空间邻域富集矩阵', '对角元最小 26.3，说明各域高度自聚集；跨簇 89% 为负，说明切片尺度上以相互排斥为主。')}</div>
<div class="rc-finding"><span>结果解读</span><ul><li>肿瘤与免疫/基质区域在空间上互补，域一致度 0.73，随机期望为 0.30。</li><li>免疫域呈斑片状，符合肿瘤内淋巴细胞聚集；最小的免疫簇只有 14 个 spot，代表性有限。</li><li>“混合/无主导程序”不是“无肿瘤”。这些 spot 的肿瘤得分接近组织均值，只是没有在簇间比较中领先。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '空间域、组成和邻域统计。',
        html: `<p>每个 spot 的域标签、QC 指标、marker、邻域统计和图件都留在项目中。</p>${fileList([
          { name: 'results/summary.json', copy: '质控、聚类、域组成、signature 与参数' },
          { name: 'results/composition.csv', copy: '每个 Leiden 簇与空间域的 spot 组成' },
          { name: 'results/marker-heatmap.png', copy: '各簇前 4 个 marker 的簇水平表达' },
          { name: 'results/neighborhood-enrichment.png', copy: '域两两邻接的置换 z-score' },
          { name: 'results/soma-run-report.md', copy: '数据、方法、结果说明与边界' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '可以描述空间结构但不能外推到癌种总体。',
        html: `<p>这张切片里，肿瘤与免疫/基质区域相互补位，免疫更像局部斑片，内皮域较小且偏血管周。它能支持对这块组织的描述，但还不足以代表乳腺癌总体。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于空间域描述、区域抽样、后续去卷积和靶向区域选择。</li><li>换到真实项目时，增加多切片、多样本和病理复核，再做组间比较。</li><li>报告域比例时同时保留“混合/无主导”比例。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '只有一张切片和一个样本，域命名也是描述性的，未经病理学家逐区判读，不能外推为乳腺癌总体规律。',
          '没有做去卷积，只能给出“主导信号”，不能给出每个 spot 的细胞类型比例；“混合”不等于“无细胞”。',
          'z≥0.5、领先 0.25 和 Leiden resolution 都是固定规则，改变阈值会改变混合比例。',
          'signature 依赖基因集；本案例的内皮基因集偏血管内皮，不能区分淋巴内皮。',
          '邻域置换没有处理空间自相关，z 值应看符号和相对大小，不能当作标准化效应量。'
        ])
      }
    ],
    workspace: {
      projectImage: 'soma-spatial-window.webp',
      projectAlt: 'Soma 项目窗口：左侧为项目列表，中间为空间转录组案例的会话与运行结论，右侧为结果文件',
      projectCaption: 'Soma 项目窗口。从聚类到空间域，结果、报告和图件都在同一个项目里。'
    },
    related: ['pathology', 'single-cell', 'pancancer']
  },
  {
    slug: 'single-cell',
    file: 'research-case-single-cell.html',
    domain: '单细胞',
    title: '肿瘤单细胞免疫图谱',
    eyebrow: '黑色素瘤微环境的九类细胞',
    question: '7,186 个黑色素瘤细胞、32 个样本，能还原出怎样的肿瘤生态系统？',
    homeSummary: '从黑色素瘤单细胞数据整理出九类细胞，检查分类结果和标记基因是否吻合。',
    summary:
      '6,879 个细胞通过质控，得到 9 类细胞。恶性细胞 29.3%，CD8 T 25.6%；31 个 Leiden 簇与源注释的 ARI 0.302、NMI 0.564，marker 格局与标签一致。',
    cover: 'singlecell-cover.webp',
    coverAlt: '黑色素瘤单细胞数据的 UMAP 细胞类型图',
    hero: 'singlecell-cover.webp',
    heroAlt: '黑色素瘤单细胞数据的 UMAP 细胞类型图',
    heroCaption: '6,879 个细胞，颜色为 GSE115978 随数据发布的细胞类型注释。',
    cardMetric: '6,879 细胞 · 9 类',
    cardNote: '恶性 29.3% · CD8 T 25.6%',
    facts: [
      ['数据', 'GSE115978 黑色素瘤 scRNA-seq'],
      ['样本量', '6,879 个细胞 · 32 个样本'],
      ['方法', 'scanpy · Leiden · marker 核对'],
      ['结果', '9 类细胞 · 31 个 Leiden 簇']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '核对源注释、聚类结构和治疗背景下的细胞组成。',
        html: `<p>这份数据来自 GSE115978，包含 32 个黑色素瘤样本和 7,186 个细胞。我们先检查发布者给出的九类细胞是否有 marker 支持，再看 Leiden 聚类能否复现这些标签，最后回到治疗背景解释组成差异。</p>
<div class="rc-question"><span>研究目标</span><ul><li>核对九类细胞的谱系 marker 与源注释是否一致。</li><li>评估 Leiden 聚类与源标签的一致度，找出混合的亚群。</li><li>描述治疗前后的细胞组成，不把观察性差异解释成疗效。</li></ul></div>
<div class="rc-question"><span>拟解决的关键问题</span><ul><li>九类细胞的 marker 是否支持源注释？</li><li>无监督聚类能复现多少源标签，T 细胞亚群是否连续？</li><li>治疗前后的组成差异，能说明治疗效应吗？</li></ul></div>`
      },
      {
        id: 'background',
        kicker: '研究背景',
        title: '一张 UMAP 同时涉及标签、结构和样本背景。',
        html: `<p>肿瘤单细胞数据常把三件事放在一张图上：细胞类型标签、无监督聚类和样本背景。标签来自谁、聚类是否复现标签、治疗前后差异能否归因于治疗，是三个不同层次的问题。</p>
<p>如果只盯着一张 UMAP，很容易把聚类边界当成新的细胞类型，或把样本差异说成治疗效应。因此这里先核身份，再看结构，最后才描述治疗背景。</p>`
      },
      {
        id: 'flow',
        kicker: '分析流程',
        html: `<p>分析分成身份核对、结构检查和样本背景三步。</p>${flowList([
          '读取表达矩阵、源注释和样本信息，排除 307 个标签为 <code>?</code> 的未定类细胞。',
          '完成归一化、log1p、高变基因筛选、PCA、近邻图和 UMAP。',
          '运行 Leiden resolution=1.0，得到 31 个簇；聚类只用于检查结构。',
          '计算 ARI、NMI 和每簇纯度，比较无监督结构与源标签。',
          '用谱系 marker 点图核对九类细胞，再按治疗背景汇总细胞组成。'
        ])}`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: 'GSE115978 黑色素瘤单细胞数据。',
        html: `<p>数据来自 GEO GSE115978 人黑色素瘤单细胞 RNA-seq（Jerby-Arnon 等，Cell 2018）。原始矩阵为 7,186 个细胞 × 23,686 个基因，细胞类型、样本和治疗分组均来自随数据发布的注释文件。</p>
<div class="rc-data-grid"><div><b>7,186</b><span>原始细胞</span></div><div><b>32</b><span>样本</span></div><div><b>6,879</b><span>质控后细胞</span></div><div><b>22,411</b><span>质控后基因</span></div></div>
<p class="rc-note">排除 307 个源标签为 <code>?</code> 的未定类细胞。中位每细胞 4,114 个基因、275,970 counts。该矩阵不含 MT- 线粒体基因，线粒体比例质控在本数据上不可用；质控未额外剔除细胞。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '先验证标签再检查聚类结构。',
        html: `<ol class="rc-method"><li><b>预处理。</b>每细胞总量缩放到 10,000 counts，log1p 转换；保留原始 counts 层。</li><li><b>降维聚类。</b>选择 2,000 个高变基因，PCA 30 维，15 近邻图，UMAP；Leiden resolution=1.0 得到 31 个簇。聚类只用于检查结构，不用于重新定义细胞类型。</li><li><b>一致性评估。</b>计算 Leiden 聚类与源注释的 ARI、NMI，以及每个簇的多数类型与纯度。</li><li><b>Marker 核对。</b>统计每类细胞的谱系 marker 平均表达与检出比例，生成点图；这是对源标签的合理性检查，不是重新注释。</li><li><b>治疗背景。</b>按 <code>treatment.group</code> 汇总细胞组成，只作观察性描述。</li></ol>`
      },
      {
        id: 'run',
        kicker: '用户操作教程',
        title: '四步把表达矩阵读成细胞图谱。',
        html: `<p>按下面步骤复现时，先核对细胞、基因和注释是否一一对应，再开始运行。</p>
${runSteps([
          {
            number: '01',
            title: '新建研究',
            copy: '新建单细胞研究，载入表达矩阵和源注释，确认细胞条形码与样本信息一致。'
          },
          {
            number: '02',
            title: '核对输入',
            copy: '确认 7,186 个原始细胞、32 个样本和九类源标签，排除未定类细胞后开始。'
          },
          {
            number: '03',
            title: '执行分析',
            copy: '运行标准单细胞流程，同时计算 ARI/NMI、簇纯度和 marker 点图。'
          },
          {
            number: '04',
            title: '检查交付',
            copy: '打开 UMAP、组成表、marker 点图和完整报告；治疗比较只作观察性描述。'
          }
        ])}`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: '9 类细胞与 31 个 Leiden 簇。',
        html: `<p>先确认细胞身份，再看聚类结构。九类细胞在对应谱系 marker 上形成清晰块，随后用 ARI/NMI 检查无监督结构。</p>
${figure('singlecell-cover.webp', '黑色素瘤单细胞 UMAP 细胞类型图', '每个点是一个细胞，颜色为源注释类型。恶性细胞形成多个独立区域，T/NK 形成连续云团，B、髓系和基质细胞各自分离。', 'rc-figure-wide')}
<div class="rc-metrics"><div><b>2,018</b><span>恶性细胞</span><small>29.3%</small></div><div><b>1,759</b><span>CD8 T</span><small>25.6%</small></div><div><b>31</b><span>Leiden 簇</span><small>resolution 1.0</small></div><div><b>0.564</b><span>NMI vs 源注释</span><small>ARI 0.302</small></div></div>
${metricTable({
  head: ['细胞类型', '细胞数', '比例', 'marker 核对'],
  body: [
    ['Malignant', '2,018', '29.3%', 'MLANA / PMEL / TYR / MITF 高表达'],
    ['CD8 T', '1,759', '25.6%', 'CD8A / CD8B / GZMK / CCL5'],
    ['CD4 T', '856', '12.4%', 'CD4 / IL7R / LTB / FOXP3'],
    ['T (other)', '706', '10.3%', 'CD3D / CD3E / TRAC / IL32'],
    ['B', '818', '11.9%', 'MS4A1 / CD79A / CD19 / CD79B'],
    ['Macrophage', '420', '6.1%', 'CD68 / CD163 / C1QA / LYZ'],
    ['CAF', '106', '1.5%', 'COL1A1 / DCN / LUM / PDGFRB'],
    ['Endothelial', '104', '1.5%', 'PECAM1 / VWF / EMCN / CLDN5'],
    ['NK', '92', '1.3%', 'NKG7 / GNLY / KLRD1 / NCAM1']
  ]
})}
<div class="rc-figure-pair">${figure('singlecell-dotplot.webp', '谱系 marker 点图', '点大小为检出比例，颜色为均值表达 z-score。九类细胞在对应谱系 marker 上形成清晰块状结构。')}${figure('singlecell-treatment.webp', '治疗背景下的细胞组成', 'Treatment-naive 与 post-treatment 样本的 100% 堆叠组成。仅作观察性描述，不作疗效推断。')}</div>
<div class="rc-finding"><span>结果解读</span><ul><li>恶性细胞在黑色素系 marker 上明显高于其他类型，T/NK、B、髓系和基质也各自表达对应 marker。</li><li>31 个 Leiden 簇中有 20 个纯度≥0.90，但 ARI 只有 0.302、NMI 0.564，说明无监督结构只能部分复现源标签。</li><li>T 细胞亚群之间存在真实过渡；治疗前后组成不同，但样本、部位和时间均未建模，不能解释为治疗效应。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '细胞标签、坐标和组成统计。',
        html: `<p>每个细胞的标签、UMAP 坐标、组成统计、marker 表和图件都留在项目中。</p>${fileList([
          { name: 'results/summary.json', copy: '数据规模、QC、聚类、细胞组成与治疗背景' },
          { name: 'results/cell_labels.csv', copy: '每个细胞的样本、源标签、Leiden 簇与治疗背景' },
          { name: 'results/umap_coordinates.csv', copy: 'UMAP 坐标与细胞元数据' },
          { name: 'results/cluster-concordance.csv', copy: '每个 Leiden 簇的多数类型与纯度' },
          { name: 'results/soma-run-report.md', copy: '数据、方法、结果、图注与边界' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '源标签一致但聚类不能完全复现。',
        html: `<p>这份数据以恶性细胞和 CD8 T 为主。Marker 支持九类源注释，聚类则在 T 细胞亚群处出现连续过渡；ARI 0.302 更像是方法边界的提醒，而不是注释失败。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于细胞组成描述、marker 核对、聚类方法比较和后续亚群分析。</li><li>换到真实项目时，做独立注释、病理复核和多患者层面的建模。</li><li>报告治疗前后差异时，同时说明样本构成、取样部位和时间等混杂因素。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '九类细胞来自发布者注释，本案例没有重新注释或做病理复核；ARI/NMI 检验的是结构一致性，不是注释准确性。',
          '32 是样本数，不是已核实的独立患者数；本案例没有做患者层面的混合效应建模。',
          '矩阵不含 MT- 基因，线粒体比例无法计算；数据本身已是预过滤矩阵，QC 没有额外剔除细胞。',
          '治疗比较是观察性描述，样本差异、取样部位、时间和批次都没有建模，不能得出治疗有效或无效的结论。',
          '单细胞数据受 dropout、环境 RNA、解离偏差和捕获效率影响；恶性细胞比例不等于肿瘤纯度。'
        ])
      }
    ],
    related: ['spatial', 'pathology', 'pancancer']
  },
  {
    slug: 'pancancer',
    file: 'research-case-pancancer.html',
    domain: '泛癌 · 生存分析',
    title: '泛癌免疫分型与生存',
    eyebrow: '五种癌种，同一套评分口径',
    question: '免疫浸润高低，和五种癌的总生存有什么关联？',
    homeSummary: '比较五种肿瘤中免疫评分与生存的关系，看看不同癌种是否给出相同结论。',
    summary:
      '2,798 名患者、889 个死亡事件。SKCM 与 BRCA 中免疫评分越高预后越好，KIRC 方向相反；LUAD 与 OV 的置信区间跨 1。',
    cover: 'pancancer-cover.webp',
    coverAlt: '五种 TCGA 癌种的免疫评分与总生存森林图',
    hero: 'pancancer-cover.webp',
    heroAlt: '五种 TCGA 癌种的免疫评分与总生存森林图',
    heroCaption: '每增加 1 SD 免疫评分的 Cox HR 与 95% CI；红色为 FDR q<0.05。',
    cardMetric: '2,798 患者 · 5 癌种',
    cardNote: 'SKCM HR 0.62 · KIRC HR 1.20',
    facts: [
      ['数据', 'TCGA PanCancer Atlas · cBioPortal'],
      ['样本量', '2,798 名患者 · 889 个事件'],
      ['方法', '22 基因评分 · Cox · BH FDR'],
      ['结果', 'SKCM/BRCA 保护，KIRC 相反']
    ],
    sections: [
      {
        id: 'question',
        kicker: '案例目标',
        title: '比较五种癌种中免疫评分与总生存的关联。',
        html: `<p>把同一套 22 基因免疫评分放进五个 TCGA 队列，使用相同的标准化、Cox 模型和 FDR 规则重复一次，比较关联方向和不确定性，而不是把某个癌种的结论直接推到其他癌种。</p>
<div class="rc-question"><span>研究目标</span><ul><li>在五个癌种中估计免疫评分与总生存的关联。</li><li>用 BH 校正判断哪些结果在多重检验后仍然稳健。</li><li>比较连续评分与中位数二分的差异，避免只看 KM 的 p 值。</li></ul></div>
<div class="rc-question"><span>拟解决的关键问题</span><ul><li>22 基因免疫评分与五种癌的总生存如何关联？</li><li>哪些癌种在 FDR 校正后仍稳健？</li><li>连续评分与中位数二分，为什么会给出不同结论？</li></ul></div>`
      },
      {
        id: 'background',
        kicker: '研究背景',
        title: '同一评分在不同癌种可能给出不同方向。',
        html: `<p>免疫浸润常被当作预后标志，但癌种、评分口径和分组方式都会改变结论。连续评分保留剂量信息，中位数二分把患者切成两组，两者不能直接互换。</p>
<p>五个癌种覆盖不同的免疫微环境和预后方向，适合检验同一套评分能否跨癌种复用。</p>`
      },
      {
        id: 'flow',
        kicker: '分析流程',
        html: `<p>五个队列使用同一套评分、模型和校正规则。</p>${flowList([
          '读取五个 TCGA 队列的表达和患者级生存，每名患者只保留一个样本，优先原发灶。',
          '计算 22 个免疫基因的平均 z-score，要求至少 80% 的基因有值，再在癌种内标准化。',
          '以每增加 1 SD 为连续暴露拟合单变量 Cox，报告 HR 与 95% CI。',
          '五个癌种一起做 BH 校正；按中位数分组绘制 KM，作为辅助视图。',
          '独立重拟合 Cox、重算 log-rank 和 BH，核对图表与报告是否一致。'
        ])}`
      },
      {
        id: 'data',
        kicker: '数据准备',
        title: '五个 TCGA 队列共用一套评分口径。',
        html: `<p>数据来自 cBioPortal 的 TCGA PanCancer Atlas 2018。使用 RNA-seq V2 median z-score 和患者级总生存期（OS_MONTHS / OS_STATUS）；每个患者只保留一个样本，优先原发灶，其次转移灶。</p>
<div class="rc-data-grid"><div><b>2,798</b><span>名患者</span></div><div><b>889</b><span>个死亡事件</span></div><div><b>5</b><span>个癌种</span></div><div><b>22</b><span>个免疫基因</span></div></div>
<p class="rc-note">队列：SKCM 425、BRCA 1,069、LUAD 497、KIRC 508、OV 299。</p>`
      },
      {
        id: 'method',
        kicker: '研究方法',
        title: '评分、Cox 模型和多重检验。',
        html: `<ol class="rc-method"><li><b>免疫评分。</b>取 22 个免疫相关基因的可用 z-score 算术均值，要求至少 80% 的基因有值；再在每个癌种内部做 z-score 标准化。</li><li><b>生存模型。</b>以每增加 1 SD 的免疫评分为连续暴露，拟合单变量 Cox 模型，报告 HR 与 95% CI；五个癌种做 Benjamini-Hochberg FDR 校正。</li><li><b>可视化。</b>按癌种中位数分为 immune-high / immune-low，绘制 KM 曲线与 log-rank 检验；森林图使用连续评分，作为剂量-风险的主证据。</li><li><b>独立复核。</b>用 statsmodels PHReg 重拟合 Cox，自行实现 Mantel-Cox log-rank 与 BH 重算；12 项检查全部通过。</li></ol>`
      },
      {
        id: 'run',
        kicker: '用户操作教程',
        title: '四步从五个队列得到森林图。',
        html: `<p>按下面步骤复现时，先核对五个队列、基因和生存字段，再按同一套口径运行。</p>
${runSteps([
          {
            number: '01',
            title: '新建研究',
            copy: '新建泛癌生存研究，载入五个队列的表达、临床信息和样本映射。'
          },
          {
            number: '02',
            title: '核对输入',
            copy: '确认 2,798 名患者、889 个事件，每名患者只保留一个样本。'
          },
          {
            number: '03',
            title: '执行分析',
            copy: '按 22 基因面板计算评分，完成 Cox、BH 校正、森林图和 KM。'
          },
          {
            number: '04',
            title: '检查交付',
            copy: '打开逐患者评分、Cox 结果、三张图和完整报告，再检查适用范围。'
          }
        ])}`
      },
      {
        id: 'results',
        kicker: '数据分析与结果',
        title: 'SKCM 与 BRCA 保护而 KIRC 风险。',
        html: `<p>五个队列的 HR、95% CI 和 FDR 结果如下。先看方向，再看置信区间和 q 值。</p>
${figure('pancancer-cover.webp', '五种癌种的免疫评分与总生存森林图', '每行一个癌种，圆点为 HR，横线为 95% CI。SKCM、BRCA 偏向保护，KIRC 偏向风险；LUAD 与 OV 跨 1。', 'rc-figure-wide')}
<div class="rc-metrics"><div><b>0.62</b><span>SKCM HR / 1 SD</span><small>q=9.05e-05</small></div><div><b>0.77</b><span>BRCA HR / 1 SD</span><small>q=0.0317</small></div><div><b>1.20</b><span>KIRC HR / 1 SD</span><small>q=0.0066</small></div><div><b>0.92 / 0.87</b><span>LUAD / OV HR</span><small>置信区间跨 1</small></div></div>
${metricTable({
  head: ['队列', '患者数', '事件数', 'HR / 1 SD (95% CI)', 'q (BH)'],
  body: [
    ['SKCM · 黑色素瘤', '425', '210', '0.62 (0.50–0.77)', '9.05e-05'],
    ['BRCA · 乳腺癌', '1,069', '151', '0.77 (0.63–0.96)', '0.0317'],
    ['LUAD · 肺腺癌', '497', '180', '0.92 (0.79–1.08)', '0.292'],
    ['KIRC · 肾透明细胞癌', '508', '168', '1.20 (1.07–1.36)', '0.0066'],
    ['OV · 卵巢癌', '299', '180', '0.87 (0.74–1.02)', '0.105']
  ]
})}
<div class="rc-figure-pair rc-figure-stack">${figure('pancancer-km.webp', '五种癌种的 KM 生存曲线', '按癌种中位数分为 immune-high / immune-low。SKCM 分离最明显；KIRC 的二分 log-rank 不显著（p=0.376）。')}${figure('pancancer-heatmap.webp', '22 个免疫 marker 的表达热图', 'high 组整体偏红、low 组整体偏蓝，说明分组由预期免疫程序驱动，而不是单个基因。')}</div>
<div class="rc-finding"><span>结果解读</span><ul><li>SKCM 的关联最强：免疫评分每增加 1 SD，死亡风险降低约 38%（HR 0.62，q=9.05e-05）。</li><li>BRCA 方向一致但幅度较小；KIRC 方向相反（HR 1.20，q=0.0066），说明免疫浸润与生存的关系具有癌种特异性。</li><li>LUAD 与 OV 的置信区间跨 1，数据不足以排除无关联。KIRC 连续评分显著、二分 log-rank 不显著，提示二分法丢失了剂量信息。</li></ul></div>`
      },
      {
        id: 'files',
        kicker: '结果文件',
        title: '逐患者评分与统计结果。',
        html: `<p>逐患者评分、Cox 结果、KM、森林图、热图和运行记录都留在项目中。</p>${fileList([
          { name: 'results/cox_results.csv', copy: '逐癌种 HR、95% CI、p、q 与 log-rank p' },
          { name: 'results/sample_scores.csv', copy: '逐患者免疫评分与分组' },
          { name: 'results/summary.json', copy: '队列、基因、随访与 Cox 结果汇总' },
          { name: 'results/run-manifest.json', copy: '输入、输出与运行环境记录' },
          { name: 'results/soma-run-report.md', copy: '完整报告、统计口径与边界' }
        ])}`
      },
      {
        id: 'conclusion',
        kicker: '结果总结',
        title: '关联方向因癌种而异。',
        html: `<p>五个 TCGA 队列没有给出同一个方向：SKCM 和 BRCA 偏向保护，KIRC 偏向风险，LUAD 和 OV 不明确。免疫浸润不能用一个方向概括所有癌种。</p><div class="rc-advice"><b>使用建议</b><ul><li>用于假设生成、癌种间比较和后续多变量建模。</li><li>换到真实项目时，校正年龄、分期、治疗和组织学亚型，并检查 PH 假设。</li><li>不要把单变量 HR 或 KM 曲线直接用于临床预后判断。</li></ul></div>`
      },
      {
        id: 'limits',
        kicker: '使用建议与局限',
        title: '适用范围与限制。',
        html: limitList([
          '这是回顾性、观察性分析，只能描述关联，不能推断免疫浸润对生存的因果作用。',
          '单变量模型没有校正年龄、分期、治疗和组织学亚型，也没有做比例风险（PH）假设检验。',
          '评分是队列内相对量，跨癌种的绝对值不能直接比较，只在癌种内部解释 HR。',
          '22 基因评分由本案例自定义，不是 Thorsson 亚型，也没有经过外部验证。',
          '中位数分组会损失剂量信息；连续评分的森林图是主证据，KM 只作辅助。'
        ])
      }
    ],
    workspace: {
      projectImage: 'soma-pancancer-window.webp',
      projectAlt: 'Soma 项目窗口：左侧为项目列表，中间为泛癌生存案例的会话与运行结论，右侧为结果文件',
      projectCaption: 'Soma 项目窗口。五个队列的关联方向、不确定性和交付文件放在同一个项目里。'
    },
    related: ['single-cell', 'pathology', 'spatial']
  }
];

export const researchCases = [...baseCases, ...extraCases];

export const researchCaseBySlug = new Map(researchCases.map((item) => [item.slug, item]));
