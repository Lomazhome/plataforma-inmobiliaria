/* LoMaz Home — Editor de Reels: lo que va a la base (Supabase). Solo texto y una lámina pequeña; nunca los videos. */
(function () {
  "use strict";
  var sb = window.sb;
  function mal(r) { if (r.error) throw new Error(r.error.message); return r.data; }
  window.LomazReelNube = {
    guardar: async function (id, nombre, receta) { if (!/^[0-9a-f-]{36}$/.test(id)) return; mal(await sb.from("editor_reels").upsert({ id: id, nombre: nombre, receta: receta, updated_at: new Date().toISOString() })); },
    pedir: async function (p) { await this.guardar(p.proyecto, p.nombre, p.receta); mal(await sb.from("editor_pedidos").insert({ reel_id: p.proyecto, texto: p.texto, receta: p.receta, hoja: p.hoja })); },
    escuchar: function (id, f) {
      var vivo = true, reloj;
      async function mirar() { if (!vivo) return; try { var r = await sb.from("editor_pedidos").select("id,texto,estado,dicho,respuesta").eq("reel_id", id).order("created_at", { ascending: false }).limit(10); if (vivo && r.data) f(r.data); } catch (e) { } if (vivo) reloj = setTimeout(mirar, 20000); }
      mirar(); return function () { vivo = false; clearTimeout(reloj); };
    },
    inmuebles: async function () { return mal(await sb.from("propiedades").select("id,titulo,barrio").eq("estado", "activa").order("id", { ascending: false }).limit(100)).map(function (x) { return { id: x.id, nombre: x.titulo || x.barrio || "Inmueble " + x.id }; }); }
  };
})();
