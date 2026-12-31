import type { SkillAdmissionOutcome } from '../skills/admission'

// The only admission surface the HTTP/CLI/scheduled Task path needs. The implementation owns
// Specialist resolution and the Skill catalog; Task never rebuilds either.
type TaskRunAdmissionPort = {
  evaluate(input: {
    role?: 'primary' | 'secondary'
    selectedSkillIds: readonly string[]
    specialistReference?: string
  }): Promise<SkillAdmissionOutcome>
}

type TaskControlPorts = {
  specialists: {
    resolve(reference: string): Promise<{ id: string }>
  }
  runAdmission?: TaskRunAdmissionPort
}

export type { TaskControlPorts, TaskRunAdmissionPort }
