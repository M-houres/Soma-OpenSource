import cellxgeneLogo from '@/assets/soma-resource-logos/cellxgene.png'
import chemblLogo from '@/assets/soma-resource-logos/chembl-favicon.png'
import clinicalTrialsLogo from '@/assets/soma-resource-logos/clinical-trials.svg'
import crossrefLogo from '@/assets/soma-resource-logos/crossref.png'
import dataciteLogo from '@/assets/soma-resource-logos/datacite.png'
import encoriLogo from '@/assets/soma-resource-logos/encori.png'
import ensemblLogo from '@/assets/soma-resource-logos/ensembl.svg'
import gdcLogo from '@/assets/soma-resource-logos/gdc.png'
import allianceLogo from '@/assets/soma-resource-logos/alliance.png'
import hmmerLogo from '@/assets/soma-resource-logos/hmmer.png'
import iedbLogo from '@/assets/soma-resource-logos/iedb.png'
import interproLogo from '@/assets/soma-resource-logos/interpro.png'
import monarchLogo from '@/assets/soma-resource-logos/monarch.png'
import openFdaLogo from '@/assets/soma-resource-logos/openfda.png'
import openAlexLogo from '@/assets/soma-resource-logos/openalex.png'
import pathwayCommonsLogo from '@/assets/soma-resource-logos/pathway-commons.png'
import pdcLogo from '@/assets/soma-resource-logos/pdc.png'
import pubmedLogo from '@/assets/soma-resource-logos/pubmed.svg'
import arxivLogo from '@/assets/soma-resource-logos/arxiv.png'
import broadSingleCellLogo from '@/assets/soma-resource-logos/broad-single-cell.png'
import cbioportalLogo from '@/assets/soma-resource-logos/cbioportal.png'
import cellosaurusLogo from '@/assets/soma-resource-logos/cellosaurus.png'
import clinvarLogo from '@/assets/soma-resource-logos/clinvar.png'
import encodeLogo from '@/assets/soma-resource-logos/encode.png'
import geoLogo from '@/assets/soma-resource-logos/geo.png'
import gwasCatalogLogo from '@/assets/soma-resource-logos/gwas-catalog.png'
import ncbiLogo from '@/assets/soma-resource-logos/ncbi.png'
import pdbLogo from '@/assets/soma-resource-logos/pdb.png'
import pubchemLogo from '@/assets/soma-resource-logos/pubchem.png'
import rfamLogo from '@/assets/soma-resource-logos/rfam.svg'
import semanticScholarLogo from '@/assets/soma-resource-logos/semantic-scholar.png'
import uniprotLogo from '@/assets/soma-resource-logos/uniprot.png'
import zenodoLogo from '@/assets/soma-resource-logos/zenodo.svg'
import alphafoldLogo from '@/assets/soma-resource-logos/skills/alphafold.png'
import biopythonLogo from '@/assets/soma-resource-logos/skills/biopython.png'
import cellProfilerLogo from '@/assets/soma-resource-logos/skills/cellprofiler.png'
import daskLogo from '@/assets/soma-resource-logos/skills/dask.svg'
import deepChemLogo from '@/assets/soma-resource-logos/skills/deepchem.png'
import ggetLogo from '@/assets/soma-resource-logos/skills/gget.png'
import huggingFaceLogo from '@/assets/soma-resource-logos/skills/huggingface.svg'
import matplotlibLogo from '@/assets/soma-resource-logos/skills/matplotlib.svg'
import networkxLogo from '@/assets/soma-resource-logos/skills/networkx.svg'
import polarsLogo from '@/assets/soma-resource-logos/skills/polars.svg'
import pymcLogo from '@/assets/soma-resource-logos/skills/pymc.svg'
import pymooLogo from '@/assets/soma-resource-logos/skills/pymoo.svg'
import pytorchLightningLogo from '@/assets/soma-resource-logos/skills/pytorch-lightning.svg'
import qiime2Logo from '@/assets/soma-resource-logos/skills/qiime2.svg'
import rdkitLogo from '@/assets/soma-resource-logos/skills/rdkit.png'
import scanpyLogo from '@/assets/soma-resource-logos/skills/scanpy.svg'
import scviToolsLogo from '@/assets/soma-resource-logos/skills/scvi-tools.svg'
import seabornLogo from '@/assets/soma-resource-logos/skills/seaborn.svg'
import statsmodelsLogo from '@/assets/soma-resource-logos/skills/statsmodels.svg'
import anacondaLogo from '@/assets/soma-resource-logos/software/anaconda.svg'
import bioconductorLogo from '@/assets/soma-resource-logos/software/bioconductor.svg'
import dockerLogo from '@/assets/soma-resource-logos/software/docker.svg'
import gitLogo from '@/assets/soma-resource-logos/software/git.svg'
import jupyterLogo from '@/assets/soma-resource-logos/software/jupyter.svg'
import linuxLogo from '@/assets/soma-resource-logos/software/linux.svg'
import nextflowLogo from '@/assets/soma-resource-logos/software/nextflow.svg'
import numpyLogo from '@/assets/soma-resource-logos/software/numpy.svg'
import opencvLogo from '@/assets/soma-resource-logos/software/opencv.svg'
import pandasLogo from '@/assets/soma-resource-logos/software/pandas.svg'
import plotlyLogo from '@/assets/soma-resource-logos/software/plotly.svg'
import pythonLogo from '@/assets/soma-resource-logos/software/python.svg'
import pytorchLogo from '@/assets/soma-resource-logos/software/pytorch.svg'
import rLogo from '@/assets/soma-resource-logos/software/r.svg'
import scipyLogo from '@/assets/soma-resource-logos/software/scipy.svg'
import scikitlearnLogo from '@/assets/soma-resource-logos/software/scikitlearn.svg'
import streamlitLogo from '@/assets/soma-resource-logos/software/streamlit.svg'
import sympyLogo from '@/assets/soma-resource-logos/software/sympy.svg'
import tensorflowLogo from '@/assets/soma-resource-logos/software/tensorflow.svg'

import { cn } from '@/lib/utils'

type ResourceIdentitySize = 'sm' | 'md' | 'lg'

type SomaResourceIdentityProps = {
  id: string
  name?: string
  kind: 'skill' | 'connector' | 'custom-mcp'
  domainId: string
  subjectId?: string
  className?: string
  size?: ResourceIdentitySize
}

type MarkKind =
  | 'literature'
  | 'evidence'
  | 'clinical'
  | 'clinicalGenomics'
  | 'genomics'
  | 'genomeMap'
  | 'expression'
  | 'singleCell'
  | 'proteomics'
  | 'structure'
  | 'chemistry'
  | 'statistics'
  | 'ml'
  | 'imaging'
  | 'writing'
  | 'compute'
  | 'workflow'
  | 'ethics'
  | 'publicHealth'
  | 'microbiome'
  | 'neuro'
  | 'drug'
  | 'visualization'
  | 'regulation'
  | 'population'
  | 'variant'
  | 'cancer'
  | 'archive'
  | 'research'
  | 'molecule'
  | 'species'
  | 'mcp'
  | 'regulatory'
  | 'protein'
  | 'workspace'

const OFFICIAL_CONNECTOR_LOGOS: Readonly<Record<string, string>> = {
  alliance: allianceLogo,
  biomart: ensemblLogo,
  'cancer-models': cbioportalLogo,
  cellosaurus: cellosaurusLogo,
  cellguide: cellxgeneLogo,
  'cellxgene-discover': cellxgeneLogo,
  chembl: chemblLogo,
  chemistry: pubchemLogo,
  'clinical-trials': clinicalTrialsLogo,
  genes: uniprotLogo,
  genomes: ncbiLogo,
  'human-genetics': gwasCatalogLogo,
  encori: encoriLogo,
  gdc: gdcLogo,
  hmmer: hmmerLogo,
  iedb: iedbLogo,
  interproscan: interproLogo,
  literature: openAlexLogo,
  'omics-archives': geoLogo,
  monarch: monarchLogo,
  'drug-regulatory': openFdaLogo,
  'pathway-commons': pathwayCommonsLogo,
  pdc: pdcLogo,
  'protein-annotation': uniprotLogo,
  pubmed: pubmedLogo,
  regulation: encodeLogo,
  rna: rfamLogo,
  structures: pdbLogo,
  variants: clinvarLogo,
  zenodo: zenodoLogo
}

const SOFTWARE_LOGOS: Readonly<Record<string, string>> = {
  anaconda: anacondaLogo,
  bioconductor: bioconductorLogo,
  docker: dockerLogo,
  git: gitLogo,
  jupyter: jupyterLogo,
  linux: linuxLogo,
  nextflow: nextflowLogo,
  numpy: numpyLogo,
  opencv: opencvLogo,
  pandas: pandasLogo,
  plotly: plotlyLogo,
  python: pythonLogo,
  pytorch: pytorchLogo,
  r: rLogo,
  scipy: scipyLogo,
  'scikit-learn': scikitlearnLogo,
  scikitlearn: scikitlearnLogo,
  streamlit: streamlitLogo,
  sympy: sympyLogo,
  tensorflow: tensorflowLogo
}

const RESEARCH_SKILL_LOGOS: Readonly<Record<string, string>> = {
  alphafold2: alphafoldLogo,
  biopython: biopythonLogo,
  cellprofiler: cellProfilerLogo,
  dask: daskLogo,
  deepchem: deepChemLogo,
  gget: ggetLogo,
  matplotlib: matplotlibLogo,
  networkx: networkxLogo,
  polars: polarsLogo,
  pymc: pymcLogo,
  pymoo: pymooLogo,
  'pytorch-lightning': pytorchLightningLogo,
  'qiime2-amplicon': qiime2Logo,
  rdkit: rdkitLogo,
  scanpy: scanpyLogo,
  'scvi-tools': scviToolsLogo,
  seaborn: seabornLogo,
  statsmodels: statsmodelsLogo,
  transformers: huggingFaceLogo
}

const softwareLogo = (id: string): string | undefined =>
  SOFTWARE_LOGOS[id] ?? RESEARCH_SKILL_LOGOS[id]

const SOURCE_LOGOS: Readonly<Record<string, string>> = {
  'Alliance of Genome Resources': allianceLogo,
  'Broad Single Cell Portal': broadSingleCellLogo,
  CELLxGENE: cellxgeneLogo,
  'CELLxGENE Discover': cellxgeneLogo,
  ChEMBL: chemblLogo,
  'ClinicalTrials.gov': clinicalTrialsLogo,
  Crossref: crossrefLogo,
  DataCite: dataciteLogo,
  ENCORI: encoriLogo,
  Ensembl: ensemblLogo,
  'Ensembl BioMart': ensemblLogo,
  'Genomic Data Commons (GDC)': gdcLogo,
  HMMER3: hmmerLogo,
  IEDB: iedbLogo,
  InterPro: interproLogo,
  InterProScan: interproLogo,
  'Monarch Initiative': monarchLogo,
  openFDA: openFdaLogo,
  OpenAlex: openAlexLogo,
  arXiv: arxivLogo,
  'Pathway Commons': pathwayCommonsLogo,
  PDC: pdcLogo,
  PubMed: pubmedLogo,
  Rfam: rfamLogo,
  'Semantic Scholar': semanticScholarLogo,
  Zenodo: zenodoLogo
}

const CONNECTOR_MARKS: Readonly<Record<string, MarkKind>> = {
  alliance: 'species',
  'cancer-models': 'cancer',
  chemistry: 'chemistry',
  'clinical-genomics': 'clinicalGenomics',
  'drug-regulatory': 'regulatory',
  expression: 'expression',
  genes: 'genomics',
  genomes: 'genomeMap',
  'human-genetics': 'population',
  literature: 'literature',
  molecule: 'molecule',
  'omics-archives': 'archive',
  'protein-annotation': 'protein',
  regulation: 'regulation',
  'research-resources': 'research',
  structures: 'structure',
  variants: 'variant',
  zinc: 'chemistry'
}

const SKILL_SUBJECT_MARKS: Readonly<Record<string, MarkKind>> = {
  'clinical/clinical-documentation': 'writing',
  'clinical/clinical-pharmacology': 'drug',
  'clinical/clinical-practice': 'clinical',
  'clinical/clinical-statistics': 'statistics',
  'clinical/evidence': 'evidence',
  'clinical/evidence-medicine': 'evidence',
  'clinical/medical-imaging': 'imaging',
  'clinical/public-health': 'publicHealth',
  'academic/citation-management': 'literature',
  'academic/data-visualization': 'visualization',
  'academic/ethics-compliance': 'ethics',
  'academic/literature-research': 'literature',
  'academic/literature-search': 'literature',
  'academic/manuscript-writing': 'writing',
  'academic/research-frontier': 'research',
  'academic/scholarly-writing': 'writing',
  'academic/scientific-visualization': 'visualization',
  'data-tools/compute': 'compute',
  'data-tools/document-tools': 'writing',
  'data-tools/workspace': 'workspace',
  'drug-structure/chem-tools': 'chemistry',
  'drug-structure/medchem': 'chemistry',
  'drug-structure/molecular-recognition': 'molecule',
  'drug-structure/protein-design': 'protein',
  'drug-structure/structural-biology': 'structure',
  'life-sciences/bioinfo-workflow': 'workflow',
  'life-sciences/epigenomics': 'regulation',
  'life-sciences/genomics': 'genomics',
  'life-sciences/neuro-psych': 'neuro',
  'life-sciences/proteomics-microbiome': 'microbiome',
  'life-sciences/single-cell': 'singleCell',
  'life-sciences/structural-biology': 'structure',
  'life-sciences/transcriptomics': 'expression',
  'methods/biostatistics': 'statistics',
  'methods/data-software': 'compute',
  'methods/experimental-methods': 'microbiome',
  'methods/machine-learning': 'ml',
  'methods/study-design': 'workflow'
}

const DOMAIN_MARKS: Readonly<Record<string, MarkKind>> = {
  academic: 'literature',
  clinical: 'clinical',
  'data-tools': 'compute',
  'drug-structure': 'structure',
  'life-sciences': 'genomics',
  methods: 'statistics'
}

const MARK_HINTS: readonly (readonly [RegExp, MarkKind])[] = [
  [/(microbiom|microbial|16s|metagenom)/iu, 'microbiome'],
  [/(single.?cell|scrna|spatial.?omics)/iu, 'singleCell'],
  [/(metabol|flux|lipid|glycan|compound)/iu, 'molecule'],
  [/(proteom|peptide|antibody|epitope)/iu, 'protein'],
  [/(transcript|rna.?seq|expression)/iu, 'expression'],
  [/(variant|mutation|vcf|snp|crispr)/iu, 'variant'],
  [/(gwas|eqtl|population|epidemi|genetic.?association)/iu, 'population'],
  [/(imaging|radiolog|patholog|microscopy)/iu, 'imaging'],
  [/(statistic|regression|cox|bayes|survival|power.?analysis)/iu, 'statistics'],
  [/(machine.?learning|deep.?learning|neural|artificial.?intelligence)/iu, 'ml'],
  [/(structur|docking|folding|conformation)/iu, 'structure'],
  [/(writ|manuscript|paper|cit|reference|journal)/iu, 'writing'],
  [/(drug|pharma|medchem|ligand)/iu, 'drug'],
  [/(visual|plot|chart|figure)/iu, 'visualization'],
  [/(clinical|patient|trial|cohort)/iu, 'clinical'],
  [/(genome|gene|chromatin|epigen)/iu, 'genomics']
]

const markFor = ({
  id,
  kind,
  domainId,
  subjectId
}: Pick<SomaResourceIdentityProps, 'id' | 'kind' | 'domainId' | 'subjectId'>): MarkKind => {
  if (kind === 'connector') return CONNECTOR_MARKS[id] ?? DOMAIN_MARKS[domainId] ?? 'research'
  if (kind === 'custom-mcp') return 'mcp'
  const explicit = subjectId ? SKILL_SUBJECT_MARKS[domainId + '/' + subjectId] : undefined
  if (explicit) return explicit
  const hint = MARK_HINTS.find(([pattern]) => pattern.test(`${subjectId ?? ''} ${id}`))?.[1]
  return hint ?? DOMAIN_MARKS[domainId] ?? 'research'
}

const MarkGlyph = ({
  kind,
  className
}: {
  kind: MarkKind
  className?: string
}): React.JSX.Element => {
  const paths = (() => {
    switch (kind) {
      case 'literature':
        return (
          <>
            <path d="M7.2 4.6h6.4l3.3 3.3v11.5H7.2z" />
            <path d="M13.6 4.6v3.3h3.3M4.8 7.2h2.4M10.1 12h3.9M10.1 15h2.9" />
          </>
        )
      case 'evidence':
        return (
          <>
            <path d="M6.4 3.9h7.2l3.5 3.5v12.7H6.4z" />
            <path d="M13.6 3.9v3.5h3.5m-7.7 6.1 1.8 1.8 3.3-3.7" />
          </>
        )
      case 'clinical':
        return (
          <>
            <rect x="4.5" y="4.5" width="15" height="15" rx="3.2" />
            <path d="M12 7.7v8.6M7.7 12h8.6" />
          </>
        )
      case 'clinicalGenomics':
        return (
          <>
            <path d="M8.1 4.1c5.7 3.2 0 5.5 5.7 8.7M14.8 4.1c-5.7 3.2 0 5.5-5.7 8.7M8.1 12.8c5.7 3.2 0 5.2 5.7 7.1M14.8 12.8c-5.7 3.2 0 5.2-5.7 7.1" />
            <path d="M9.5 8h4M9.5 16h4" />
          </>
        )
      case 'genomics':
        return (
          <>
            <path d="M8 4c8 3.6 0 5.7 8 9.3M16 4c-8 3.6 0 5.7-8 9.3M8 14.6c8 1.6 0 3.5 8 5.4M16 14.6c-8 1.6 0 3.5-8 5.4" />
            <path d="M9.2 7h5.6M9.2 17h5.6" />
          </>
        )
      case 'genomeMap':
        return (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="M8.1 6.6c2.7 2.5 4.8 8.5 5.1 12.9M15.9 6.6c-2.7 2.5-4.8 8.5-5.1 12.9M7.7 10h8.6M7.7 14h8.6" />
          </>
        )
      case 'expression':
        return <path d="M4.5 19h15M6.3 16V9.8M9.2 16V5.4M12.1 16v-7M15 16V7.7M17.9 16v-4.2" />
      case 'singleCell':
        return (
          <>
            <circle cx="12" cy="12" r="3.4" />
            <circle cx="6.1" cy="7.2" r="1.7" />
            <circle cx="17.8" cy="7.1" r="1.7" />
            <circle cx="6.3" cy="17" r="1.7" />
            <circle cx="17.7" cy="16.8" r="1.7" />
            <path d="m8.5 10.1-1.3-1.5m8.3 1.5 1.4-1.6m-8.4 5.6-1.3 1.5m8.3-1.5 1.4 1.6" />
          </>
        )
      case 'proteomics':
        return (
          <>
            <path d="M5 16.5c2-5.8 4.2-7.9 6.5-6.9 2.4 1 .1 5.4 2.6 6.1 1.8.5 3.3-1.6 4.9-3.5" />
            <circle cx="5.4" cy="16.2" r="1.5" />
            <circle cx="11.5" cy="9.9" r="1.5" />
            <circle cx="14.1" cy="15.7" r="1.5" />
            <circle cx="19" cy="12.1" r="1.5" />
          </>
        )
      case 'structure':
        return (
          <>
            <path d="M7.3 5.3c4.1-2.4 4.9 3.1 8.1 2.6 2.2-.4 2.6 2.5 1.1 4.1-2.2 2.4-4.7.6-6.4 2.4-1.8 1.9.8 4.8-1.4 4.9-1.8.1-2.4-2.1-2.1-4.3.5-3.2 5.4-4.2 4.8-7.2-.2-1.2-1.9-1.9-4.1-2.5Z" />
            <path d="m9.3 8.9 5.1 2.2" />
          </>
        )
      case 'chemistry':
        return (
          <>
            <path d="m12 3.9 6.8 4v8.2l-6.8 4-6.8-4V7.9z" />
            <path d="m9.4 9.1 5.2 3v4.1M14.6 9.1l-5.2 3" />
          </>
        )
      case 'statistics':
        return (
          <path d="M5 4.5v15h15M7.5 16.8c1.1-5.4 2.4-8.1 4.5-8.1s3.4 2.7 4.5 8.1M8 19v-2.2M12 19v-8.4M16.5 19v-2.6" />
        )
      case 'ml':
        return (
          <>
            <circle cx="6.5" cy="7" r="2" />
            <circle cx="17.5" cy="6.5" r="2" />
            <circle cx="7" cy="17.5" r="2" />
            <circle cx="17" cy="16.5" r="2" />
            <circle cx="12" cy="11.8" r="2.2" />
            <path d="m8.2 8.1 2.3 2.2m5.2-2.4-2.3 2.3m-5 5.4 2.2-2.2m5.4 1.8-2.3-2.1" />
          </>
        )
      case 'imaging':
        return (
          <>
            <path d="M4.5 9V5h4M15.5 5h4v4M19.5 15v4h-4M8.5 19h-4v-4" />
            <circle cx="12" cy="12" r="3.7" />
            <path d="M12 8.3v-1.1M15.7 12h1.1M12 15.7v1.1M8.3 12H7.2" />
          </>
        )
      case 'writing':
        return (
          <>
            <path d="M5 5.2h9.7l4.3 4.3v9.3H5zM14.7 5.2v4.3H19" />
            <path d="m8.1 16 4.8-4.8 1.9 1.9-4.8 4.8-2.6.7z" />
          </>
        )
      case 'compute':
        return <path d="M8.3 5.5 4.5 12l3.8 6.5M15.7 5.5 19.5 12l-3.8 6.5M13.8 6.3l-3.6 11.4" />
      case 'workflow':
        return (
          <>
            <rect x="3.8" y="4.2" width="6" height="5.4" rx="1.2" />
            <rect x="14.2" y="14.4" width="6" height="5.4" rx="1.2" />
            <rect x="14.2" y="4.2" width="6" height="5.4" rx="1.2" />
            <path d="M9.8 6.9h4.4M17.2 9.6v4.8M9.8 16.9h4.4" />
          </>
        )
      case 'ethics':
        return (
          <>
            <path d="M12 3.7 19 6v5.7c0 4.2-2.8 7.2-7 8.6-4.2-1.4-7-4.4-7-8.6V6z" />
            <path d="m8.7 11.8 2.2 2.2 4.5-4.7" />
          </>
        )
      case 'publicHealth':
        return (
          <>
            <circle cx="11" cy="12" r="7.4" />
            <path d="M3.9 12h14.2M11 4.6c2.1 2.1 3.3 4.6 3.3 7.4S13.1 17.3 11 19.4c-2.1-2.1-3.3-4.6-3.3-7.4S8.9 6.7 11 4.6Z" />
            <path d="M18.4 13.3v6M15.4 16.3h6" />
          </>
        )
      case 'microbiome':
        return (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="M8.7 8.2c1.6.2 2.5 1 2.4 2.4M15.3 8c-.6 1.3-.3 2.3.8 3.1M9.1 15.1c1.2.2 2.2.7 3.1 1.7M14.2 14.1c.8.2 1.5.8 1.9 1.7" />
            <circle cx="8.3" cy="13.3" r=".8" fill="currentColor" stroke="none" />
            <circle cx="13" cy="10.5" r=".8" fill="currentColor" stroke="none" />
            <circle cx="16.1" cy="15.2" r=".8" fill="currentColor" stroke="none" />
          </>
        )
      case 'neuro':
        return (
          <>
            <circle cx="11.4" cy="12" r="2.7" />
            <path d="M9 10.1C7.2 7.9 5.7 8.4 5 6.2M9.6 9.5c-.8-2.6.3-3.8 2.2-4.1M14.1 10.6c2.2-1.2 2.3-3.5 4.4-3.9M13.8 13.2c2.1 1.6 4.1 1.4 5 3.2M11.7 14.7c-1.3 2.2-3.3 2-4.2 4.1M9.9 13.9c-1.9 1.2-2.1 3.1-4.3 3.2" />
            <circle cx="5" cy="6.1" r=".8" fill="currentColor" stroke="none" />
            <circle cx="19.1" cy="6.7" r=".8" fill="currentColor" stroke="none" />
            <circle cx="18.8" cy="16.5" r=".8" fill="currentColor" stroke="none" />
            <circle cx="6.6" cy="18.2" r=".8" fill="currentColor" stroke="none" />
          </>
        )
      case 'drug':
        return (
          <>
            <path
              d="m7 16.9 9.8-9.8a3.3 3.3 0 0 0-4.7-4.7L2.3 12.2a3.3 3.3 0 0 0 4.7 4.7Z"
              transform="translate(2.8 2.2) rotate(3 12 12)"
            />
            <path d="m8.9 8.8 6.3 6.3" />
          </>
        )
      case 'visualization':
        return (
          <>
            <path d="M4.5 19h15M6.5 16.5v-5M10 16.5V7.8M13.5 16.5v-3.2M17 16.5V5.5" />
            <path d="m6.3 8.8 3.4-2.7 3.4 2 4.1-4" />
            <circle cx="6.3" cy="8.8" r=".85" fill="currentColor" stroke="none" />
            <circle cx="13.1" cy="8.1" r=".85" fill="currentColor" stroke="none" />
          </>
        )
      case 'regulation':
        return (
          <path d="M4.5 7.2h9.7M18.3 7.2 15 4.4M18.3 7.2 15 10M4.5 12h13.8M15 12l-3.3-2.8M15 12l-3.3 2.8M4.5 16.8h7.2M14.7 16.8h4.8" />
        )
      case 'population':
        return (
          <>
            {[6, 10, 14, 18].flatMap((x) =>
              [6, 10, 14, 18].map((y) => (
                <circle
                  key={x + '-' + y}
                  cx={x}
                  cy={y}
                  r={x === 14 && y === 10 ? 1.35 : 0.72}
                  fill="currentColor"
                  stroke="none"
                  opacity={x === 14 && y === 10 ? 1 : 0.5}
                />
              ))
            )}
            <path d="M4.2 20c2.8-3.2 11.4-3.5 15.6 0" />
          </>
        )
      case 'variant':
        return (
          <>
            <path d="M12 3.5v17M12 7.2 7.2 4.5M12 7.2l4.8-2.7M12 15.8l-4.8 2.7M12 15.8l4.8 2.7" />
            <circle cx="12" cy="7.2" r="1.2" />
            <circle cx="12" cy="15.8" r="1.2" />
            <path d="m8.2 11.9 2.1 1.1m5.5-1.1-2.1 1.1" />
          </>
        )
      case 'cancer':
        return (
          <>
            <path d="M7.1 14.9c-2.9-1.8-2.7-5.7.4-7.2 1.4-3.5 6.4-3.6 7.9-.3 3.2 1.1 3.8 4.8 1.3 6.8-1.2 3.4-5.7 4.3-8 1.6-1.1.6-1.9.2-2.6-.9Z" />
            <path d="m9.4 11.7 1.2 1.2 2-2.2 1.1 1.1 1.6-1.8" />
          </>
        )
      case 'archive':
        return <path d="M5 5.2h14v4H5zM6.2 9.2h11.6v9.6H6.2zM9.2 12.2h5.6M9.2 15.2h5.6" />
      case 'research':
        return (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="M12 4v3.1M12 16.9V20M4 12h3.1M16.9 12H20M12 9.1a2.9 2.9 0 1 1 0 5.8 2.9 2.9 0 0 1 0-5.8Z" />
          </>
        )
      case 'molecule':
        return (
          <>
            <circle cx="6.2" cy="15.5" r="2" />
            <circle cx="12" cy="7.3" r="2" />
            <circle cx="17.8" cy="14.2" r="2" />
            <path d="m7.7 13.9 3-4.8m2.7.8 3 3.5M8.2 15.7l7.6-1.2" />
          </>
        )
      case 'species':
        return (
          <>
            <path d="M12 4.2v15.2M12 8.2 8.2 5.4M12 8.2l3.8-2.8M12 14.1l-4.5-2M12 14.1l4.5-2M12 19.4l-3.8-2.9M12 19.4l3.8-2.9" />
            <circle cx="12" cy="4.2" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="7.6" cy="4.9" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="16.4" cy="4.9" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="7.2" cy="11.6" r="1.2" fill="currentColor" stroke="none" />
            <circle cx="16.8" cy="11.6" r="1.2" fill="currentColor" stroke="none" />
          </>
        )
      case 'mcp':
        return (
          <>
            <path d="M8.4 4.2H5v5.2M15.6 4.2H19v5.2M8.4 19.8H5v-5.2M15.6 19.8H19v-5.2" />
            <circle cx="12" cy="12" r="3.2" />
            <path d="M12 8.8V5.5M12 15.2v3.3M8.8 12H5.5M15.2 12h3.3" />
          </>
        )
      case 'regulatory':
        return (
          <>
            <path d="M12 3.8 18.6 6v5.4c0 4.1-2.6 7-6.6 8.5-4-1.5-6.6-4.4-6.6-8.5V6z" />
            <path d="M7.8 12h2.1l1-2 2 4 1-2h2.3" />
          </>
        )
      case 'protein':
        return (
          <>
            <path d="M5 16.4c2.2-5.1 4.2-7.1 6.5-6.1 2.2 1 .1 5.1 2.5 5.9 1.8.5 3.4-1.6 5-3.5" />
            <circle cx="5.3" cy="16.1" r="1.4" fill="currentColor" stroke="none" />
            <circle cx="11.5" cy="10.1" r="1.4" fill="currentColor" stroke="none" />
            <circle cx="14" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
            <circle cx="19" cy="12.2" r="1.4" fill="currentColor" stroke="none" />
          </>
        )
      case 'workspace':
        return (
          <>
            <rect x="4" y="4.5" width="16" height="15" rx="2.3" />
            <path d="M9.2 4.5v15M9.2 9.5H20M12.3 12.1h4.5M12.3 15.2h3.1" />
          </>
        )
      default:
        return <circle cx="12" cy="12" r="7.5" />
    }
  })()
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      {paths}
    </svg>
  )
}

const SIZE_CLASSES: Record<ResourceIdentitySize, string> = {
  sm: 'size-7 rounded-[6px]',
  md: 'size-10 rounded-[10px]',
  lg: 'size-[52px] rounded-xl'
}

const LOGO_SIZE_CLASSES: Record<ResourceIdentitySize, string> = {
  sm: 'size-[18px]',
  md: 'size-[28px]',
  lg: 'size-[36px]'
}

const MARK_SIZE_CLASSES: Record<ResourceIdentitySize, string> = {
  sm: 'size-[18px]',
  md: 'size-[24px]',
  lg: 'size-[29px]'
}

export const SomaResourceIdentity = ({
  id,
  kind,
  domainId,
  subjectId,
  className,
  size = 'md'
}: SomaResourceIdentityProps): React.JSX.Element => {
  const officialLogo = kind === 'connector' ? OFFICIAL_CONNECTOR_LOGOS[id] : softwareLogo(id)
  const mark = markFor({ id, kind, domainId, subjectId })
  return (
    <span
      data-soma-resource-icon={domainId}
      data-soma-resource-logo={officialLogo ? id : 'soma:' + mark}
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden border border-border-300/60 bg-bg-100 text-text-000/55 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/55',
        SIZE_CLASSES[size],
        officialLogo && 'border-black/[0.09] bg-white dark:border-white/20 dark:bg-white',
        className
      )}
      aria-hidden="true"
    >
      {officialLogo ? (
        <img
          src={officialLogo}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
          className={cn('select-none object-contain', LOGO_SIZE_CLASSES[size])}
        />
      ) : (
        <MarkGlyph kind={mark} className={MARK_SIZE_CLASSES[size]} />
      )}
    </span>
  )
}

export const SomaDatabaseSourceIdentity = ({
  id,
  name,
  monogram,
  domainId,
  size = 'md',
  className
}: {
  id: string
  name: string
  monogram: string
  domainId: string
  size?: ResourceIdentitySize
  className?: string
}): React.JSX.Element => {
  const outerSize =
    size === 'sm'
      ? 'size-8 rounded-lg'
      : size === 'lg'
        ? 'size-12 rounded-xl'
        : 'size-10 rounded-[10px]'
  const monogramSize = size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-[13px]' : 'text-xs'
  return (
    <span
      data-soma-database-source-icon={id}
      data-soma-database-source-logo="soma"
      data-soma-database-source-domain={domainId}
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden border border-border-300/60 bg-bg-100 text-text-000/55 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-white/55',
        outerSize,
        className
      )}
      title={name}
      aria-hidden="true"
    >
      <span className={cn(monogramSize, 'font-semibold tracking-[-0.03em] text-text-000/60')}>
        {monogram}
      </span>
    </span>
  )
}

export const SomaResourceSourceBadge = ({ source }: { source: string }): React.JSX.Element => {
  const logo = SOURCE_LOGOS[source]
  const initial = source
    .replace(/^(The|A|An)\s+/iu, '')
    .charAt(0)
    .toUpperCase()
  return (
    <span
      data-soma-source-logo={logo ? source : 'soma:source'}
      className="inline-flex min-h-6 items-center gap-1.5 rounded-md border border-border-300/65 bg-bg-100/75 py-0.5 pl-1 pr-2 text-xs leading-4 text-text-100"
    >
      <span
        className={cn(
          'grid size-4 shrink-0 place-items-center overflow-hidden rounded-[4px]',
          logo
            ? 'border border-black/[0.05] bg-white dark:border-white/10'
            : 'border border-primary/15 bg-primary/[0.07] text-xs font-bold text-primary/75'
        )}
      >
        {logo ? (
          <img
            src={logo}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
            className="size-4 select-none object-contain"
          />
        ) : (
          <span aria-hidden="true">{initial}</span>
        )}
      </span>
      {source}
    </span>
  )
}
