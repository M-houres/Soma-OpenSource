import { z } from 'zod'

export const SOMA_CASE_VARIABLE_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u

const variableIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(SOMA_CASE_VARIABLE_ID_PATTERN)

const variableLabelSchema = z.string().trim().min(1).max(160)
const variableDescriptionSchema = z.string().trim().min(1).max(1_000)

const baseVariableShape = {
  id: variableIdSchema,
  label: variableLabelSchema,
  description: variableDescriptionSchema
} as const

const stringVariableSchema = z
  .object({
    ...baseVariableShape,
    type: z.literal('string'),
    defaultValue: z.string().max(4_000),
    minLength: z.number().int().min(0).max(4_000).optional(),
    maxLength: z.number().int().min(1).max(4_000).optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.minLength !== undefined && value.defaultValue.length < value.minLength) {
      context.addIssue({
        code: 'custom',
        path: ['defaultValue'],
        message: `Default value must contain at least ${value.minLength} characters.`
      })
    }
    if (value.maxLength !== undefined && value.defaultValue.length > value.maxLength) {
      context.addIssue({
        code: 'custom',
        path: ['defaultValue'],
        message: `Default value must contain at most ${value.maxLength} characters.`
      })
    }
    if (
      value.minLength !== undefined &&
      value.maxLength !== undefined &&
      value.minLength > value.maxLength
    ) {
      context.addIssue({
        code: 'custom',
        path: ['maxLength'],
        message: 'maxLength must be greater than or equal to minLength.'
      })
    }
  })

const numberVariableSchema = z
  .object({
    ...baseVariableShape,
    type: z.literal('number'),
    defaultValue: z.number().finite(),
    minimum: z.number().finite().optional(),
    maximum: z.number().finite().optional()
  })
  .strict()
  .superRefine((value, context) => {
    if (value.minimum !== undefined && value.defaultValue < value.minimum) {
      context.addIssue({
        code: 'custom',
        path: ['defaultValue'],
        message: `Default value must be greater than or equal to ${value.minimum}.`
      })
    }
    if (value.maximum !== undefined && value.defaultValue > value.maximum) {
      context.addIssue({
        code: 'custom',
        path: ['defaultValue'],
        message: `Default value must be less than or equal to ${value.maximum}.`
      })
    }
    if (
      value.minimum !== undefined &&
      value.maximum !== undefined &&
      value.minimum > value.maximum
    ) {
      context.addIssue({
        code: 'custom',
        path: ['maximum'],
        message: 'maximum must be greater than or equal to minimum.'
      })
    }
  })

const booleanVariableSchema = z
  .object({
    ...baseVariableShape,
    type: z.literal('boolean'),
    defaultValue: z.boolean()
  })
  .strict()

const enumOptionSchema = z
  .object({
    value: z.string().trim().min(1).max(200),
    label: variableLabelSchema
  })
  .strict()

const enumVariableSchema = z
  .object({
    ...baseVariableShape,
    type: z.literal('enum'),
    defaultValue: z.string().trim().min(1).max(200),
    options: z.array(enumOptionSchema).min(1).max(200)
  })
  .strict()
  .superRefine((value, context) => {
    const seen = new Set<string>()
    value.options.forEach((option, index) => {
      if (seen.has(option.value)) {
        context.addIssue({
          code: 'custom',
          path: ['options', index, 'value'],
          message: `Duplicate option value "${option.value}".`
        })
      }
      seen.add(option.value)
    })
    if (!seen.has(value.defaultValue)) {
      context.addIssue({
        code: 'custom',
        path: ['defaultValue'],
        message: 'Default value must match one of the declared options.'
      })
    }
  })

export const somaCaseVariableSchema = z.discriminatedUnion('type', [
  stringVariableSchema,
  numberVariableSchema,
  booleanVariableSchema,
  enumVariableSchema
])

export type SomaCaseVariable = z.infer<typeof somaCaseVariableSchema>

export const somaCaseVariableValueSchema = z.union([z.string(), z.number().finite(), z.boolean()])
export type SomaCaseVariableValue = z.infer<typeof somaCaseVariableValueSchema>

export const somaCaseVariableValuesSchema = z.record(
  z.string(),
  somaCaseVariableValueSchema
)
export type SomaCaseVariableValues = z.infer<typeof somaCaseVariableValuesSchema>

export class SomaCaseVariableError extends Error {
  constructor(
    readonly code: 'unknown-variable' | 'invalid-variable-value',
    message: string
  ) {
    super(message)
    this.name = 'SomaCaseVariableError'
  }
}

const defaultValues = (variables: readonly SomaCaseVariable[]): SomaCaseVariableValues =>
  Object.fromEntries(variables.map((variable) => [variable.id, variable.defaultValue]))

const validateValue = (variable: SomaCaseVariable, value: SomaCaseVariableValue): void => {
  const fail = (reason: string): never => {
    throw new SomaCaseVariableError(
      'invalid-variable-value',
      `Variable "${variable.id}" ${reason}.`
    )
  }

  if (variable.type === 'string') {
    if (typeof value !== 'string') return fail('must be a string')
    if (value.length < (variable.minLength ?? 0)) fail(`must contain at least ${variable.minLength} characters`)
    if (variable.maxLength !== undefined && value.length > variable.maxLength) {
      fail(`must contain at most ${variable.maxLength} characters`)
    }
    return
  }
  if (variable.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fail('must be a finite number')
    if (variable.minimum !== undefined && value < variable.minimum) {
      fail(`must be greater than or equal to ${variable.minimum}`)
    }
    if (variable.maximum !== undefined && value > variable.maximum) {
      fail(`must be less than or equal to ${variable.maximum}`)
    }
    return
  }
  if (variable.type === 'boolean') {
    if (typeof value !== 'boolean') return fail('must be true or false')
    return
  }
  if (typeof value !== 'string' || !variable.options.some((option) => option.value === value)) {
    fail('must match one of the declared options')
  }
}

export const resolveSomaCaseVariables = (
  variables: readonly SomaCaseVariable[],
  overrides: Readonly<Record<string, unknown>> = {}
): SomaCaseVariableValues => {
  const byId = new Map(variables.map((variable) => [variable.id, variable]))
  for (const id of Object.keys(overrides)) {
    if (!byId.has(id)) {
      throw new SomaCaseVariableError(
        'unknown-variable',
        `Variable "${id}" is not declared by this case.`
      )
    }
  }
  const values: SomaCaseVariableValues = { ...defaultValues(variables) }
  for (const variable of variables) {
    if (!Object.prototype.hasOwnProperty.call(overrides, variable.id)) continue
    const value = overrides[variable.id]
    validateValue(variable, value as SomaCaseVariableValue)
    values[variable.id] = value as SomaCaseVariableValue
  }
  return values
}

export const changedSomaCaseVariableIds = (
  variables: readonly SomaCaseVariable[],
  previous: Readonly<Record<string, unknown>> | undefined,
  next: Readonly<Record<string, unknown>>
): string[] =>
  variables
    .map((variable) => variable.id)
    .filter((id) => previous?.[id] !== next[id])

type DependentStep = Readonly<{
  id: string
  needs: readonly string[]
  usesVariables: readonly string[]
}>

export const affectedSomaCaseStepIds = (
  steps: readonly DependentStep[],
  changedVariableIds: readonly string[]
): string[] => {
  const changed = new Set(changedVariableIds)
  if (changed.size === 0) return []
  const affected = new Set(
    steps
      .filter((step) => step.usesVariables.some((id) => changed.has(id)))
      .map((step) => step.id)
  )
  let added = true
  while (added) {
    added = false
    for (const step of steps) {
      if (affected.has(step.id)) continue
      if (step.needs.some((dependency) => affected.has(dependency))) {
        affected.add(step.id)
        added = true
      }
    }
  }
  return steps.filter((step) => affected.has(step.id)).map((step) => step.id)
}
