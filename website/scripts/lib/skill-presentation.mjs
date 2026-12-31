const REQUIREMENT_LABELS = Object.freeze({
  gpu: '需要 GPU 加速环境',
  cpu: '可仅使用 CPU 运行',
  internet: '需要联网获取数据或调用服务',
  python: '需要 Python 运行环境',
  r: '需要 R 运行环境',
  docker: '需要容器运行环境',
  'native-windows': 'Windows 本地运行',
  'native-windows-service': 'Windows 后台服务',
  'native-windows-gpu': 'Windows 本地 GPU 运行',
  'reference-workflow': '参考工作流',
  本地离线包: '本地离线运行',
  本地: '本地运行'
})

const GENERIC_INPUTS = new Set([
  '由 SKILL.md 规定的真实研究数据、参数与研究材料；禁止用演示数据冒充结果。',
  '由该技能 SKILL.md 规定的科研数据、文件、序列、参数或研究材料'
])
const GENERIC_OUTPUTS = new Set([
  '按 SKILL.md 约定生成可核验的研究产物；实际结果必须在运行后检查。'
])
const GENERIC_RUN_NOTES = new Set(['结果需结合真实研究数据与任务运行记录核验。'])

export function requirementLabel(value) {
  return REQUIREMENT_LABELS[String(value).toLowerCase()] ?? value
}

export function publicSkillPresentation(skill) {
  const publicRequirements = (Array.isArray(skill.requirements) ? skill.requirements : []).filter(
    (item) => !/SKILL\.md/iu.test(String(item))
  )
  return {
    input:
      skill.input && !GENERIC_INPUTS.has(skill.input)
        ? skill.input
        : '由研究问题决定的具体数据、文件或参数。',
    output:
      skill.output && !GENERIC_OUTPUTS.has(skill.output)
        ? skill.output
        : '分析结果、图表、报告与可追溯的研究记录；具体交付物由研究任务决定。',
    requirements: publicRequirements.length
      ? publicRequirements
      : ['具体的输入材料由研究问题决定', '运行环境由 Soma 在加入研究时检查'],
    runNote: skill.runNote && !GENERIC_RUN_NOTES.has(skill.runNote) ? skill.runNote : ''
  }
}
