import type { SomaSkillPackage } from '../../../../shared/soma-skill-packages.generated'

// The generated package catalog carries Chinese display copy plus an English name. Keep the
// English descriptions here until the generator owns a second description field; otherwise every
// non-Chinese locale shows a Chinese paragraph under an English package name.
const ENGLISH_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'research-foundation':
    'Included with Soma. Covers structure prediction, single-cell analysis, literature reading, figures and managed runtimes.',
  'clinical-trials-regulatory':
    'Trial questions, endpoints, sample size, randomisation, adaptive designs, DSMB, registration and regulatory submission.',
  'clinical-pharmacology-safety':
    'CPIC/PharmCAT, CYP/HLA, TDM, PK/PD, drug interactions, FAERS and liver-safety evidence.',
  'real-world-evidence-causal':
    'OMOP/CDISC/FHIR/REDCap, propensity scores, target-trial emulation, DID/ITS, competing risks and missing data.',
  'variant-clinical-genomics':
    'Germline and somatic variants, CNV, liquid biopsy, ACMG/HLA interpretation and molecular case reasoning.',
  'clinical-statistics-prediction':
    'Effect estimation, regression, survival analysis, missing data and multiplicity, plus biomarker and risk-model validation.',
  'population-health-epidemiology':
    'Population, exposure and disease distribution; observational designs, outbreak surveillance, transmission inference and public-health interpretation.',
  'population-genetics-causal-genomics':
    'GWAS, imputation, haplotypes, population structure and Mendelian randomisation for genetic causal questions.',
  'transcriptomics-single-cell':
    'Bulk RNA-seq, single-cell, spatial transcriptomics and trajectory inference, from raw counts to cell types and differential expression.',
  'genomics-evolution-engineering':
    'Assembly, annotation, comparative genomics, phylogenetics and genome editing.',
  'epigenomics-regulation':
    'ATAC/ChIP/CUT&Tag, methylation, chromatin states, motifs and enhancer-gene linking.',
  'proteomics-metabolomics-microbiome':
    'Proteomics, metabolomics and microbiome analysis, from QC and quantification to differential and functional interpretation.',
  'systems-biology-multiomics':
    'Pathway and network analysis, multi-omics integration and mechanistic interpretation across molecular layers.',
  'imaging-pathology':
    'Imaging cohorts, radiomics, segmentation, computational pathology and imaging-model evaluation.',
  'structural-biology-dynamics':
    'Structure prediction, cryo-EM and docking, molecular dynamics and structure-function validation.',
  'drug-discovery-chemistry':
    'Compound libraries, docking, ADMET, scaffold analysis and virtual screening for drug discovery.',
  'evidence-synthesis-literature':
    'Literature search, screening, data extraction, risk-of-bias assessment and evidence synthesis.',
  'academic-writing-dissemination':
    'Manuscript drafting, reporting standards, figures, submission and response to reviewers.',
  'research-computing-data-engineering':
    'Python/R environments, notebooks, workflow automation, data engineering and reproducible execution.',
  'experimental-methods-lab-automation':
    'Assay design, protocol optimisation, instrument data and lab automation.',
  'academic-fraud-review':
    'Screens papers for fabricated or manipulated images and data, impossible statistics, paper-mill and tortured-phrase signals, citation fraud and hidden prompts, with evidence-graded findings for human review.'
}

const isChinese = (language: string): boolean => language.toLowerCase().startsWith('zh')

export const presentSomaSkillPackageName = (
  skillPackage: SomaSkillPackage,
  language: string
): string =>
  isChinese(language) ? skillPackage.name : skillPackage.englishName || skillPackage.name

export const presentSomaSkillPackageDescription = (
  skillPackage: SomaSkillPackage,
  language: string
): string =>
  isChinese(language)
    ? skillPackage.description
    : (ENGLISH_DESCRIPTIONS[skillPackage.id] ?? skillPackage.englishName) || skillPackage.name
