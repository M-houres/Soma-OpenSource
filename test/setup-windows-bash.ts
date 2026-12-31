// GitHub's Windows runners expose POSIX shell steps through Git Bash. Local Windows
// installations can put WSL's bash.exe first instead, which does not forward the
// Windows process environment in the same way. Prefer Git Bash for shell-contract
// tests while leaving non-Windows hosts and production code untouched.

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, dirname, resolve } from 'node:path'

if (process.platform === 'win32') {
  const candidates = [process.env.SOMA_GIT_BASH_PATH]
  try {
    const git = execFileSync('where.exe', ['git'], { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean)
    if (git) candidates.push(resolve(dirname(git), '..', 'bin', 'bash.exe'))
  } catch {
    // Git may be absent on a minimal host; the tests will report their own failure.
  }
  candidates.push('C:\\Program Files\\Git\\bin\\bash.exe')

  const bash = candidates.find((candidate) => candidate && existsSync(candidate))
  if (bash) {
    const bin = dirname(bash)
    const entries = (process.env.PATH ?? '').split(delimiter)
    if (!entries.includes(bin)) {
      process.env.PATH = `${bin}${delimiter}${process.env.PATH ?? ''}`
    }
  }
}
