// 在官方前端启动前绑定本站。连接凭据只保存在用户浏览器中。
;(() => {
  const url = new URL(location.href)
  if (url.pathname === '/api/connect') {
    const token = url.hash.slice(1)
    history.replaceState(null, '', '/api/connect')
    connect(token).catch(() => {
      document.body.textContent = '连接失败，请检查后端密钥并重新打开完整的连接地址。'
    })
    return
  }

  const blocked = ['api', 'magicpath', 'shareBaseUrl']
  if (blocked.some(key => url.searchParams.has(key))) {
    for (const key of blocked) url.searchParams.delete(key)
    history.replaceState(history.state, '', url)
  }

  async function connect(token) {
    if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Error()
    const api = { name: 'Cloudflare', url: location.origin + '/' + token }
    const response = await fetch(api.url + '/api/utils/env', { redirect: 'error' })
    if (!response.ok || (await response.json()).status !== 'success') throw new Error()

    localStorage.setItem('hostAPI', JSON.stringify({ current: api.name, apis: [api] }))
    localStorage.removeItem('envCache')
    location.replace('/')
  }
})()
