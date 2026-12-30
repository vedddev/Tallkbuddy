const SIZE = 256

/**
 * Crops a photo to a centred square and shrinks it before upload.
 * Redrawing it also drops hidden details such as where the photo was taken.
 */
export async function squareJpeg(file: File): Promise<string> {
  if (file.size > 15 * 1024 * 1024) throw new Error('This picture is too large. Choose one under 15 MB.')
  let photo: ImageBitmap
  try { photo = await createImageBitmap(file) }
  catch { throw new Error('This picture could not be opened. Choose a JPG, PNG or WebP file.') }
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const pen = canvas.getContext('2d')
    if (!pen) throw new Error('Your browser could not prepare this picture.')
    const side = Math.min(photo.width, photo.height)
    pen.fillStyle = '#fff'
    pen.fillRect(0, 0, SIZE, SIZE)
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally { photo.close() }
}
