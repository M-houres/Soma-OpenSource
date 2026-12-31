'use strict'

const fs = require('node:fs')

// Keep the Store package version independent from the desktop feature version. Partner Center and
// Windows package servicing use Identity.Version, while the app inside may still report the current
// Soma product capability version.
module.exports = async function patchAppxManifestVersion(manifestPath) {
  const packageVersion = process.env.SOMA_STORE_PACKAGE_VERSION
  if (!/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){3}$/.test(packageVersion ?? '')) {
    throw new Error(
      'SOMA_STORE_PACKAGE_VERSION must be a four-part Microsoft Store package version'
    )
  }

  const manifest = fs.readFileSync(manifestPath, 'utf8')
  const identity = /<Identity\b[^>]*>/.exec(manifest)?.[0]
  if (!identity) throw new Error('AppxManifest.xml has no Identity element')

  const patchedIdentity = identity.replace(/\bVersion="[^"]*"/, `Version="${packageVersion}"`)
  fs.writeFileSync(manifestPath, manifest.replace(identity, patchedIdentity))
}
