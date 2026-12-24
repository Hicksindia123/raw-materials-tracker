import { config } from '../config'

/** An error from the backend ({ok:false, error:{code, message}}) or from the network (code NETWORK). */
export class ApiError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

const DEFAULT_TIMEOUT_MS = 30_000

/**
 * Calls one backend action. The body is JSON sent as text/plain: that keeps it a "simple"
 * request, so the browser skips the CORS preflight that Apps Script cannot answer.
 * Do not add custom headers here, as they would bring the preflight back.
 *
 * Resolves with `data`; rejects with ApiError.
 */
export async function api(action, payload = {}, token, options = {}) {
  const { url = config.apiUrl, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch } = options
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let res
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token, payload }),
      redirect: 'follow',
      signal: controller.signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError('NETWORK', 'The server took too long to answer. Check your connection and try again.')
    }
    throw new ApiError('NETWORK', 'Could not reach the server. Check your connection and try again.')
  } finally {
    clearTimeout(timer)
  }

  let body
  try {
    body = await res.json()
  } catch {
    // Usually a Google login/HTML page: the Web App's access is not set to "Anyone".
    throw new ApiError('NETWORK', `Unexpected response from the server (HTTP ${res.status}). Check the Web App deployment.`)
  }

  if (!body || body.ok !== true) {
    const e = (body && body.error) || {}
    throw new ApiError(e.code || 'INTERNAL', e.message || 'Unknown server error.')
  }
  return body.data
}
