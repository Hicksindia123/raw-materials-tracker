import { describe, expect, it, vi } from 'vitest'
import { api, ApiError } from './api'

const URL = 'https://script.google.com/macros/s/abc/exec'
const jsonResponse = (body, status = 200) => ({ status, json: async () => body })

describe('api()', () => {
  it('POSTs {action, token, payload} as text/plain with no custom headers', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true, data: { role: 'Admin' } }))
    const data = await api('whoami', { a: 1 }, 'tok', { url: URL, fetchImpl })

    expect(data).toEqual({ role: 'Admin' })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(URL)
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'text/plain;charset=utf-8' })
    expect(JSON.parse(init.body)).toEqual({ action: 'whoami', token: 'tok', payload: { a: 1 } })
  })

  it('turns {ok:false} into an ApiError carrying the backend code', async () => {
    const fetchImpl = async () => jsonResponse({ ok: false, error: { code: 'FORBIDDEN', message: 'No.' } })
    await expect(api('listOrders', {}, 't', { url: URL, fetchImpl })).rejects.toMatchObject({
      name: 'ApiError',
      code: 'FORBIDDEN',
      message: 'No.',
    })
  })

  it('reports a network failure as NETWORK', async () => {
    const fetchImpl = async () => {
      throw new TypeError('Failed to fetch')
    }
    await expect(api('whoami', {}, 't', { url: URL, fetchImpl })).rejects.toMatchObject({ code: 'NETWORK' })
  })

  it('reports an HTML (non-JSON) response as NETWORK with a hint', async () => {
    const fetchImpl = async () => ({ status: 200, json: async () => { throw new SyntaxError('Unexpected token <') } })
    const err = await api('whoami', {}, 't', { url: URL, fetchImpl }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('NETWORK')
    expect(err.message).toMatch(/deployment/i)
  })

  it('times out slow requests', async () => {
    const fetchImpl = (url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))
    await expect(api('whoami', {}, 't', { url: URL, fetchImpl, timeoutMs: 10 })).rejects.toMatchObject({
      code: 'NETWORK',
      message: expect.stringMatching(/too long/),
    })
  })
})
