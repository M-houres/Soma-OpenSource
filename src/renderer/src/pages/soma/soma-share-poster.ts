export const drawWrappedText = (
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number => {
  let line = ''
  let cursorY = y
  for (const character of text) {
    const candidate = `${line}${character}`
    if (context.measureText(candidate).width > maxWidth && line) {
      context.fillText(line, x, cursorY)
      line = character
      cursorY += lineHeight
    } else {
      line = candidate
    }
  }
  if (line) context.fillText(line, x, cursorY)
  return cursorY
}

export const canvasToPngBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) resolve(value)
      else reject(new Error('Could not render poster'))
    }, 'image/png')
  })
