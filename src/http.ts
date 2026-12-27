export interface HttpOptions {
  url: string
  method: string
  headers?: Record<string, string>
  body?: string | object
  timeout?: number
  'auto-redirect'?: boolean
  'binary-mode'?: boolean
  encoding?: string | null
}

// Workers 不支持直接访问这些 IP。内置 DoH 仍请求同一服务商。
function endpoint(options: HttpOptions, binary: boolean) {
  const url = new URL(options.url)
  if (binary && options.method === 'GET' && url.pathname === '/dns-query' && url.searchParams.has('dns')) {
    if (url.origin === 'https://8.8.4.4') url.hostname = 'dns.google'
    if (url.origin === 'https://1.0.0.1') url.hostname = 'cloudflare-dns.com'
  }
  return url
}

function requestBody(body: HttpOptions['body'], headers: Headers) {
  if (body == null || typeof body === 'string' || body instanceof ArrayBuffer) return body
  if (!headers.has('content-type')) headers.set('content-type', 'application/json')
  return JSON.stringify(body)
}

export async function requestRemote(options: HttpOptions) {
  try {
    const binary = options['binary-mode'] === true || options.encoding === null
    const { method, timeout } = options
    const headers = new Headers(options.headers)
    const body = method === 'GET' || method === 'HEAD' ? undefined : requestBody(options.body, headers)
    const response = await fetch(endpoint(options, binary), {
      method,
      headers,
      body,
      redirect: options['auto-redirect'] === false ? 'manual' : 'follow',
      // 仅在调用方指定超时时启用，Surge 接口的单位是秒。
      signal: timeout && timeout > 0 ? AbortSignal.timeout(timeout * 1000) : undefined,
    })
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: binary ? new Uint8Array(await response.arrayBuffer()) : await response.text(),
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : '请求失败' }
  }
}
