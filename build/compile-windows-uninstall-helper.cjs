/* eslint-disable @typescript-eslint/no-require-imports -- electron-builder build helper. */
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const frameworkRoot = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET')
const compiler = [
  path.join(frameworkRoot, 'Framework64/v4.0.30319/csc.exe'),
  path.join(frameworkRoot, 'Framework/v4.0.30319/csc.exe')
].find((candidate) => fs.existsSync(candidate))

module.exports = (destination, defines = []) => {
  if (!compiler) throw new Error('Windows .NET Framework C# compiler is unavailable.')
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.rmSync(destination, { force: true })
  execFileSync(
    compiler,
    [
      '/nologo',
      '/target:exe',
      '/platform:anycpu',
      '/warnaserror',
      '/reference:System.Web.Extensions.dll',
      ...defines.map((define) => `/define:${define}`),
      `/out:${destination}`,
      path.join(__dirname, 'windows-uninstall-helper.cs'),
      path.join(__dirname, 'windows-install-publication.cs'),
      path.join(__dirname, 'windows-install-diagnostics.cs')
    ],
    {
      windowsHide: true,
      stdio: 'pipe',
      timeout: 30_000
    }
  )
  require('./windows-helper-metadata.cjs').stampWindowsHelper(destination, 'Soma uninstall helper')
}
