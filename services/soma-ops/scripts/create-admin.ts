import { loadConfig } from '../src/config.js'
import { createPool } from '../src/db/pool.js'
import { readAdminPasswordFile, validateAdminPassword } from '../src/lib/admin-credentials.js'
import { hashPassword } from '../src/lib/hash.js'

async function readPasswordFromTerminal(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stdin.setRawMode) {
    throw new Error(
      'An interactive terminal is required. Provide ADMIN_PASSWORD_FILE or pipe one password line through stdin.'
    )
  }

  process.stdout.write(prompt)
  process.stdin.setRawMode(true)
  process.stdin.resume()
  process.stdin.setEncoding('utf8')

  return new Promise<string>((resolve, reject) => {
    let password = ''
    const cleanup = (): void => {
      process.stdin.off('data', onData)
      process.stdin.setRawMode?.(false)
      process.stdin.pause()
    }
    const onData = (chunk: string): void => {
      for (const character of chunk) {
        if (character === '\u0003') {
          cleanup()
          process.stdout.write('\n')
          reject(new Error('Administrator password entry was cancelled.'))
          return
        }
        if (character === '\r' || character === '\n') {
          cleanup()
          process.stdout.write('\n')
          resolve(validateAdminPassword(password))
          return
        }
        if (character === '\u007f' || character === '\b') {
          const characters = Array.from(password)
          if (characters.length > 0) {
            characters.pop()
            password = characters.join('')
          }
          continue
        }
        if (character >= ' ' && character !== '\u007f') {
          password += character
        }
      }
    }
    process.stdin.on('data', onData)
  })
}

async function readPasswordFromStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk))
  const source = Buffer.concat(chunks).toString('utf8')
  const password = source.endsWith('\r\n')
    ? source.slice(0, -2)
    : source.endsWith('\n')
      ? source.slice(0, -1)
      : source
  if (/[\r\n\0]/u.test(password)) {
    throw new Error('Standard input must contain exactly one administrator password line.')
  }
  return validateAdminPassword(password)
}

async function resolveAdminPassword(): Promise<string> {
  if (process.env.ADMIN_PASSWORD !== undefined) {
    return validateAdminPassword(process.env.ADMIN_PASSWORD)
  }
  if (process.env.ADMIN_PASSWORD_FILE) {
    return readAdminPasswordFile(process.env.ADMIN_PASSWORD_FILE)
  }
  if (process.stdin.isTTY) {
    const password = await readPasswordFromTerminal('Administrator password: ')
    const confirmation = await readPasswordFromTerminal('Confirm administrator password: ')
    if (password !== confirmation) {
      throw new Error('Administrator passwords do not match.')
    }
    return password
  }
  return readPasswordFromStdin()
}

async function main(): Promise<void> {
  const config = loadConfig()
  const email = process.env.ADMIN_EMAIL?.trim()
  const displayName = process.env.ADMIN_DISPLAY_NAME?.trim() || 'Soma Administrator'
  const rotate = process.env.ADMIN_ROTATE_PASSWORD === 'true'

  if (!email) {
    throw new Error('ADMIN_EMAIL is required.')
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('ADMIN_EMAIL must be a valid email address.')
  }

  const password = await resolveAdminPassword()

  const passwordHash = await hashPassword(password)
  const pool = createPool(config)
  try {
    const existing = await pool.query<{ id: string }>(
      'SELECT id FROM admin_users WHERE lower(email) = lower($1)',
      [email]
    )
    if (existing.rows[0] && !rotate) {
      throw new Error(
        'Administrator already exists. Set ADMIN_ROTATE_PASSWORD=true to rotate the password.'
      )
    }
    if (existing.rows[0]) {
      await pool.query(
        `UPDATE admin_users
         SET password_hash = $2, display_name = $3, role = 'super_admin', status = 'active'
         WHERE id = $1`,
        [existing.rows[0].id, passwordHash, displayName]
      )
      process.stdout.write(
        `${JSON.stringify({ event: 'admin_password_rotated', adminId: existing.rows[0].id, email })}\n`
      )
    } else {
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO admin_users (email, display_name, password_hash, role, status)
         VALUES ($1, $2, $3, 'super_admin', 'active') RETURNING id`,
        [email, displayName, passwordHash]
      )
      process.stdout.write(
        `${JSON.stringify({ event: 'admin_created', adminId: inserted.rows[0]?.id, email })}\n`
      )
    }
  } finally {
    await pool.end()
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({ event: 'admin_create_failed', message: error instanceof Error ? error.message : String(error) })}\n`
  )
  process.exitCode = 1
})
