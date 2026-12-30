// Corre una función de Supabase (index.ts) en Node, con la base de datos y los portales de mentira. No sale a internet.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { leer, RAIZ } from "./utilidades.mjs";

// secretos: valores de Deno.env. red: (url, opciones) => { status, json }. cliente: reemplazo de createClient.
export async function cargarFuncion(nombre, { secretos = {}, red, cliente }) {
  const carpeta = "supabase/functions/" + nombre + "/";
  const js = stripTypeScriptTypes(leer(carpeta + "index.ts"))
    .replace(/^import .*supabase-js@2";$/m, "const createClient = globalThis.__cliente;")
    .replace(/^import "jsr:.*$/m, "")
    .replace(/from "\.\/([\w-]+\.js)"/g, (_x, a) => 'from "' + pathToFileURL(join(RAIZ, carpeta, a)).href + '"');
  const ruta = join(mkdtempSync(join(tmpdir(), "lomaz-funcion-")), "index.mjs");
  writeFileSync(ruta, js);
  let atender;
  const previo = { Deno: globalThis.Deno, cliente: globalThis.__cliente };
  globalThis.Deno = { env: { get: (k) => secretos[k] }, serve: (f) => { atender = f; } };
  globalThis.__cliente = cliente;
  try { await import(pathToFileURL(ruta).href); } finally { globalThis.Deno = previo.Deno; globalThis.__cliente = previo.cliente; }
  return async (camino, cuerpo, cabeceras = {}) => {
    const reales = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, Deno: globalThis.Deno };
    globalThis.Deno = { env: { get: (k) => secretos[k] } };
    globalThis.setTimeout = (f) => reales.setTimeout(f, 0); // sin esperas
    globalThis.fetch = async (u, o = {}) => {
      const r = await red(String(u), { method: "GET", ...o, body: o.body ? JSON.parse(o.body) : undefined });
      return new Response(typeof r.json === "string" ? r.json : JSON.stringify(r.json), { status: r.status || 200 });
    };
    try {
      const r = await atender(new Request("https://pruebas.local/" + nombre + camino, { method: "POST", headers: cabeceras, body: JSON.stringify(cuerpo) }));
      return { status: r.status, json: await r.json() };
    } finally { Object.assign(globalThis, reales); }
  };
}
