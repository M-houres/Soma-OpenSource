import type { SessionGoalContext } from '../../shared/session-goal'

export const buildSessionGoalReminder = (goal: SessionGoalContext): string => [
  '## Session goal (ACTIVE — MANDATORY)',
  '',
  'The user has set a durable research goal for this Session. Treat it as the primary definition of success for every turn until the user changes or completes it.',
  '',
  `Objective: ${goal.objective}`,
  ...(goal.successCriteria ? [`Success criteria: ${goal.successCriteria}`] : []),
  ...(goal.constraints ? [`Constraints: ${goal.constraints}`] : []),
  '',
  'Rules:',
  '- Keep work aligned with this objective. Do not silently narrow, broaden, or replace it.',
  '- If a material decision would change the objective, success criteria, or constraints, ask the user before changing scope.',
  '- Before claiming the goal is complete, check each success criterion and state the concrete evidence that satisfies it. If evidence is missing, continue working or report the gap.',
  '- A completed turn does not by itself mean the goal is complete. Distinguish task progress from goal completion.'
].join('\n')
