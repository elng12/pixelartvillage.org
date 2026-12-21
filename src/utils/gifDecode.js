// Pure browser animated GIF frame decoder:
// 1. Uses native WebCodecs ImageDecoder when available (Chrome, Edge, Safari 17.4+)
// 2. Falls back to a self-contained GIF89a LZW + disposal decoder for Firefox / older browsers

export const MAX_GIF_FRAMES = 240
export const MAX_GIF_DIM = 4096
export const MAX_TOTAL_DECODED_PIXELS = 64_000_000

function assertGifBudget(width, height, frameCount) {
  if (!width || !height) {
    throw new Error('Invalid GIF dimensions')
  }
  if (width > MAX_GIF_DIM || height > MAX_GIF_DIM) {
    throw new Error(
      `GIF dimensions (${width}x${height} px) exceed the ${MAX_GIF_DIM} px per-side browser limit. Please resize it first.`
    )
  }
  if (frameCount > MAX_GIF_FRAMES) {
    throw new Error(
      `This GIF has ${frameCount} frames (maximum ${MAX_GIF_FRAMES}). Please trim it to ${MAX_GIF_FRAMES} frames or fewer before converting.`
    )
  }
  if (width * height * frameCount > MAX_TOTAL_DECODED_PIXELS) {
    throw new Error(
      `This GIF (${width}x${height} px, ${frameCount} frames) exceeds the browser memory budget. Please resize it or use fewer frames.`
    )
  }
}

function createCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function decodeWithImageDecoder(buffer) {
  const decoder = new window.ImageDecoder({ data: buffer, type: 'image/gif' })
  try {
    await decoder.tracks.ready
    const track = decoder.tracks.selectedTrack
    const count = Math.max(track?.frameCount || 1, 1)
    if (count > MAX_GIF_FRAMES) {
      throw new Error(
        `This GIF has ${count} frames (maximum ${MAX_GIF_FRAMES}). Please trim it to ${MAX_GIF_FRAMES} frames or fewer before converting.`
      )
    }
    const frames = []
    let width = 0
    let height = 0

    for (let i = 0; i < count; i += 1) {
      const { image } = await decoder.decode({ frameIndex: i })
      try {
        if (!width || !height) {
          width = image.displayWidth || image.codedWidth
          height = image.displayHeight || image.codedHeight
          assertGifBudget(width, height, count)
        }
        const canvas = createCanvas(width, height)
        const ctx = canvas.getContext('2d')
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(image, 0, 0, width, height)
        const delayMs = image.duration ? Math.max(20, Math.round(image.duration / 1000)) : 100
        frames.push({ canvas, delayMs })
      } finally {
        image.close()
      }
    }
    return { width, height, frames }
  } finally {
    decoder.close()
  }
}

function lzwDecode(minCodeSize, data, pixelCount) {
  const clearCode = 1 << minCodeSize
  const eoiCode = clearCode + 1
  let codeSize = minCodeSize + 1
  let nextCode = eoiCode + 1
  let bitPos = 0

  const prefix = new Int32Array(4096)
  const suffix = new Uint8Array(4096)
  const stack = new Uint8Array(4096)
  const out = new Uint8Array(pixelCount)
  let outPos = 0

  function resetDict() {
    codeSize = minCodeSize + 1
    nextCode = eoiCode + 1
    for (let i = 0; i < clearCode; i += 1) {
      prefix[i] = -1
      suffix[i] = i
    }
  }

  function readCode() {
    let code = 0
    for (let i = 0; i < codeSize; i += 1) {
      const byteIdx = bitPos >> 3
      if (byteIdx >= data.length) return eoiCode
      const bit = (data[byteIdx] >> (bitPos & 7)) & 1
      code |= bit << i
      bitPos += 1
    }
    return code
  }

  resetDict()
  let prevCode = -1
  let firstChar = 0

  while (outPos < pixelCount) {
    const code = readCode()
    if (code === eoiCode) break
    if (code === clearCode) {
      resetDict()
      prevCode = -1
      continue
    }

    let cur = code
    let stackLen = 0
    if (cur >= nextCode) {
      if (prevCode === -1) break
      stack[stackLen++] = firstChar
      cur = prevCode
    }
    while (cur >= clearCode && stackLen < 4096) {
      stack[stackLen++] = suffix[cur]
      cur = prefix[cur]
    }
    firstChar = suffix[cur]
    stack[stackLen++] = firstChar

    while (stackLen > 0 && outPos < pixelCount) {
      out[outPos++] = stack[--stackLen]
    }

    if (prevCode !== -1 && nextCode < 4096) {
      prefix[nextCode] = prevCode
      suffix[nextCode] = firstChar
      nextCode += 1
      if (nextCode === (1 << codeSize) && codeSize < 12) {
        codeSize += 1
      }
    }
    prevCode = code
  }
  return out
}

function decodeGif89aFallback(buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes.length < 14) throw new Error('Invalid GIF file')
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2])
  if (header !== 'GIF') throw new Error('File is not a valid GIF')

  let pos = 6
  const width = bytes[pos] | (bytes[pos + 1] << 8)
  const height = bytes[pos + 2] | (bytes[pos + 3] << 8)
  const packed = bytes[pos + 4]
  pos += 7

  let globalColorTable = null
  if (packed & 0x80) {
    const tableLen = 3 * (1 << ((packed & 0x07) + 1))
    globalColorTable = bytes.subarray(pos, pos + tableLen)
    pos += tableLen
  }

  function readSubBlocks() {
    const chunks = []
    let total = 0
    while (pos < bytes.length) {
      const size = bytes[pos++]
      if (size === 0) break
      const slice = bytes.subarray(pos, Math.min(pos + size, bytes.length))
      chunks.push(slice)
      total += slice.length
      pos += size
    }
    const merged = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.length
    }
    return merged
  }

  assertGifBudget(width, height, 1)

  const stage = createCanvas(width, height)
  const stageCtx = stage.getContext('2d')
  const frames = []
  let gce = { disposal: 0, delayMs: 100, transparentIndex: -1 }

  while (pos < bytes.length) {
    const introducer = bytes[pos++]
    if (introducer === 0x3b) break // Trailer

    if (introducer === 0x21) {
      const label = bytes[pos++]
      if (label === 0xf9) {
        const blockSize = bytes[pos++]
        const gPacked = bytes[pos]
        const delayCs = bytes[pos + 1] | (bytes[pos + 2] << 8)
        const transIdx = bytes[pos + 3]
        pos += blockSize
        if (bytes[pos] === 0) pos += 1
        gce = {
          disposal: (gPacked >> 2) & 0x07,
          delayMs: delayCs > 0 ? delayCs * 10 : 100,
          transparentIndex: gPacked & 0x01 ? transIdx : -1,
        }
      } else {
        readSubBlocks()
      }
      continue
    }

    if (introducer === 0x2c) {
      assertGifBudget(width, height, frames.length + 1)
      const left = bytes[pos] | (bytes[pos + 1] << 8)
      const top = bytes[pos + 2] | (bytes[pos + 3] << 8)
      const fw = bytes[pos + 4] | (bytes[pos + 5] << 8)
      const fh = bytes[pos + 6] | (bytes[pos + 7] << 8)
      const lPacked = bytes[pos + 8]
      pos += 9

      let colorTable = globalColorTable
      if (lPacked & 0x80) {
        const lSize = 3 * (1 << ((lPacked & 0x07) + 1))
        colorTable = bytes.subarray(pos, pos + lSize)
        pos += lSize
      }
      const interlaced = Boolean(lPacked & 0x40)
      const minCodeSize = bytes[pos++]
      const compressed = readSubBlocks()
      const indices = lzwDecode(minCodeSize, compressed, fw * fh)

      let savedPrev = null
      if (gce.disposal === 3) {
        savedPrev = stageCtx.getImageData(0, 0, width, height)
      }

      const patch = createCanvas(fw, fh)
      const patchCtx = patch.getContext('2d')
      const patchImg = patchCtx.createImageData(fw, fh)
      const outData = patchImg.data

      const passStarts = [0, 4, 2, 1]
      const passSteps = [8, 8, 4, 2]
      let srcRow = 0

      function writeRow(dstY, srcY) {
        for (let x = 0; x < fw; x += 1) {
          const ci = indices[srcY * fw + x]
          if (ci === gce.transparentIndex) continue
          const o = (dstY * fw + x) * 4
          const co = ci * 3
          if (colorTable && co + 2 < colorTable.length) {
            outData[o] = colorTable[co]
            outData[o + 1] = colorTable[co + 1]
            outData[o + 2] = colorTable[co + 2]
            outData[o + 3] = 255
          }
        }
      }

      if (interlaced) {
        for (let pass = 0; pass < 4; pass += 1) {
          for (let y = passStarts[pass]; y < fh; y += passSteps[pass]) {
            writeRow(y, srcRow++)
          }
        }
      } else {
        for (let y = 0; y < fh; y += 1) {
          writeRow(y, y)
        }
      }

      patchCtx.putImageData(patchImg, 0, 0)
      stageCtx.drawImage(patch, left, top)

      const frameCanvas = createCanvas(width, height)
      frameCanvas.getContext('2d').drawImage(stage, 0, 0)
      frames.push({ canvas: frameCanvas, delayMs: Math.max(20, gce.delayMs) })

      if (gce.disposal === 2) {
        stageCtx.clearRect(left, top, fw, fh)
      } else if (gce.disposal === 3 && savedPrev) {
        stageCtx.putImageData(savedPrev, 0, 0)
      }
      gce = { disposal: 0, delayMs: 100, transparentIndex: -1 }
    }
  }

  if (!frames.length) throw new Error('No frames could be decoded from this GIF')
  return { width, height, frames }
}

export async function decodeAnimatedGif(buffer) {
  if (typeof window !== 'undefined' && typeof window.ImageDecoder === 'function') {
    try {
      const supported = await window.ImageDecoder.isTypeSupported('image/gif')
      if (supported) {
        return await decodeWithImageDecoder(buffer)
      }
    } catch (err) {
      if (err && /maximum \d+|memory budget|per-side browser limit/i.test(err.message || '')) {
        throw err
      }
      // Fall back to pure JS decoder cleanly
    }
  }
  return decodeGif89aFallback(buffer)
}
