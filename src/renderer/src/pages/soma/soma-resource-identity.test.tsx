import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  SomaDatabaseSourceIdentity,
  SomaResourceIdentity,
  SomaResourceSourceBadge
} from './soma-resource-identity'

const renderIdentity = (
  id: string,
  kind: 'skill' | 'connector',
  domainId: string,
  subjectId?: string
): string =>
  renderToStaticMarkup(
    <SomaResourceIdentity id={id} kind={kind} domainId={domainId} subjectId={subjectId} />
  )

describe('Soma resource identity', () => {
  it('uses an official mark only when the resource is the same brand', () => {
    expect(renderIdentity('pubmed', 'connector', 'literature')).toContain(
      'data-soma-resource-logo="pubmed"'
    )
    expect(renderIdentity('cellxgene-discover', 'connector', 'omics')).toContain(
      'data-soma-resource-logo="cellxgene-discover"'
    )
    expect(renderIdentity('cancer-models', 'connector', 'clinical')).toContain(
      'data-soma-resource-logo="cancer-models"'
    )
    expect(renderIdentity('cellosaurus', 'connector', 'structure')).toContain(
      'data-soma-resource-logo="cellosaurus"'
    )
    expect(renderIdentity('alliance', 'connector', 'genomics')).toContain(
      'data-soma-resource-logo="alliance"'
    )
    expect(renderIdentity('drug-regulatory', 'connector', 'clinical')).toContain(
      'data-soma-resource-logo="drug-regulatory"'
    )
    for (const id of [
      'chemistry',
      'genes',
      'genomes',
      'human-genetics',
      'literature',
      'omics-archives',
      'protein-annotation',
      'regulation',
      'structures',
      'variants'
    ]) {
      expect(renderIdentity(id, 'connector', 'genomics')).toContain(
        `data-soma-resource-logo="${id}"`
      )
    }
    expect(renderIdentity('expression', 'connector', 'genomics')).toContain(
      'data-soma-resource-logo="soma:expression"'
    )
    expect(renderIdentity('scikit-learn', 'skill', 'methods')).toContain(
      'data-soma-resource-logo="scikit-learn"'
    )
    expect(renderIdentity('alphafold2', 'skill', 'drug-structure')).toContain(
      'data-soma-resource-logo="alphafold2"'
    )
    expect(renderIdentity('qiime2-amplicon', 'skill', 'life-sciences')).toContain(
      'data-soma-resource-logo="qiime2-amplicon"'
    )
    for (const id of ['scanpy', 'pymc', 'pytorch-lightning', 'gget']) {
      expect(renderIdentity(id, 'skill', 'methods')).toContain(`data-soma-resource-logo="${id}"`)
    }
  })

  it('uses an original Soma discipline mark for multi-source resources', () => {
    expect(renderIdentity('clinical-genomics', 'connector', 'clinical')).toContain(
      'data-soma-resource-logo="soma:'
    )
    expect(renderIdentity('biorxiv', 'connector', 'literature')).toContain(
      'data-soma-resource-logo="soma:'
    )
  })

  it('does not reuse another project logo for a related but different tool', () => {
    for (const id of ['zarr-python', 'scikit-bio', 'scikit-survival']) {
      expect(renderIdentity(id, 'skill', 'methods')).toContain('data-soma-resource-logo="soma:')
    }
  })

  it('shows an official source mark only for an exact upstream source', () => {
    expect(renderToStaticMarkup(<SomaResourceSourceBadge source="Semantic Scholar" />)).toContain(
      'src="/src/renderer/src/assets/soma-resource-logos/semantic-scholar.png"'
    )
    expect(renderToStaticMarkup(<SomaResourceSourceBadge source="OpenAlex" />)).toContain(
      'src="/src/renderer/src/assets/soma-resource-logos/openalex.png"'
    )
    expect(
      renderToStaticMarkup(<SomaResourceSourceBadge source="Broad Single Cell Portal" />)
    ).toContain('src="/src/renderer/src/assets/soma-resource-logos/broad-single-cell.png"')
  })

  it('uses a stable monogram for every database source instead of upstream logos', () => {
    const markup = renderToStaticMarkup(
      <SomaDatabaseSourceIdentity
        id="SOMA-DB-0002"
        name="SEER"
        monogram="SE"
        domainId="clinical-population"
      />
    )

    expect(markup).toContain('data-soma-database-source-logo="soma"')
    expect(markup).toContain('>SE</span>')
    expect(markup).not.toContain('<img')
  })
})
