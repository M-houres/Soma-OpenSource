export declare const somaG3NodePrompt: string
export declare const somaG3FailurePrompt: string
export declare const somaG3RecoveryPrompt: string
export declare const somaG3DocumentPrompt: string
export declare const somaG3NodeSkillName: string
export declare const somaG3DocumentSkillName: string
export declare const somaG3NodeDocumentMarker: string
export declare const somaG3DocumentMarker: string
export declare const somaG3NodeResultMarker: string
export declare const somaG3ExpectedFailureMarker: string

export declare function runSomaG3ExecutionProbe(options: {
  sessionId: string
  prompt: string
  withMcpClient: (...args: unknown[]) => Promise<unknown>
  toolResult: (toolName: string, result: unknown) => unknown
  emit: (update: Record<string, unknown>) => Promise<void>
}): Promise<string | undefined>
