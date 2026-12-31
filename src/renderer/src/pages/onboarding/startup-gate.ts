// Pure startup decision. Soma is browsable before sign-in: the account and first-run checks continue
// in the background and never turn the launch surface into a login wall or a setup wizard. Protected
// actions ask for an account when they need one.

export type StartupView = 'loading' | 'onboarding' | 'login' | 'app'

export type StartupGateInput = {
  onboardingDone: boolean
  accountState: 'checking' | 'authenticated' | 'signed-out' | 'unavailable'
}

export const resolveStartupView = (input: StartupGateInput): StartupView => {
  void input
  return 'app'
}
