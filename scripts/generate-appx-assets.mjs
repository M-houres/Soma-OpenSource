import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import sharp from 'sharp'

const root = resolve(import.meta.dirname, '..')
const source = join(root, 'src/renderer/src/assets/app-icon.png')
const output = join(root, 'build/appx')
const background = { r: 244, g: 247, b: 242, alpha: 1 }

const squareAssets = [
  ['BadgeLogo.png', 24],
  ['Square44x44Logo.png', 44],
  ['SmallTile.png', 71],
  ['Square150x150Logo.png', 150],
  ['LargeTile.png', 310]
]

await mkdir(output, { recursive: true })

for (const [name, size] of squareAssets) {
  await sharp(source)
    .resize(size, size, { fit: 'contain', background })
    .flatten({ background })
    .png({ compressionLevel: 9 })
    .toFile(join(output, name))
}

await sharp(source)
  .resize(50, 50, { fit: 'contain', background })
  .flatten({ background })
  .png({ compressionLevel: 9 })
  .toFile(join(output, 'StoreLogo.png'))

const renderCenteredAsset = async (name, width, height, iconSize) => {
  const icon = await sharp(source)
    .resize(iconSize, iconSize, { fit: 'contain', background })
    .flatten({ background })
    .png()
    .toBuffer()

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background
    }
  })
    .composite([
      {
        input: icon,
        left: Math.floor((width - iconSize) / 2),
        top: Math.floor((height - iconSize) / 2)
      }
    ])
    .png({ compressionLevel: 9 })
    .toFile(join(output, name))
}

await renderCenteredAsset('Wide310x150Logo.png', 310, 150, 120)
await renderCenteredAsset('SplashScreen.png', 620, 300, 220)

console.log(`Generated Microsoft Store image assets in ${output}`)
