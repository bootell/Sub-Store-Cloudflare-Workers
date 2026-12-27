// 这个入口在 QuickJS 内执行。函数、Promise 和可变对象都留在同一个上下文。
;(() => {
  const callbacks = new Map()
  const noop = () => {}
  globalThis.console = {
    log: noop,
    info: noop,
    warn: noop,
    error: noop,
    debug: noop,
    time: noop,
    timeEnd: noop,
  }
  globalThis.$argument = { cors: new URL($request.url).origin }
  globalThis.$environment = {}
  globalThis.$notification = { post: noop }
  // QuickJS 的字符串转换会去掉开头的 BOM，存储键和值统一按 UTF-8 字节传给宿主。
  const encoder = new TextEncoder()
  const encode = value => encoder.encode(String(value))
  globalThis.$persistentStore = {
    read: key => __read(encode(key)),
    write: (value, key) => __write(encode(key), value == null ? null : encode(value)),
  }
  // 正文已经由官方后端序列化，直接传给宿主，避免大订阅再复制一份。
  globalThis.$done = value => {
    const { status, headers, body } = value.response ?? value
    const lengthWithBOM = typeof body === 'string' && body.startsWith('\uFEFF') ? body.length : 0
    __done(status, JSON.stringify(headers), body, lengthWithBOM)
  }
  globalThis.setTimeout = (fn, ms, ...args) => {
    const id = __timer(Number(ms) || 0)
    callbacks.set(id, () => fn(...args))
    return id
  }
  globalThis.clearTimeout = id => {
    if (callbacks.delete(id)) __cancel(id)
  }

  globalThis.$httpClient = {}
  for (const method of ['get', 'head', 'post', 'put', 'patch', 'delete', 'options']) {
    $httpClient[method] = (options, callback) => {
      const request = typeof options === 'string' ? { url: options } : { ...options }
      request.method = method.toUpperCase()
      // 普通字段保留 JSON 序列化行为，二进制正文单独传递，避免展开成数字对象。
      const body = request.body
      const binary = ArrayBuffer.isView(body) || body instanceof ArrayBuffer
      if (binary) delete request.body
      const id = __http(JSON.stringify(request), binary ? body : null)
      callbacks.set(id, ({ error, status, headers, body }) => {
        callback(error || null, { status, statusCode: status, headers }, body)
      })
    }
  }

  return (id, payload) => {
    const fn = callbacks.get(id)
    callbacks.delete(id)
    fn?.(payload)
  }
})()
