const fs = require('node:fs')
const path = require('node:path')
const { NtExecutable, NtExecutableResource, Resource } = require('resedit')

function numericVersion(version) {
  const parts = String(version)
    .split('-')[0]
    .split('.')
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part))
  while (parts.length < 4) parts.push(0)
  return parts.slice(0, 4).join('.')
}

// Stamp the custom, locally built Windows helpers before they are signed. Missing company and
// description metadata makes an unsigned helper look like an anonymous dropped binary to
// reputation and heuristic scanners; it does not replace Authenticode signing.
function stampWindowsHelper(file, description, version) {
  if (process.platform !== 'win32') return
  const packageVersion =
    version ??
    JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version
  const executable = NtExecutable.from(fs.readFileSync(file))
  const resources = NtExecutableResource.from(executable)
  const versionInfos = Resource.VersionInfo.fromEntries(resources.entries)
  const info = versionInfos.length > 0 ? versionInfos[0] : Resource.VersionInfo.createEmpty()
  const languages = info.getAllLanguagesForStringValues()
  const language = languages.length > 0 ? languages[0] : { lang: 0x0409, codepage: 1200 }
  const originalFilename = path.basename(file)
  const fixedVersion = numericVersion(packageVersion)
  info.setStringValues(language, {
    CompanyName: 'Soma',
    ProductName: 'Soma',
    FileDescription: description,
    InternalName: path.basename(file, path.extname(file)),
    OriginalFilename: originalFilename,
    LegalCopyright: 'Copyright © 2026 Soma',
    FileVersion: packageVersion,
    ProductVersion: packageVersion
  })
  info.setFileVersion(fixedVersion)
  info.setProductVersion(fixedVersion)
  // resedit normalizes these strings to four numeric parts; keep the user-facing app version.
  info.setStringValues(language, {
    FileVersion: packageVersion,
    ProductVersion: packageVersion
  })
  info.outputToResourceEntries(resources.entries)
  resources.outputResource(executable)
  fs.writeFileSync(file, Buffer.from(executable.generate()))
}

module.exports = { stampWindowsHelper }
