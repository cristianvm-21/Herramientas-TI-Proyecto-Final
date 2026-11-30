// Next standalone puede usar su dirección interna en request.url.
// El proxy debe conservar Host, que es el destino real solicitado por el navegador.
export function hasSameOrigin(request: Request) {
  const origin = request.headers.get("origin")
  if (!origin) return false
  try {
    const expected = new URL(request.url)
    const host = request.headers.get("host")
    if (host) expected.host = host
    return origin === expected.origin
  } catch {
    return false
  }
}
