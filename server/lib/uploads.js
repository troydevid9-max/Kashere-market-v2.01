import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Readable } from 'node:stream'
import multer from 'multer'
import { v2 as cloudinary } from 'cloudinary'
import { config } from '../config.js'
import { AppError } from './http.js'

const pub = path.join(config.uploadDir, 'public')
const priv = path.join(config.uploadDir, 'private')

export const FOLDERS = {
  products: 'kashere/products',
  ids: 'kashere/ids',
  receipts: 'kashere/receipts'
}

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }

let configured = false
const hasCloudinaryCreds = () => Boolean(
  config.cloudinaryCloudName &&
  config.cloudinaryApiKey &&
  config.cloudinaryApiSecret
)

/** Local-disk fallback is used ONLY in test mode or when Cloudinary env vars are absent in dev. */
export const isCloudinaryEnabled = () => process.env.NODE_ENV !== 'test' && hasCloudinaryCreds()

function getCloudinary() {
  if (!configured) {
    cloudinary.config({
      cloud_name: config.cloudinaryCloudName,
      api_key: config.cloudinaryApiKey,
      api_secret: config.cloudinaryApiSecret,
      secure: true
    })
    configured = true
  }
  return cloudinary
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_r, f, cb) => (EXT[f.mimetype] ? cb(null, true) : cb(new AppError(400, 'Only JPG, PNG or WebP images are allowed.', 'BAD_FILE')))
})

export const uploadPublic = upload
export const uploadPrivate = upload

/** Checks the real file signature from the in-memory buffer, not just the claimed mime type. Returns 'jpg' | 'png' | 'webp'. */
export function sniffImage(file) {
  const b = file?.buffer
  if (!b || b.length < 12) throw new AppError(400, 'That file is not a valid image.', 'BAD_FILE')
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (b.toString('ascii', 1, 4) === 'PNG') return 'png'
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  throw new AppError(400, 'That file is not a valid image.', 'BAD_FILE')
}

export const checkImages = (files = []) => files.map(sniffImage)

function uploadBufferToCloudinary(buffer, options) {
  const cld = getCloudinary()
  return new Promise((resolve, reject) => {
    const stream = cld.uploader.upload_stream(options, (err, result) => {
      if (err || !result) return reject(err || new Error('Cloudinary upload returned no result'))
      resolve(result)
    })
    stream.end(buffer)
  })
}

function optimizeProductUrl(secureUrl) {
  if (!secureUrl || !secureUrl.includes('/upload/')) return secureUrl
  if (secureUrl.includes('/upload/f_auto,q_auto/')) return secureUrl
  return secureUrl.replace('/upload/', '/upload/f_auto,q_auto/')
}

function ensureLocalDirs() {
  fs.mkdirSync(pub, { recursive: true })
  fs.mkdirSync(priv, { recursive: true })
}

/** Saves validated product photos. Returns stored public URLs (Cloudinary secure_url or local /uploads/...). */
export async function savePublicImages(files = []) {
  const formats = checkImages(files)
  if (isCloudinaryEnabled()) {
    const uploaded = []
    try {
      for (let i = 0; i < files.length; i++) {
        const res = await uploadBufferToCloudinary(files[i].buffer, {
          folder: FOLDERS.products,
          public_id: crypto.randomUUID(),
          resource_type: 'image',
          type: 'upload',
          format: formats[i]
        })
        uploaded.push({ url: optimizeProductUrl(res.secure_url), publicId: res.public_id })
      }
      return uploaded.map((u) => u.url)
    } catch (e) {
      await Promise.allSettled(uploaded.map((u) => getCloudinary().uploader.destroy(u.publicId, { resource_type: 'image', type: 'upload' })))
      throw e
    }
  }
  ensureLocalDirs()
  const urls = []
  for (let i = 0; i < files.length; i++) {
    const ext = `.${formats[i]}`
    const name = crypto.randomUUID() + ext
    fs.writeFileSync(path.join(pub, name), files[i].buffer)
    urls.push(`/uploads/${name}`)
  }
  return urls
}

/** Saves a single validated private photo (student ID or order receipt). Returns stored reference (Cloudinary public_id.fmt or local filename). */
export async function savePrivateImage(file, folder) {
  const format = sniffImage(file)
  if (isCloudinaryEnabled()) {
    const res = await uploadBufferToCloudinary(file.buffer, {
      folder,
      public_id: crypto.randomUUID(),
      resource_type: 'image',
      type: 'authenticated',
      format
    })
    const fmt = res.format || format
    return `${res.public_id}.${fmt}`
  }
  ensureLocalDirs()
  const name = `${crypto.randomUUID()}.${format}`
  fs.writeFileSync(path.join(priv, name), file.buffer)
  return name
}

function parseCloudinaryPrivateRef(ref) {
  const m = String(ref || '').match(/^(kashere\/(?:ids|receipts)\/.+)\.(jpg|jpeg|png|webp)$/i)
  if (m) return { publicId: m[1], format: m[2].toLowerCase() }
  if (String(ref || '').startsWith('kashere/')) return { publicId: String(ref), format: null }
  return null
}

/** Generates a short-lived signed Cloudinary URL for a stored private image ref. */
export function signedPrivateUrl(storedRef, ttlSeconds = 120) {
  const parsed = parseCloudinaryPrivateRef(storedRef)
  if (!parsed) throw new AppError(400, 'Invalid private asset reference.', 'BAD_FILE')
  const cld = getCloudinary()
  if (parsed.format) {
    return cld.utils.private_download_url(parsed.publicId, parsed.format, {
      resource_type: 'image',
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
      attachment: false
    })
  }
  return cld.url(parsed.publicId, {
    resource_type: 'image',
    type: 'authenticated',
    sign_url: true,
    secure: true
  })
}

/** Streams a private image (from a short-lived signed Cloudinary URL or local fallback disk) to an authorized response. */
export async function sendPrivateImage(res, storedRef, { cacheControl = 'private, no-store' } = {}) {
  if (!storedRef) throw new AppError(404, 'Photo missing.', 'NOT_FOUND')
  if (String(storedRef).startsWith('kashere/')) {
    if (!hasCloudinaryCreds()) throw new AppError(503, 'Image storage is not configured.', 'SERVER')
    const url = signedPrivateUrl(storedRef, 120)
    const upstream = await fetch(url)
    if (!upstream.ok || !upstream.body) {
      throw new AppError(upstream.status === 404 ? 404 : 502, upstream.status === 404 ? 'Photo missing.' : 'Could not load photo.', upstream.status === 404 ? 'NOT_FOUND' : 'UPLOAD')
    }
    const parsed = parseCloudinaryPrivateRef(storedRef)
    const fallbackType = parsed?.format ? `image/${parsed.format === 'jpg' ? 'jpeg' : parsed.format}` : 'application/octet-stream'
    res.set('Content-Type', upstream.headers.get('content-type') || fallbackType)
    res.set('Cache-Control', cacheControl)
    res.set('X-Content-Type-Options', 'nosniff')
    Readable.fromWeb(upstream.body).pipe(res)
    return
  }
  const p = privatePath(storedRef)
  if (!fs.existsSync(p)) throw new AppError(404, 'Photo missing.', 'NOT_FOUND')
  res.set('Cache-Control', cacheControl).sendFile(p)
}

function publicIdFromProductUrl(url) {
  const m = String(url || '').match(/\/upload\/(?:[^/]+\/)*?(kashere\/products\/[^.]+)(?:\.[a-z0-9]+)?$/i)
  return m ? m[1] : null
}

/** Best-effort cleanup of already-stored public product URLs when a DB write fails. */
export async function removeStoredPublic(urls = []) {
  await Promise.allSettled(urls.map(async (u) => {
    if (String(u).startsWith('/uploads/')) {
      fs.rmSync(path.join(pub, path.basename(u)), { force: true })
    } else if (isCloudinaryEnabled()) {
      const id = publicIdFromProductUrl(u)
      if (id) await getCloudinary().uploader.destroy(id, { resource_type: 'image', type: 'upload' })
    }
  }))
}

/** Best-effort cleanup of an already-stored private ref when a DB write fails. */
export async function removeStoredPrivate(refs = []) {
  await Promise.allSettled(refs.map(async (ref) => {
    if (!ref) return
    const parsed = parseCloudinaryPrivateRef(ref)
    if (parsed && isCloudinaryEnabled()) {
      await getCloudinary().uploader.destroy(parsed.publicId, { resource_type: 'image', type: 'authenticated' })
    } else if (!parsed) {
      fs.rmSync(privatePath(ref), { force: true })
    }
  }))
}

export const privatePath = (name) => path.join(priv, path.basename(name))
export const publicDir = pub
