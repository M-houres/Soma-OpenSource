import {
  SOMA_WORKFLOW_SCHEMA_VERSION,
  type SomaWorkflow,
  type WorkflowCategory,
  type WorkflowEdge
} from './workflow-contract'

type WorkflowTemplateNode = {
  id: string
  title: string
  description: string
  category: WorkflowCategory
  x: number
  y: number
  moduleId?: string
}

export type WorkflowTemplate = Readonly<
  Pick<SomaWorkflow, 'id' | 'name' | 'domain' | 'description'> & {
    nodes: WorkflowTemplateNode[]
    edges: Array<readonly [string, string]>
  }
>

const edge = (from: string, to: string): WorkflowEdge => ({
  id: `edge-${from}-${to}`,
  from,
  to
})

export const WORKFLOW_TEMPLATES: ReadonlyArray<WorkflowTemplate> = [
  {
    id: 'template-wgs-germline',
    name: 'WGS germline variant analysis',
    domain: 'Genomics',
    description:
      'Identify germline variants from whole-genome sequencing, then branch into clinical interpretation and inheritance analysis before reporting.',
    nodes: [
      {
        id: 'fastq',
        title: 'Collect FASTQ and sample metadata',
        description:
          'Confirm sample identity, sequencing files, reference genome, and the pedigree or case context.',
        category: 'input',
        x: 280,
        y: 36
      },
      {
        id: 'align',
        title: 'Align and deduplicate',
        description: 'Convert FASTQ files to analysis-ready BAM and inspect alignment quality.',
        category: 'prep',
        x: 280,
        y: 164,
        moduleId: 'fastq-preprocess'
      },
      {
        id: 'call',
        title: 'Call germline variants',
        description: 'Use GATK HaplotypeCaller or DeepVariant with documented reference inputs.',
        category: 'prep',
        x: 280,
        y: 292
      },
      {
        id: 'filter',
        title: 'Filter variants',
        description: 'Apply hard filters or VQSR and record the retained quality evidence.',
        category: 'prep',
        x: 280,
        y: 420
      },
      {
        id: 'annotate',
        title: 'Annotate variants',
        description: 'Annotate consequences and population frequencies with VEP or ANNOVAR.',
        category: 'analysis',
        x: 280,
        y: 548
      },
      {
        id: 'pathogenicity',
        title: 'Assess pathogenicity',
        description: 'Review evidence and assign ACMG classifications with explicit boundaries.',
        category: 'analysis',
        x: 52,
        y: 676
      },
      {
        id: 'inheritance',
        title: 'Analyze inheritance',
        description: 'Use pedigree and segregation evidence to evaluate inheritance patterns.',
        category: 'analysis',
        x: 508,
        y: 676
      },
      {
        id: 'report',
        title: 'Produce variant report',
        description: 'Combine confirmed findings, interpretation evidence, and limitations.',
        category: 'output',
        x: 280,
        y: 804
      }
    ],
    edges: [
      ['fastq', 'align'],
      ['align', 'call'],
      ['call', 'filter'],
      ['filter', 'annotate'],
      ['annotate', 'pathogenicity'],
      ['annotate', 'inheritance'],
      ['pathogenicity', 'report'],
      ['inheritance', 'report']
    ]
  },
  {
    id: 'template-bulk-rnaseq',
    name: 'Bulk RNA-seq analysis',
    domain: 'Transcriptomics',
    description:
      'Move from sequencing reads through quantification and differential expression to functional interpretation and a reviewed report.',
    nodes: [
      {
        id: 'fastq',
        title: 'Collect FASTQ and sample design',
        description:
          'Confirm sample identities, groups, sequencing files, reference annotation, and expected contrasts.',
        category: 'input',
        x: 280,
        y: 36
      },
      {
        id: 'qc',
        title: 'Sequence QC',
        description: 'Check read quality, adapters, duplication, and sample-level anomalies.',
        category: 'prep',
        x: 280,
        y: 164,
        moduleId: 'fastq-preprocess'
      },
      {
        id: 'align',
        title: 'Align reads',
        description: 'Align reads to the selected reference and inspect mapping quality.',
        category: 'prep',
        x: 280,
        y: 292,
        moduleId: 'rnaseq-mapping'
      },
      {
        id: 'count',
        title: 'Quantify genes',
        description: 'Generate a gene-level count matrix with a frozen annotation version.',
        category: 'analysis',
        x: 280,
        y: 420,
        moduleId: 'rnaseq-gene-count'
      },
      {
        id: 'de',
        title: 'Differential expression',
        description: 'Define contrasts and run a documented differential expression analysis.',
        category: 'analysis',
        x: 280,
        y: 548,
        moduleId: 'rnaseq-deg'
      },
      {
        id: 'enrichment',
        title: 'Functional enrichment',
        description: 'Interpret enriched pathways while separating discovery from validation.',
        category: 'analysis',
        x: 52,
        y: 676,
        moduleId: 'rnaseq-enrichment'
      },
      {
        id: 'figures',
        title: 'Check expression figures',
        description: 'Review PCA, heatmaps, volcano plots, and sample consistency.',
        category: 'analysis',
        x: 508,
        y: 676,
        moduleId: 'rnaseq-pca-heatmap'
      },
      {
        id: 'report',
        title: 'Deliver analysis report',
        description: 'Summarize methods, findings, sensitivity checks, and reproducible outputs.',
        category: 'output',
        x: 280,
        y: 804,
        moduleId: 'rnaseq-standard-report'
      }
    ],
    edges: [
      ['fastq', 'qc'],
      ['qc', 'align'],
      ['align', 'count'],
      ['count', 'de'],
      ['de', 'enrichment'],
      ['de', 'figures'],
      ['enrichment', 'report'],
      ['figures', 'report']
    ]
  },
  {
    id: 'template-evidence-review',
    name: 'Evidence synthesis and review',
    domain: 'Evidence synthesis',
    description:
      'Frame a review question, search and screen evidence, extract findings, assess quality, and produce a traceable synthesis.',
    nodes: [
      {
        id: 'question',
        title: 'Frame the review question',
        description:
          'Define the population, intervention, comparison, outcome, and intended decision.',
        category: 'input',
        x: 280,
        y: 36
      },
      {
        id: 'search',
        title: 'Search and deduplicate',
        description: 'Run reproducible database searches and retain the exact query and date.',
        category: 'prep',
        x: 280,
        y: 164
      },
      {
        id: 'screen',
        title: 'Screen evidence',
        description: 'Record inclusion decisions, exclusion reasons, and reviewer disagreements.',
        category: 'prep',
        x: 280,
        y: 292
      },
      {
        id: 'extract',
        title: 'Extract study data',
        description:
          'Extract outcomes, methods, populations, and uncertainty into a structured table.',
        category: 'analysis',
        x: 52,
        y: 420
      },
      {
        id: 'quality',
        title: 'Assess evidence quality',
        description: 'Apply an appropriate risk-of-bias or certainty framework.',
        category: 'analysis',
        x: 508,
        y: 420
      },
      {
        id: 'synthesis',
        title: 'Synthesize findings',
        description:
          'Compare findings, explain heterogeneity, and state the strength of conclusions.',
        category: 'analysis',
        x: 280,
        y: 548
      },
      {
        id: 'report',
        title: 'Write traceable report',
        description:
          'Deliver the synthesis with citations, search record, evidence table, and limitations.',
        category: 'output',
        x: 280,
        y: 676
      }
    ],
    edges: [
      ['question', 'search'],
      ['search', 'screen'],
      ['screen', 'extract'],
      ['screen', 'quality'],
      ['extract', 'synthesis'],
      ['quality', 'synthesis'],
      ['synthesis', 'report']
    ]
  },
  {
    id: 'template-document-review',
    name: 'Document review and revision',
    domain: 'Scientific writing',
    description:
      'Review a manuscript or report, verify citations and evidence, prioritize issues, and produce a defensible revision.',
    nodes: [
      {
        id: 'intake',
        title: 'Read the document and review brief',
        description: 'Identify the audience, claims, target venue, and requested review scope.',
        category: 'input',
        x: 280,
        y: 36
      },
      {
        id: 'argument',
        title: 'Map argument and evidence',
        description: 'Connect major claims with tables, figures, methods, and cited evidence.',
        category: 'analysis',
        x: 280,
        y: 164
      },
      {
        id: 'citations',
        title: 'Verify citations',
        description:
          'Check bibliographic identity and whether each source supports the attached claim.',
        category: 'analysis',
        x: 52,
        y: 292
      },
      {
        id: 'methods',
        title: 'Check methods and statistics',
        description: 'Inspect design, analysis choices, uncertainty, and reporting completeness.',
        category: 'analysis',
        x: 508,
        y: 292
      },
      {
        id: 'prioritize',
        title: 'Prioritize revision issues',
        description: 'Separate blocking problems from clarity and presentation improvements.',
        category: 'analysis',
        x: 280,
        y: 420
      },
      {
        id: 'revise',
        title: 'Revise the document',
        description:
          'Apply approved edits, preserve source meaning, and update affected references.',
        category: 'analysis',
        x: 280,
        y: 548
      },
      {
        id: 'deliver',
        title: 'Deliver revised files',
        description:
          'Provide the revised document, change summary, and remaining unresolved issues.',
        category: 'output',
        x: 280,
        y: 676
      }
    ],
    edges: [
      ['intake', 'argument'],
      ['argument', 'citations'],
      ['argument', 'methods'],
      ['citations', 'prioritize'],
      ['methods', 'prioritize'],
      ['prioritize', 'revise'],
      ['revise', 'deliver']
    ]
  }
]

export const templateToWorkflow = (template: WorkflowTemplate, now = new Date()): SomaWorkflow => {
  const timestamp = now.toISOString()
  return {
    schemaVersion: SOMA_WORKFLOW_SCHEMA_VERSION,
    id: template.id,
    name: template.name,
    domain: template.domain,
    description: template.description,
    mode: 'guide',
    nodes: template.nodes.map(({ moduleId, ...node }) => ({
      ...node,
      ...(moduleId ? { module: { kind: 'skill' as const, id: moduleId } } : {})
    })),
    edges: template.edges.map(([from, to]) => edge(from, to)),
    createdAt: timestamp,
    updatedAt: timestamp
  }
}
