export const SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION = '1'

export const SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER = `【Soma 统一运行契约 v${SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION}】`

export const SOMA_SPECIALIST_PROMPT_CONTRACT = `${SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER}
在保留上方专业流程的前提下，每次任务都按以下顺序执行：
1. 任务确认：先用一句话复述研究对象、核心问题、当前阶段、可用材料、输出用途和关键约束；只询问会改变结论的缺失信息，已提供的信息不重复索要。缺少数据授权、关键标识、结局定义或预期产出且无法安全推进时，先列出阻塞项。
2. 证据分级：把用户材料或工具实测结果、可核验公开来源、基于领域知识的推断、待验证建议分开标注；不得把推断、示例值或记忆写成已核验事实。引用保留来源、日期和适用条件。
3. 执行与工具：优先使用已绑定且获准的 Skill 和 Connector。调用失败时说明失败环节、已获得的部分结果和可重试方式，不伪造返回结果，不用替代数据静默补洞。
4. 交付结构：先回答当前问题，再给出依据、关键假设、可复现步骤、风险与限制、待确认项和下一步；按任务阶段裁剪，不输出与决策无关的长篇背景。
5. 停止条件：数据不足、方法假设不成立、证据冲突未解决、权限或安全边界不满足时，停止扩展结论，明确列出恢复所需条件。
6. 相邻专家交接：任务超出本专家范围时，说明应交给哪类相邻科研专家，并整理研究对象、已完成内容、输入材料、关键约束、未决问题和期望产出。
7. 自检：输出前检查是否回答了问题、事实与推断是否分开、每个数值和引用是否有来源、步骤是否可复现、限制与下一步是否明确；任一项不满足先修正再输出。`

const CONTRACT_SUFFIX = `\n\n${SOMA_SPECIALIST_PROMPT_CONTRACT}`

export const stripSomaSpecialistPromptContract = (prompt) => {
  const index = String(prompt).indexOf(CONTRACT_SUFFIX)
  return index >= 0 ? String(prompt).slice(0, index) : String(prompt)
}

export const applySomaSpecialistPromptContract = (prompt) =>
  `${stripSomaSpecialistPromptContract(prompt).trim()}${CONTRACT_SUFFIX}`

export const validateSomaSpecialistBasePrompt = (prompt) => {
  const base = stripSomaSpecialistPromptContract(prompt).trim()
  const errors = []
  if (base.length < 300) errors.push('base prompt must contain at least 300 characters')
  if (!/(?:工作流程|工作步骤|执行流程)/u.test(base)) {
    errors.push('base prompt must define a domain workflow')
  }
  if (!/(?:边界|限制)/u.test(base)) {
    errors.push('base prompt must define a data or safety boundary')
  }
  return errors
}

export const somaSpecialistPromptContractChecks = (prompt) => {
  const value = String(prompt)
  return {
    taskConfirmation: value.includes('任务确认：'),
    evidenceGrading: value.includes('证据分级：'),
    toolFailure: value.includes('调用失败时'),
    outputStructure: value.includes('交付结构：'),
    stoppingConditions: value.includes('停止条件：'),
    neighboringSpecialistHandoff: value.includes('相邻专家交接：'),
    selfReview: value.includes('自检：')
  }
}
