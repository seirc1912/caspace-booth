import { createHmac, timingSafeEqual } from 'node:crypto'
import { UploadApiError } from './http.js'
import type { SupabasePhotoUploadService } from './supabaseStorage.js'
import { hasValidImageSignature, MAX_PREVIEW_BYTES, MAX_THUMBNAIL_BYTES, MAX_UPLOAD_FILE_BYTES, normalizeVietnamesePhone, sanitizeFilename, type UploadMetadata } from './uploadValidation.js'

export const BOOTH_FOLDER = '_booth'
export const BOOTH_THUMBS = '_thumbs'
export const BOOTH_PREVIEWS = '_previews'
export const BOOTH_ACCESS_FILE = '_access.json'
const phonePattern = /^0(?:3|5|7|8|9)\d{8}$/
const sha256Pattern = /^[a-f0-9]{64}$/
// Characters Supabase object keys accept (its key check rejects `~`, `#`, `%`…);
// Capture One names are `0947860616-103333.jpg`.
const nameCharacters = /[^\p{L}\p{N} _.,()-]/gu

export interface BoothUploadMetadata extends UploadMetadata {
  originalPath: string | null
}

export function boothOriginalPath(phone: string, filename: string) {
  return `${phone}/${BOOTH_FOLDER}/${filename}`
}

/** `p/_booth/a.jpg` → `p/_booth/_thumbs/a-thumb.jpg` */
export function boothThumbnailPath(originalPath: string) {
  const slash = originalPath.lastIndexOf('/')
  const name = originalPath.slice(slash + 1)
  const dot = name.lastIndexOf('.')
  return `${originalPath.slice(0, slash)}/${BOOTH_THUMBS}/${dot > 0 ? name.slice(0, dot) : name}-thumb.jpg`
}

/** `p/_booth/a.jpg` → `p/_booth/_previews/a-preview.jpg` (1600px copy for the large viewer). */
export function boothPreviewPath(originalPath: string) {
  const slash = originalPath.lastIndexOf('/')
  const name = originalPath.slice(slash + 1)
  const dot = name.lastIndexOf('.')
  return `${originalPath.slice(0, slash)}/${BOOTH_PREVIEWS}/${dot > 0 ? name.slice(0, dot) : name}-preview.jpg`
}

/** Thumbnail or preview path for a derived variant of a booth original. */
function derivedPath(variant: 'thumbnail' | 'preview', originalPath: string) {
  return variant === 'thumbnail' ? boothThumbnailPath(originalPath) : boothPreviewPath(originalPath)
}

/** Same name, different content (two sessions, or a re-export) → keep both: `a.jpg` → `a__1a2b3c4d.jpg`. */
export function withContentSuffix(path: string, sha256: string) {
  const dot = path.lastIndexOf('.')
  return `${path.slice(0, dot)}__${sha256.slice(0, 8)}${path.slice(dot)}`
}

function isBoothOriginalPath(phone: string, path: string) {
  const prefix = `${phone}/${BOOTH_FOLDER}/`
  if (!path.startsWith(prefix) || path.length > 260) return false
  const name = path.slice(prefix.length)
  return !name.includes('/') && /\.jpe?g$/i.test(name) && name.replace(nameCharacters, '') === name && !name.startsWith('.')
}

export function parseBoothUploadMetadata(value: unknown): BoothUploadMetadata {
  if (!value || typeof value !== 'object') throw new UploadApiError(400, 'Thông tin ảnh phòng chụp không hợp lệ.')
  const record = value as Record<string, unknown>
  const phone = normalizeVietnamesePhone(String(record.phone ?? ''))
  if (!phonePattern.test(phone)) throw new UploadApiError(400, 'Số điện thoại của thư mục không hợp lệ.')
  const filename = sanitizeFilename(String(record.filename ?? '')).replace(nameCharacters, '').replace(/^\.+/, '')
  if (!filename || !/\.jpe?g$/i.test(filename) || String(record.mimeType) !== 'image/jpeg') throw new UploadApiError(415, 'Máy phòng chụp chỉ gửi ảnh JPEG.')
  const size = Number(record.size)
  const sha256 = String(record.sha256 ?? '').toLowerCase()
  const prefix = String(record.prefix ?? '')
  const variant = record.variant === 'thumbnail' || record.variant === 'preview' || record.variant === 'original' ? record.variant : null
  if (!variant) throw new UploadApiError(400, 'Thông tin ảnh phòng chụp không hợp lệ.')
  const limit = variant === 'thumbnail' ? MAX_THUMBNAIL_BYTES : variant === 'preview' ? MAX_PREVIEW_BYTES : MAX_UPLOAD_FILE_BYTES
  if (!Number.isSafeInteger(size) || size <= 0 || size > limit) throw new UploadApiError(413, 'Dung lượng ảnh phòng chụp không hợp lệ.')
  if (!sha256Pattern.test(sha256)) throw new UploadApiError(400, 'Thông tin xác minh ảnh không hợp lệ.')
  if (!hasValidImageSignature(prefix, 'image/jpeg')) throw new UploadApiError(415, 'Nội dung tệp không đúng định dạng JPEG.')
  let originalPath: string | null = null
  if (variant !== 'original') {
    originalPath = String(record.originalPath ?? '')
    if (!isBoothOriginalPath(phone, originalPath)) throw new UploadApiError(400, 'Ảnh nhỏ không khớp ảnh gốc.')
  }
  return { filename, mimeType: 'image/jpeg', phone, prefix, requestId: `booth-${sha256.slice(0, 16)}`, sha256, size, variant, originalPath }
}

/**
 * The booth PC's report of why its previous storage PUT of this file failed (sent with the next
 * init). Allow-listed: a short code such as NETWORK_ENOTFOUND or STORAGE_403_Unauthorized, the
 * HTTP status, how long the PUT ran, which attempt it was and which copy (original / thumbnail /
 * preview) failed. Anything else → null (not logged).
 */
export function parseBoothFailureReport(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  // No run of 9+ digits: a phone number must never reach the log, even from a misbehaving PC.
  const code = typeof record.code === 'string' && /^(NETWORK|STORAGE)_[A-Za-z0-9_]{1,70}$/.test(record.code) && !/\d{9,}/.test(record.code) ? record.code : null
  const status = Number.isInteger(record.status) && Number(record.status) >= 0 && Number(record.status) <= 599 ? Number(record.status) : null
  const ms = Number(record.ms)
  const durationMs = Number.isFinite(ms) && ms >= 0 && ms <= 30 * 60_000 ? Math.round(ms) : null
  const attempt = Number.isInteger(record.attempt) && Number(record.attempt) >= 1 && Number(record.attempt) <= 100_000 ? Number(record.attempt) : null
  if (!code || status === null || durationMs === null || attempt === null) return null
  const variant = record.variant === 'original' || record.variant === 'thumbnail' || record.variant === 'preview' ? record.variant : undefined
  return variant ? { code, status, durationMs, attempt, variant } : { code, status, durationMs, attempt }
}

export interface BoothCompletion extends BoothUploadMetadata { objectPath: string; completionToken: string }

export function parseBoothCompletion(value: unknown): BoothCompletion {
  const metadata = parseBoothUploadMetadata(value)
  const record = value as Record<string, unknown>
  const objectPath = String(record.objectPath ?? '')
  const valid = metadata.variant !== 'original'
    ? objectPath === derivedPath(metadata.variant, metadata.originalPath!)
    : isBoothOriginalPath(metadata.phone, objectPath)
  if (!valid) throw new UploadApiError(400, 'Thông tin xác nhận không hợp lệ.')
  return { ...metadata, objectPath, completionToken: String(record.completionToken ?? '') }
}

function completionSignature(secret: string, boothId: string, objectPath: string, sha256: string, size: number) {
  return createHmac('sha256', secret).update(`caspace-booth-completion:v1:${boothId}:${objectPath}:${sha256}:${size}`).digest('base64url')
}

export function createBoothCompletionToken(secret: string, boothId: string, objectPath: string, sha256: string, size: number) {
  return completionSignature(secret, boothId, objectPath, sha256, size)
}

export function verifyBoothCompletionToken(secret: string, boothId: string, completion: BoothCompletion) {
  const expected = Buffer.from(completionSignature(secret, boothId, completion.objectPath, completion.sha256, completion.size))
  const supplied = Buffer.from(completion.completionToken)
  return expected.length === supplied.length && timingSafeEqual(expected, supplied)
}

type BoothStorage = Pick<SupabasePhotoUploadService, 'createSignedUploadAt' | 'objectExists' | 'objectHead'>

/**
 * Chooses where a booth file goes. Originals: same name and same size at the plain path →
 * already uploaded; a different size → `__sha8` sibling (never overwrite, never lose a photo).
 * Compared by size (HEAD) rather than by downloading the file, to keep Supabase Egress low.
 * Thumbnails/previews: any existing copy is good enough.
 */
export async function prepareBoothUpload(storage: BoothStorage, metadata: BoothUploadMetadata) {
  if (metadata.variant !== 'original') {
    const objectPath = derivedPath(metadata.variant, metadata.originalPath!)
    if (await storage.objectExists(objectPath)) return { alreadyUploaded: true as const, objectPath }
    return storage.createSignedUploadAt(objectPath, metadata)
  }
  const plain = boothOriginalPath(metadata.phone, metadata.filename)
  for (const objectPath of [plain, withContentSuffix(plain, metadata.sha256)]) {
    const existing = await storage.objectHead(objectPath)
    if (existing === null) return storage.createSignedUploadAt(objectPath, metadata)
    if (existing.size === metadata.size) return { alreadyUploaded: true as const, objectPath }
  }
  throw new UploadApiError(409, 'Ảnh trùng tên đã tồn tại với nội dung khác.')
}
