import { API_CONFIG } from './config'

export type ImageValidationError = 'unsupported_type' | 'too_large'

export interface PreparedImage {
  file: File
  originalBytes: number
  finalBytes: number
  width: number
  height: number
  wasCompressed: boolean
}

export function validateImageFile(file: File): ImageValidationError | null {
  const mime = file.type.toLowerCase()
  const accepted = API_CONFIG.acceptedMimeTypes as readonly string[]
  const extMatch = /\.(jpe?g|png|webp)$/i.test(file.name)

  if (!accepted.includes(mime) && !(mime === '' && extMatch)) {
    return 'unsupported_type'
  }
  if (file.size > API_CONFIG.maxUploadBytes) {
    return 'too_large'
  }
  return null
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('Failed to decode image'))
    }
    img.src = objectUrl
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality)
  })
}

/**
 * Resizes/compresses large smartphone photos only when needed while keeping
 * up to 2048px on the longest edge and high JPEG quality (0.93) so small pests
 * and early leaf lesions remain crisp.
 */
export async function prepareCropImage(file: File): Promise<PreparedImage> {
  const maxDim = API_CONFIG.maxImageDimension
  const img = await loadImageElement(file)
  const origW = img.naturalWidth
  const origH = img.naturalHeight
  const longest = Math.max(origW, origH)
  const needsResize = longest > maxDim
  const needsCompress = file.size > 1.8 * 1024 * 1024

  if (!needsResize && !needsCompress) {
    return {
      file,
      originalBytes: file.size,
      finalBytes: file.size,
      width: origW,
      height: origH,
      wasCompressed: false,
    }
  }

  const scale = needsResize ? maxDim / longest : 1
  const targetW = Math.max(1, Math.round(origW * scale))
  const targetH = Math.max(1, Math.round(origH * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return {
      file,
      originalBytes: file.size,
      finalBytes: file.size,
      width: origW,
      height: origH,
      wasCompressed: false,
    }
  }

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, targetW, targetH)

  const outputMime = file.type === 'image/png' && file.size < 2.5 * 1024 * 1024 ? 'image/png' : 'image/jpeg'
  const blob = await canvasToBlob(canvas, outputMime, 0.93)

  if (!blob || blob.size >= file.size) {
    return {
      file,
      originalBytes: file.size,
      finalBytes: file.size,
      width: origW,
      height: origH,
      wasCompressed: false,
    }
  }

  const ext = outputMime === 'image/png' ? 'png' : 'jpg'
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'crop-photo'
  const preparedFile = new File([blob], `${baseName}.${ext}`, {
    type: outputMime,
    lastModified: Date.now(),
  })

  return {
    file: preparedFile,
    originalBytes: file.size,
    finalBytes: preparedFile.size,
    width: targetW,
    height: targetH,
    wasCompressed: true,
  }
}
