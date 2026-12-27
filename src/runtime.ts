import { type HostFunction, QuickJS } from 'quickjs-wasi'
import wasm from 'quickjs-wasi/quickjs.wasm'
import url from 'quickjs-wasi/url.so'
import encoding from 'quickjs-wasi/encoding.so'
import crypto from 'quickjs-wasi/crypto.so'
import headers from 'quickjs-wasi/headers.so'
import backend from '../vendor/backend.bin'
import surge from '../vendor/surge.bin'
import { type HttpOptions, requestRemote } from './http'

const extensions = Object.entries({ url, encoding, crypto, headers }).map(([name, wasm]) => ({ name, wasm }))
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

interface Task {
  id: number
  payload?: Awaited<ReturnType<typeof requestRemote>>
}

// $done 交付响应，网络和计时器回调由同一次执行继续处理。
export function runSubStore(request: Request, ctx: DurableObjectState) {
  return new Promise<Response>((resolve, reject) => {
    ctx.waitUntil(execute(request, ctx.storage, resolve).catch(reject))
  })
}

async function execute(request: Request, storage: DurableObjectStorage, respond: (r: Response) => void) {
  const input = {
    url: request.url,
    method: request.method,
    headers: Object.fromEntries(request.headers),
    body: await request.text(),
  }

  const vm = await QuickJS.create({ wasm, extensions })
  const tasks = new Map<number, Promise<Task>>()
  const timers = new Map<number, ReturnType<typeof setTimeout>>()
  let nextId = 0
  let answered = false

  function install(name: string, fn: HostFunction) {
    vm.setProp(vm.global, name, vm.newFunction(name, fn))
  }

  try {
    const resume = vm.withScope(scope => {
      vm.setProp(vm.global, '$request', vm.hostToHandle(input))
      install('__read', key => {
        const value = storage.kv.get<Uint8Array | string>(decoder.decode(key.toArrayBuffer()))
        if (value == null) return vm.null
        return vm.newString(typeof value === 'string' ? value : decoder.decode(value))
      })
      install('__write', (key, value) => {
        const name = decoder.decode(key.toArrayBuffer())
        if (value.isNull) storage.kv.delete(name)
        else storage.kv.put(name, value.toUint8Array())
        return vm.true
      })
      install('__http', (options, binary) => {
        const id = ++nextId
        const request: HttpOptions = JSON.parse(options.toString())
        if (!binary.isNull) request.body = binary.toArrayBuffer()
        const result = requestRemote(request)
        tasks.set(id, result.then(payload => ({ id, payload })))
        return vm.newNumber(id)
      })
      install('__timer', delay => {
        const id = ++nextId
        const timer = new Promise<Task>(resolve => {
          timers.set(id, setTimeout(() => resolve({ id }), delay.toNumber()))
        })
        tasks.set(id, timer)
        return vm.newNumber(id)
      })
      install('__cancel', key => {
        const id = key.toNumber()
        clearTimeout(timers.get(id) ?? null)
        timers.delete(id)
        tasks.delete(id)
        return vm.undefined
      })
      install('__done', (code, rawHeaders, content, lengthWithBOM) => {
        if (answered) return vm.undefined
        const status = code.toNumber()
        // 官方可能用不同大小写覆盖默认字段，按设置顺序保留最后一个值。
        const fields: Record<string, string> = JSON.parse(rawHeaders.toString())
        const headers = new Headers()
        for (const [name, value] of Object.entries(fields)) headers.set(name, value)
        if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'private, no-store')
        if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'no-referrer')
        const empty = request.method === 'HEAD' || [204, 205, 304].includes(status)
        const text = empty ? null : content.toString()
        // 仅当转换丢掉首个 BOM 时补回，避免在 QuickJS 内额外编码整份文件。
        const lostBOM = text !== null && text.length + 1 === lengthWithBOM.toNumber()
        respond(new Response(lostBOM ? new Blob(['\uFEFF', text]) : text, { status, headers }))
        answered = true
        return vm.undefined
      })
      return scope.escape(vm.evalBytecode(new Uint8Array(surge)))
    })

    try {
      vm.withScope(() => vm.evalBytecode(new Uint8Array(backend)))
      // 每次只让一个回调进入 QuickJS，再执行由它产生的 Promise 任务。
      for (;;) {
        vm.withScope(() => vm.executePendingJobs())
        if (!tasks.size) break
        const { id, payload } = await Promise.race(tasks.values())
        tasks.delete(id)
        timers.delete(id)
        vm.withScope(() => {
          vm.callFunction(resume, vm.undefined, vm.newNumber(id), vm.hostToHandle(payload))
        })
      }
      if (!answered) throw new Error('后端未返回响应')
    } finally {
      resume.dispose()
    }
  } finally {
    for (const timer of timers.values()) clearTimeout(timer)
    vm.dispose()
  }
}
