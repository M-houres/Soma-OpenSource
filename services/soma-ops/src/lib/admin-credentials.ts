import { readFileSync } from 'node:fs'

export const ADMIN_PASSWORD_MIN_LENGTH = 12
export const ADMIN_PASSWORD_MAX_BYTES = 1024

export function validateAdminPassword(password: string): string {
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    throw new Error(`ADMIN_PASSWORD must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`)
  }
  if (Buffer.byteLength(password, 'utf8') > ADMIN_PASSWORD_MAX_BYTES) {
    throw new Error(`ADMIN_PASSWORD must be at most ${ADMIN_PASSWORD_MAX_BYTES} bytes.`)
  }
  return password
}

export function readAdminPasswordFile(path: string): string {
  const source = readFileSync(path, 'utf8')
  const password = source.endsWith('\r\n')
    ? source.slice(0, -2)
    : source.endsWith('\n')
      ? source.slice(0, -1)
      : source

  if (/[\r\n\0]/u.test(password)) {
    throw new Error('ADMIN_PASSWORD_FILE must contain exactly one password line.')
  }
  if (password.length === 0) {
    throw new Error('ADMIN_PASSWORD_FILE is empty.')
  }
  return validateAdminPassword(password)
}
