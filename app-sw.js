/* Service worker de la app LoMaz CRM. No guarda datos de clientes: solo deja
   que el celular la instale y muestra un aviso si no hay internet. */
const VERSION='lomaz-crm-1';
self.addEventListener('install',e=>{self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||r.mode!=='navigate')return; // datos y API: siempre directo a la red
  e.respondWith(fetch(r).catch(()=>new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title><body style="font-family:system-ui;background:#0D1B2E;color:#f5f1ea;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px"><div><h2 style="font-weight:500">Sin conexión</h2><p style="color:#a8a29e">LoMaz CRM necesita internet. Revisa la señal y vuelve a intentar.</p><button onclick="location.reload()" style="margin-top:16px;padding:12px 22px;border-radius:10px;border:0;background:#c9a96e;color:#0D1B2E;font-size:15px">Reintentar</button></div>',
    {headers:{'Content-Type':'text/html; charset=utf-8'}})));
});
