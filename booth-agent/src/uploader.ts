import { createHash } from 'node:crypto'
import { basename, extname } from 'node:path'

export interface BoothApi { baseUrl: string; key: string; fetchImpl?: typeof fetch }

/**
 * Why the PUT of a file to storage failed: sent with the next init so the server log shows it.
 * `variant` is the copy whose PUT failed (the report always rides on the original's init).
 */
export interface TransferFailure { code: string; status: number; ms: number; variant?: 'original' | 'thumbnail' | 'preview' }

export class AgentUploadError extends Error {
  constructor(message: string, readonly status: number, readonly retryable: boolean, readonly failure?: TransferFailure) { super(message) }
}

/** `fetch failed` hides the reason in `cause.code` (ENOTFOUND, ECONNRESET, UND_ERR_CONNECT_TIMEOUT…). */
function networkCode(error: unknown) {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) return 'TIMEOUT'
  const cause = (error as { cause?: { code?: unknown; name?: unknown } } | null)?.cause
  const code = cause?.code ?? cause?.name
  return typeof code === 'string' && /^[A-Za-z0-9_]{2,40}$/.test(code) ? code.toUpperCase() : 'UNKNOWN'
}

/** How long the original's bytes took to reach storage (PUT only, not the API calls). */
export interface TransferTiming { bytes: number; ms: number }

interface InitResult { alreadyUploaded: boolean; objectPath: string; uploadUrl?: string; completionToken: string }

async function call<T>(api: BoothApi, route: string, body: unknown): Promise<T> {
  let response: Response
  try {
    response = await (api.fetchImpl ?? fetch)(`${api.baseUrl.replace(/\/$/, '')}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${api.key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    })
  } catch { throw new AgentUploadError('NETWORK', 0, true) }
  const payload = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) {
    // 404/405 = the address is not a caspace server with the booth API (wrong "Máy chủ",
    // or the site is not updated yet). Retried slowly: fixing the server makes it work.
    if (response.status === 404 || response.status === 405) throw new AgentUploadError(`Sai địa chỉ máy chủ hoặc máy chủ chưa có tính năng gửi ảnh phòng chụp (${api.baseUrl}, HTTP ${response.status})`, response.status, true)
    if (response.status === 401) throw new AgentUploadError(payload.error ?? 'Mã bí mật không đúng', 401, false)
    throw new AgentUploadError(payload.error ?? `HTTP_${response.status}`, response.status, response.status >= 500 || response.status === 408 || response.status === 429)
  }
  return payload
}

async function put(api: BoothApi, uploadUrl: string, bytes: Buffer, filename: string) {
  const startedAt = performance.now()
  const elapsed = () => Math.max(0, Math.round(performance.now() - startedAt))
  const form = new FormData()
  form.append('cacheControl', '3600')
  form.append('', new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }), filename)
  let response: Response
  try {
    response = await (api.fetchImpl ?? fetch)(uploadUrl, { method: 'PUT', headers: { 'x-upsert': 'false' }, body: form, signal: AbortSignal.timeout(120_000) })
  } catch (error) {
    const code = `NETWORK_${networkCode(error)}`
    throw new AgentUploadError(`Không tới được kho ảnh (${code})`, 0, true, { code, status: 0, ms: elapsed() })
  }
  if (response.ok) return
  const text = await response.text().catch(() => '')
  // A previous attempt may already have stored it; /complete verifies the bytes.
  if (response.status === 409 || (response.status === 400 && /duplicate|already exists/i.test(text))) return
  // Supabase answers {"error":"Unauthorized"} etc.: a short word only, never the free-text message.
  let reason = ''
  try { const error = (JSON.parse(text) as { error?: unknown }).error; if (typeof error === 'string' && /^[A-Za-z]{2,40}$/.test(error)) reason = `_${error}` } catch { /* not JSON */ }
  const code = `STORAGE_${response.status}${reason}`
  throw new AgentUploadError(code, response.status, response.status >= 500 || response.status === 408 || response.status === 429, { code, status: response.status, ms: elapsed() })
}

async function send(api: BoothApi, bytes: Buffer, fields: Record<string, unknown>, filename: string, lastFailure?: TransferFailure & { attempt: number }) {
  const metadata = { ...fields, filename, mimeType: 'image/jpeg', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), prefix: bytes.subarray(0, 16).toString('base64') }
  // lastFailure goes to init only (logged there); /complete re-checks metadata and does not need it.
  const init = await call<InitResult>(api, '/api/booth/init', lastFailure ? { ...metadata, lastFailure } : metadata)
  // Already stored: the server compared the original's SHA-256 itself; an existing thumbnail or
  // preview is kept even if a re-made copy differs by a few bytes, so there is nothing to verify.
  if (init.alreadyUploaded) return { ...init, transfer: null }
  if (!init.uploadUrl) throw new AgentUploadError('NO_UPLOAD_URL', 502, true)
  const startedAt = performance.now()
  try { await put(api, init.uploadUrl, bytes, filename) }
  catch (error) {
    if (error instanceof AgentUploadError && error.failure) throw new AgentUploadError(error.message, error.status, error.retryable, { ...error.failure, variant: fields.variant as TransferFailure['variant'] })
    throw error
  }
  const transfer: TransferTiming = { bytes: bytes.length, ms: Math.max(1, Math.round(performance.now() - startedAt)) }
  await call(api, '/api/booth/complete', { ...metadata, objectPath: init.objectPath, completionToken: init.completionToken })
  return { ...init, transfer }
}

/** Original first, then its 400px thumbnail and 1600px preview. Idempotent: re-sending the same file is cheap. */
export async function uploadExport(input: { api: BoothApi; phone: string; filePath: string; bytes: Buffer; makeThumbnail: (bytes: Buffer) => Promise<Buffer>; makePreview?: (bytes: Buffer) => Promise<Buffer>; lastFailure?: TransferFailure & { attempt: number } }) {
  const filename = basename(input.filePath)
  const original = await send(input.api, input.bytes, { phone: input.phone, variant: 'original' }, filename, input.lastFailure)
  const thumbnail = await input.makeThumbnail(input.bytes)
  await send(input.api, thumbnail, { phone: input.phone, variant: 'thumbnail', originalPath: original.objectPath }, `${basename(filename, extname(filename))}-thumb.jpg`)
  if (input.makePreview) {
    const preview = await input.makePreview(input.bytes)
    // Optional extra: a server without preview support (not updated yet) answers 4xx; the photo
    // still counts as sent and the viewer falls back to the original. Network/5xx errors retry.
    try { await send(input.api, preview, { phone: input.phone, variant: 'preview', originalPath: original.objectPath }, `${basename(filename, extname(filename))}-preview.jpg`) }
    catch (error) { if (!(error instanceof AgentUploadError) || error.retryable) throw error }
  }
  return { objectPath: original.objectPath, alreadyUploaded: original.alreadyUploaded, transfer: original.transfer }
}
