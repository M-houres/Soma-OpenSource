const E2E_ALLOW_INTERNAL_AGENT_FRAMEWORKS = 'OPEN_SCIENCE_E2E_ALLOW_INTERNAL_AGENT_FRAMEWORKS'

// Packaged Soma always routes through the released framework surface. Source-tree acceptance runs
// still exercise the internal adapters (their fixtures speak the ACP protocol directly), so they
// may opt in explicitly. The packaged check is first and unconditional: no environment variable can
// reopen internal frameworks in a customer build.
export const shouldEnforceReleasedAgentFrameworks = (
  packaged: boolean,
  environment: NodeJS.ProcessEnv
): boolean => packaged || environment[E2E_ALLOW_INTERNAL_AGENT_FRAMEWORKS] !== '1'
