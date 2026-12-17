// Nur lokale Seiten und Worker innerhalb des Projektpfads isolieren.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
 const req = event.request
 if (!req.url.startsWith(self.registration.scope) ||
     !['document','worker'].includes(req.destination)) return
 event.respondWith(fetch(req).then(response => {
   if (!response.ok || response.redirected) return response
   const headers = new Headers(response.headers)
   headers.set('Cross-Origin-Opener-Policy','same-origin')
   headers.set('Cross-Origin-Embedder-Policy','require-corp')
   return new Response(response.body,{status:response.status,headers})
 }))
})
