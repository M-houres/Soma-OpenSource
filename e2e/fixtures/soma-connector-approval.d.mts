export declare const somaConnectorApprovalPrompt: string

export declare function runSomaConnectorApprovalProbe(
  sessionId: string,
  withMcpClient: (
    sessionId: string,
    serverName: string,
    run: (client: { callTool: (...args: unknown[]) => Promise<unknown> }) => Promise<unknown>
  ) => Promise<unknown>,
  toolResult: (toolName: string, result: unknown) => unknown,
  emit: (update: Record<string, unknown>) => Promise<void>
): Promise<{ reply: string }>
