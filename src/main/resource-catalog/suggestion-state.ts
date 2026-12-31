export type SomaResourceType = 'skill' | 'connector' | 'database' | 'expert'

export const suggestionKey = (type: SomaResourceType, id: string): string => `${type}:${id}`

// Session-scoped and deliberately not persisted. Installed/dismissed resources stay suppressed for
// the lifetime of the runtime MCP process, which is one agent session.
export class SessionSuggestionState {
  private readonly suggested = new Set<string>()
  private readonly dismissed = new Set<string>()
  private readonly installed = new Set<string>()

  isSuggested(type: SomaResourceType, id: string): boolean {
    return this.suggested.has(suggestionKey(type, id))
  }

  isDismissed(type: SomaResourceType, id: string): boolean {
    return this.dismissed.has(suggestionKey(type, id))
  }

  isInstalled(type: SomaResourceType, id: string): boolean {
    return this.installed.has(suggestionKey(type, id))
  }

  markSuggested(type: SomaResourceType, id: string): void {
    this.suggested.add(suggestionKey(type, id))
  }

  dismiss(type: SomaResourceType, id: string): void {
    this.dismissed.add(suggestionKey(type, id))
  }

  markInstalled(type: SomaResourceType, id: string): void {
    this.installed.add(suggestionKey(type, id))
  }

  reset(): void {
    this.suggested.clear()
    this.dismissed.clear()
    this.installed.clear()
  }
}
