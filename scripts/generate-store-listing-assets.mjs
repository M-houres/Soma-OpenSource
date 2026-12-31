import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import sharp from 'sharp'

const root = resolve(import.meta.dirname, '..')
const output = join(root, 'store/submission')
const screenshots = join(output, 'screenshots')
const icon = join(root, 'src/renderer/src/assets/app-icon.png')
const background = { r: 244, g: 247, b: 242, alpha: 1 }

await mkdir(screenshots, { recursive: true })

const screenshotSources = [
  ['01-workspace.png', 'website/assets/screenshots/new-research.png'],
  ['02-research-task.png', 'website/assets/screenshots/skills.png'],
  ['03-execute-tools.png', 'website/assets/screenshots/specialists.png'],
  ['04-provenance.png', 'website/assets/screenshots/databases.png']
]

for (const [name, relativeSource] of screenshotSources) {
  await sharp(join(root, relativeSource))
    .resize(1366, 768, { fit: 'contain', background })
    .flatten({ background })
    .png({ compressionLevel: 9 })
    .toFile(join(screenshots, name))
}

await sharp(icon)
  .resize(300, 300, { fit: 'contain', background })
  .flatten({ background })
  .png({ compressionLevel: 9 })
  .toFile(join(output, 'app-tile-300.png'))

const heroSvg = Buffer.from(`
  <svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#edf5ee"/>
        <stop offset="0.55" stop-color="#dcebe2"/>
        <stop offset="1" stop-color="#c6ddd2"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="46%" r="50%">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/>
        <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1920" height="1080" fill="url(#bg)"/>
    <circle cx="960" cy="500" r="480" fill="url(#glow)"/>
    <g stroke="#7da997" stroke-opacity="0.22" stroke-width="2" fill="none">
      <circle cx="350" cy="290" r="7"/><circle cx="560" cy="190" r="7"/>
      <circle cx="1410" cy="260" r="7"/><circle cx="1600" cy="430" r="7"/>
      <circle cx="345" cy="760" r="7"/><circle cx="1510" cy="800" r="7"/>
      <path d="M350 290 L560 190 L830 310 L960 500 L1170 315 L1410 260 L1600 430"/>
      <path d="M350 290 L480 460 L690 530 L960 500 L1190 620 L1450 570 L1600 430"/>
      <path d="M345 760 L480 640 L690 530 L960 500 L1190 620 L1330 790 L1510 800"/>
    </g>
    <g fill="#8fb8a6" fill-opacity="0.35">
      <circle cx="830" cy="310" r="6"/><circle cx="1170" cy="315" r="6"/>
      <circle cx="480" cy="460" r="6"/><circle cx="690" cy="530" r="6"/>
      <circle cx="1190" cy="620" r="6"/><circle cx="1450" cy="570" r="6"/>
      <circle cx="480" cy="640" r="6"/><circle cx="1330" cy="790" r="6"/>
    </g>
  </svg>
`)

const heroIcon = await sharp(icon)
  .resize(340, 340, { fit: 'contain', background })
  .flatten({ background })
  .png()
  .toBuffer()

await sharp(heroSvg)
  .composite([{ input: heroIcon, left: 790, top: 330 }])
  .png({ compressionLevel: 9 })
  .toFile(join(output, 'hero-1920x1080.png'))

console.log(`Generated Store listing assets in ${output}`)
