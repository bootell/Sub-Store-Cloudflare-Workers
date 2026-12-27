import { DurableObject } from 'cloudflare:workers'
import { runSubStore } from './runtime'

interface Env {
  ASSETS: Fetcher
  BACKEND_TOKEN: string
  STORE: DurableObjectNamespace<SubStore>
}

function store(env: Env) {
  // 实例名固定，更换密钥不影响存储。
  return env.STORE.getByName('default')
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const token = env.BACKEND_TOKEN
    if (
      typeof token === 'string' &&
      /^[A-Za-z0-9_-]+$/.test(token) &&
      url.pathname.startsWith('/' + token + '/')
    ) {
      // 只去掉本站密钥。路径、参数、请求方法和正文交给官方路由处理。
      url.pathname = url.pathname.slice(token.length + 1)
      const headers = new Headers(request.headers)
      // 本站及身份代理的凭据不进入官方脚本环境。
      for (const name of ['cookie', 'referer', 'authorization', 'proxy-authorization']) headers.delete(name)
      for (const name of request.headers.keys()) {
        if (name.toLowerCase().startsWith('cf-access-')) headers.delete(name)
      }
      return store(env).fetch(url, {
        method: request.method,
        headers,
        body: request.body,
        redirect: 'manual',
      })
    }

    // 已有静态文件由 Workers Static Assets 直出。这里只为前端的子页面回退到首页。
    if (
      request.method === 'GET' &&
      request.headers.get('sec-fetch-mode') === 'navigate' &&
      !/\/(api|download|share)\/.+/.test(url.pathname)
    ) {
      return env.ASSETS.fetch(new URL('/', url))
    }
    return new Response('Not found', { status: 404 })
  },

  async scheduled(_event, env) {
    const result = await store(env).fetch('https://sub.store/api/sync/artifacts')
    if (!result.ok || (await result.json<{ status: string }>()).status !== 'success') {
      throw new Error('远程配置同步失败')
    }
  },
} satisfies ExportedHandler<Env>

export class SubStore extends DurableObject<Env> {
  async fetch(request: Request) {
    try {
      return await runSubStore(request, this.ctx)
    } catch {
      // 运行环境错误不带入密钥、订阅正文或堆栈。官方生成的错误由官方返回。
      return Response.json({ status: 'failed', message: 'Sub-Store 执行失败' }, { status: 500 })
    }
  }
}
