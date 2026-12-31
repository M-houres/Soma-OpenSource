#!/usr/bin/env node
import { readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import process from 'node:process'

import {
  caseId,
  digestFile,
  projectRoot,
  readJson,
  readVariables,
  writeJson,
  writeText
} from './shared.mjs'

const svgEscape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const gradeColor = { A: '#147d64', B: '#2c6fb7', C: '#bd7a1f', D: '#a43d3d' }

const figureSvg = (domains, proteinLength, structures) => {
  const rowHeight = 56
  const startY = 128
  const trackStart = 250
  const trackEnd = 930
  const rows = domains
    .map((domain, index) => {
      const y = startY + index * rowHeight
      const width = Math.max(
        8,
        ((domain.end - domain.start + 1) / proteinLength) * (trackEnd - trackStart)
      )
      const coverageWidth = (trackEnd - trackStart) * domain.experimental_coverage_fraction
      const plddtWidth = (trackEnd - trackStart) * (domain.median_plddt / 100)
      return [
        `<text x="30" y="${y + 4}" font-size="13" fill="#243b53">${svgEscape(domain.domain_name)}</text>`,
        `<text x="30" y="${y + 21}" font-size="10" fill="#627d98">${domain.start}-${domain.end}</text>`,
        `<line x1="${trackStart}" y1="${y}" x2="${trackStart + width}" y2="${y}" stroke="${gradeColor[domain.grade]}" stroke-width="12" stroke-linecap="round"/>`,
        `<text x="${trackStart + width + 8}" y="${y + 4}" font-size="11" fill="#334e68">${domain.grade}</text>`,
        `<rect x="${trackStart}" y="${y + 11}" width="${coverageWidth}" height="6" rx="3" fill="#7bc8a4"/>`,
        `<rect x="${trackStart}" y="${y + 23}" width="${plddtWidth}" height="6" rx="3" fill="#7aa7d9"/>`,
        `<text x="${trackStart + 228}" y="${y + 18}" font-size="10" fill="#52606d">覆盖 ${(domain.experimental_coverage_fraction * 100).toFixed(1)}%</text>`,
        `<text x="${trackStart + 228}" y="${y + 32}" font-size="10" fill="#52606d">pLDDT ${domain.median_plddt.toFixed(1)}</text>`
      ].join('')
    })
    .join('')
  const structureText = structures
    .map((structure) => `${structure.id} (${structure.observedResidueCount} CA)`)
    .join(' · ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="520" viewBox="0 0 1000 520" role="img" aria-label="EGFR multi-domain structural evidence map">
<rect width="1000" height="520" fill="#ffffff"/>
<text x="30" y="40" font-size="22" font-weight="600" fill="#102a43">EGFR 多域结构证据地图</text>
<text x="30" y="66" font-size="12" fill="#52606d">实验覆盖与 AlphaFold pLDDT 只表示结构证据，不表示致病性、疗效或临床结论。</text>
<text x="30" y="86" font-size="11" fill="#627d98">UniProt P00533 · ${svgEscape(structureText)} · AF-P00533-F1 v6</text>
<rect x="${trackStart}" y="101" width="${trackEnd - trackStart}" height="4" rx="2" fill="#d9e2ec"/>
<text x="30" y="464" font-size="11" fill="#52606d">绿条：实验结构覆盖比例；蓝条：功能区中位 pLDDT / 100。</text>
<text x="30" y="486" font-size="11" fill="#52606d">A 多结构 + 覆盖 + 高置信 · B 单结构 + 覆盖 + 高置信 · C 部分证据 · D 证据不足。</text>
<text x="30" y="508" font-size="10" fill="#829ab1">不同 PDB 构建体覆盖不同区段；空白区表示在所选结构中未观察到，不等于生物学上不存在。</text>
${rows}
</svg>
`
}

const collectResultFiles = async (directory, result = []) => {
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name, 'en'))
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      await collectResultFiles(path, result)
      continue
    }
    if (!entry.isFile()) continue
    const relativePath = relative(projectRoot, path).split('\\').join('/')
    if (relativePath === 'results/manifest.json' || relativePath === 'results/validation.json')
      continue
    result.push(await digestFile(relativePath))
  }
  return result
}

const main = async () => {
  const variables = await readVariables({
    'plddt-threshold': 70,
    'min-resolved-fraction': 0.5
  })
  const lock = await readJson(join(projectRoot, 'data', 'source-lock.json'))
  const domainMap = await readJson(
    join(projectRoot, 'results', 'annotation', 'egfr-domain-map.json')
  )
  const confidence = await readJson(
    join(projectRoot, 'results', 'structure', 'egfr-domain-confidence.json')
  )
  const variants = await readJson(
    join(projectRoot, 'results', 'variants', 'egfr-variant-summary.json')
  )
  const grades = await readJson(join(projectRoot, 'results', 'evidence', 'egfr-domain-grades.json'))
  const sensitivity = await readJson(
    join(projectRoot, 'results', 'validation', 'egfr-sensitivity-summary.json')
  )

  const domainRows = grades.domains
    .map(
      (domain) =>
        `| ${domain.domain_name} (${domain.domain_id}) | ${domain.start}-${domain.end} | ${(domain.experimental_coverage_fraction * 100).toFixed(1)}% | ${domain.experimental_structure_count} | ${domain.median_plddt.toFixed(1)} | ${domain.grade} | ${domain.variant_count} |`
    )
    .join('\n')
  const sourceRows = lock.datasets
    .map(
      (dataset) =>
        `| ${dataset.id} | ${dataset.path} | ${dataset.sizeBytes.toLocaleString('en-US')} | \`${dataset.sha256}\` |`
    )
    .join('\n')
  const siteRows = domainMap.functionalSites
    .map(
      (site) =>
        `| ${site.type} | ${site.ligand ?? site.description ?? 'annotated site'} | ${site.start}${site.end === site.start ? '' : `-${site.end}`} | ${site.overlapping_regions.join('、') || '-'} |`
    )
    .join('\n')
  const baseline = sensitivity.baseline
  const stableA = sensitivity.alwaysGradeAAcrossScenarios.length
    ? sensitivity.alwaysGradeAAcrossScenarios.join('、')
    : '无'

  const summary = `# EGFR 多域结构证据地图

## 研究问题

EGFR（UniProt P00533）的多域注释、实验结构覆盖、AlphaFold 逐残基置信度和自然变异位置，能否被组合成一张可追溯的多源证据地图，并明确标出实验覆盖缺口、预测不确定性和临床解释边界？

## 数据库事实

- UniProtKB P00533：${domainMap.sequenceLength.toLocaleString('en-US')} 个残基，${domainMap.domainCount} 个结构/功能片段，${domainMap.naturalVariantCount} 条 Natural variant。
- 实验结构：1IVO、1M14、3GOP。PDB 残基通过 DBREF 映射到 UniProt，不直接使用构建体编号。
- 各结构接受的 CA 残基数：${domainMap.experimentalStructures.map((structure) => `${structure.id}=${structure.observedResidueCount}`).join('，')}。
- AlphaFold DB：AF-P00533-F1 model v6，${confidence.residueCount} 个残基，计算平均 pLDDT ${confidence.computedMeanPlddt.toFixed(2)}。

## 计算预测与结构覆盖

| 功能区 | 位置 | 实验覆盖 | 结构数 | 中位 pLDDT | 结构证据级 | 变异数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${domainRows}

本表将实验覆盖、AlphaFold 中位 pLDDT 和实验结构数量组合为 A-D 结构证据级。A 级要求覆盖与 pLDDT 达标且至少两个实验结构；B 级为单结构达标；C 级表示部分结构证据；D 级表示证据不足。该分级不是致病性分类。

### UniProt 功能位点

| 类型 | 配体/描述 | 位置 | 重叠功能区 |
| --- | --- | ---: | --- |
${siteRows}

## 自然变异的结构语境

- Natural variant 共 ${variants.naturalVariantCount} 条，覆盖 ${variants.positionsWithVariants} 个残基位置。
- 位于所选实验结构已解析位置的变异：${variants.experimentallyObservedCount} 条；仅有 AlphaFold 预测语境的变异：${variants.predictionOnlyCount} 条。
- AlphaFold 置信带计数：very-high=${variants.plddtBandCounts['very-high'] ?? 0}，confident=${variants.plddtBandCounts.confident ?? 0}，low=${variants.plddtBandCounts.low ?? 0}，very-low=${variants.plddtBandCounts['very-low'] ?? 0}。
- 每条变异的结构语境层级见 \`results/evidence/egfr-variant-tiers.csv\`。UniProt 原始描述被保留，但未在本案例中重新解释为致病性、治疗反应或临床建议。

## 敏感性分析

- 基线：pLDDT 阈值 ${baseline.plddt_threshold}，最小实验覆盖 ${baseline.minimum_coverage}。
- 扫描 3 个 pLDDT 阈值 × 3 个覆盖阈值，共 ${sensitivity.scenarioCount} 个场景。
- 全程稳定 A 级的功能区：${stableA}。
- 基线 A/B/C/D 计数：${baseline.grade_a_count}/${baseline.grade_b_count}/${baseline.grade_c_count}/${baseline.grade_d_count}。
- A 级功能区数量跨场景范围：${sensitivity.gradeACountRange.min}-${sensitivity.gradeACountRange.max}。

## 来源与复算

| 数据集 | 缓存路径 | 字节 | SHA-256 |
| --- | --- | ---: | --- |
${sourceRows}

原始文件在运行时下载；下载器逐文件核对固定大小与 SHA-256。结果表中的数值均由本地脚本从缓存快照计算，报告、图表和结果清单也由脚本生成。

## 证据边界

- **数据库事实**：UniProt 注释、PDB 实验坐标和 AlphaFold 模型版本是可引用的数据库/档案事实；本案例保留其来源与哈希。
- **计算预测**：实验覆盖、pLDDT 汇总、变异到功能区/结构语境的映射、A-D 证据级和敏感性计数是本地计算结果；AlphaFold 不是实验结构，实验覆盖也不等于功能验证。
- **临床解释**：本案例不输出致病性、诊断、预后、治疗选择、药物反应或靶点优先级结论。机器验收仅证明流程和数值一致性，不构成科学、临床或监管验证。

## 复现

在案例目录运行 \`node --version\`（应为 Node.js 20+），然后按 \`case.yaml\` 的八个依赖步骤执行。修改 \`plddt-threshold\` 或 \`min-resolved-fraction\` 时，只应重跑 \`grade-evidence\` 及其下游步骤。
`

  await writeText(join(projectRoot, 'results', 'summary.md'), summary)
  await writeText(
    join(projectRoot, 'results', 'figures', 'egfr-domain-evidence-map.svg'),
    figureSvg(grades.domains, domainMap.sequenceLength, domainMap.experimentalStructures)
  )

  const files = (await collectResultFiles(join(projectRoot, 'results'))).sort((left, right) =>
    left.path.localeCompare(right.path, 'en')
  )
  const manifest = {
    schemaVersion: 1,
    caseId,
    generatedAt: new Date().toISOString(),
    variables: {
      'plddt-threshold': Number(variables['plddt-threshold']),
      'min-resolved-fraction': Number(variables['min-resolved-fraction'])
    },
    sources: lock.datasets.map((dataset) => ({
      id: dataset.id,
      path: dataset.path,
      sizeBytes: dataset.sizeBytes,
      sha256: dataset.sha256
    })),
    files
  }
  await writeJson(join(projectRoot, 'results', 'manifest.json'), manifest)

  const keyResults = {
    caseId,
    headline:
      'EGFR 的六段结构/功能注释、三个实验结构、1,210 个 AlphaFold 残基和 40 条自然变异被组合成可复算的多域证据地图',
    facts: {
      accession: 'P00533',
      sequenceLength: domainMap.sequenceLength,
      domainCount: domainMap.domainCount,
      experimentalStructureCount: domainMap.experimentalStructureCount,
      experimentalResidueCounts: Object.fromEntries(
        domainMap.experimentalStructures.map((structure) => [
          structure.id,
          structure.observedResidueCount
        ])
      ),
      meanAlphaFoldPlddt: confidence.computedMeanPlddt,
      naturalVariantCount: variants.naturalVariantCount,
      experimentallyObservedVariantCount: variants.experimentallyObservedCount,
      predictionOnlyVariantCount: variants.predictionOnlyCount,
      gradeCounts: grades.gradeCounts,
      sensitivityScenarioCount: sensitivity.scenarioCount,
      alwaysGradeAAcrossScenarios: sensitivity.alwaysGradeAAcrossScenarios
    },
    limitation:
      'UniProt 注释、PDB 实验覆盖与 AlphaFold 预测被分别标注；本案例不提供 ACMG/AMP 分类、诊断、预后、治疗选择或药物靶点建议。'
  }
  await writeJson(join(projectRoot, 'evidence', 'key-results.json'), keyResults)

  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      resultFiles: files.length,
      gradeCounts: grades.gradeCounts,
      scenarioCount: sensitivity.scenarioCount,
      figureBytes: (await digestFile('results/figures/egfr-domain-evidence-map.svg')).bytes
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`
  )
  process.exitCode = 1
})
