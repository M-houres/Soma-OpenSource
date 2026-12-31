import type { ConnectorView, SkillView } from '../../../../../shared/settings'

import {
  presentConnectorDescription,
  presentConnectorName,
  presentConnectorPath,
  presentSkillDescription,
  presentSkillName,
  presentSkillPath
} from '../resource-catalog'

export type WorkflowModulePresentation = Readonly<{
  title: string
  description: string
  domainId: string
  domain: string
  subjectId: string
  subject: string
  directionId: string
  direction: string
  sourceLabel: 'skill' | 'connector'
}>

export const presentWorkflowSkillModule = (skill: SkillView): WorkflowModulePresentation => {
  const path = presentSkillPath(skill)
  return {
    title: presentSkillName(skill),
    description: presentSkillDescription(skill),
    domainId: path.domainId,
    domain: path.domainLabel,
    subjectId: path.subjectId,
    subject: path.subjectLabel,
    directionId: path.directionId,
    direction: path.directionLabel,
    sourceLabel: 'skill'
  }
}

export const presentWorkflowConnectorModule = (
  connector: ConnectorView
): WorkflowModulePresentation => {
  const path = presentConnectorPath(connector)
  return {
    title: presentConnectorName(connector),
    description: presentConnectorDescription(connector),
    domainId: path.domainId,
    domain: path.domainLabel,
    subjectId: path.subjectId,
    subject: path.subjectLabel,
    directionId: path.directionId,
    direction: path.directionLabel,
    sourceLabel: 'connector'
  }
}
