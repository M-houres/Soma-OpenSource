// Skills quarantined by the G9 safety audit must never be presented, inspected, downloaded,
// or installed from the remote marketplace. The quarantine evidence remains in resources/.
export const SOMA_QUARANTINED_SKILL_IDS: ReadonlySet<string> = new Set([
  'cnv-caller-plotter',
  'quadas-c-assessment-for-diagnostic-accuracy-studies',
  'neoantigen-predictor',
  'gene-structure-mapper',
  'facs-gating-viz-style',
  'variant-pathogenicity-predictor',
  'sanger-chromatogram-qa',
  'meta-results-sensitivity-analysis',
  'meta-results-forest-plot-analyzer',
  'meta-results-funnel-plot-generator',
  'meta-results-risk-of-bias',
  'meta-criteria-generator',
  'forest-plot-styler',
  'histolab',
  'clinic-research-design',
  'baseline-extraction-for-clinical-trials',
  'outcome-extraction-for-clinical-trials',
  'survival-analysis-km',
  'rct-bias-assessment-rob2',
  'diagnostic-study-quality-assessment-quadas-2',
  'probast-quality-assessment-for-prediction-model-studies',
  'quapas-quality-assessment-for-prognosis-studies',
  'rare-disease-hpo-mapper',
  'drug-interaction-checker',
  'preclinical-pkpd-analyst',
  'meta-analysis',
  'scrna-cell-type-annotator',
  'crispr-screen-analyzer',
  'motif-logo-generator',
  'western-blot-quantifier',
  'fastqc-report-interpreter',
  'quality-assessment',
  'pathology-roi-selector',
  'cohort-study-quality-assessment-nos'
])

export const somaSkillQuarantineKey = (id: string): string =>
  id.trim().toLowerCase().replace(/^imported-/u, '')

export const isSomaQuarantinedSkill = (id: string): boolean =>
  SOMA_QUARANTINED_SKILL_IDS.has(somaSkillQuarantineKey(id))
