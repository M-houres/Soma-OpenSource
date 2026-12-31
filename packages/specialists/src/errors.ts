/** Only domain-authored messages belong to this class; IO errors remain untrusted. */
export class SpecialistError extends Error {}
export const specialistError = (message: string): SpecialistError => new SpecialistError(message)

export type SpecialistReferenceFailureReason = 'unknown' | 'ambiguous' | 'unavailable'

/** A reference that cannot be turned into a runnable Specialist, with a stable machine-readable reason. */
export class SpecialistReferenceError extends SpecialistError {
  constructor(
    readonly reason: SpecialistReferenceFailureReason,
    message: string
  ) {
    super(message)
    this.name = 'SpecialistReferenceError'
  }
}
