// Confirma una empresa en las fuentes oficiales, solo lectura y sin costo:
//   · c82u-588k: registro mercantil que publica Confecámaras en datos.gov.co (NIT, si está activa,
//     último año que renovó).
//   · 6cat-2gcs: las 10.000 empresas más grandes del país, de la Superintendencia de Sociedades
//     (ingresos del último corte). Si no aparece, no quiere decir nada malo: es que es más pequeña.
//
// El registro también trae personas naturales y el nombre y la cédula de los representantes. Aquí no se
// piden ni se devuelven: solo se miran sociedades.

const { plano } = require("../../../lomaz-empresas.js");
const BASE = "https://www.datos.gov.co/resource/";
const CAMPOS = "razon_social,sigla,nit,estado_matricula,ultimo_ano_renovado,camara_comercio,organizacion_juridica,clase_identificacion,cod_ciiu_act_econ_pri";
const GENERICAS = ("sas s a ltda cia eu esp sa del de la las los el y e colombia bogota suba sede norte sur centro comercial compania sociedad limitada en liquidacion ferreteria drogueria gimnasio colchones distribuidora empresa grupo").split(" ");

function palabras(s){ return plano(s).split(" ").filter(function(p){ return p.length > 1 && GENERICAS.indexOf(p) < 0; }); }
// Qué tanto se parecen dos nombres: 1 = tienen las mismas palabras propias.
function parecido(a, b){
  const x = palabras(a), y = palabras(b); if(!x.length || !y.length) return 0;
  const juntas = [x, y].map(function(l){ return l.join(""); });
  if(juntas[0] === juntas[1]) return 1;
  const comunes = x.filter(function(p){ return y.indexOf(p) >= 0; }).length;
  return Math.round(200 * comunes / (x.length + y.length)) / 100;
}
function viva(e){ return /^ACTIVA$|MATR[IÍ]CULA NUEVA/i.test(String(e || "").trim()); }

function crearRegistro(pedir){
  async function leer(ruta){
    const corte = new AbortController(), reloj = setTimeout(function(){ corte.abort(); }, 15000);
    try{
      const r = await pedir(BASE + ruta, { signal: corte.signal, headers: { Accept: "application/json" } });
      if(!r.ok) throw new Error("datos.gov.co respondió " + r.status);
      return await r.json();
    }finally{ clearTimeout(reloj); }
  }
  async function consultar(nombre){
    const q = palabras(nombre).slice(0, 4).join(" ") || plano(nombre);
    if(q.length < 2) return [];
    const filas = await leer("c82u-588k.json?$select=" + CAMPOS + "&$q=" + encodeURIComponent(q) + "&$limit=40");
    const lista = filas.filter(function(f){
      return f.nit && /NIT/i.test(f.clase_identificacion || "NIT") && !/PERSONA NATURAL|NATURALES/i.test(f.organizacion_juridica || "") && /SOCIEDAD|ENTIDAD|EMPRESA|COOPERATIVA|FUNDACI|ASOCIACI|CORPORACI|SUCURSAL|LTDA|S\.?A/i.test(f.organizacion_juridica || "");
    }).map(function(f){
      return { razon_social: f.razon_social, nit: f.nit, activa: viva(f.estado_matricula), en_liquidacion: /LIQUIDACI/i.test(f.razon_social || ""), renovo: Number(f.ultimo_ano_renovado) || null,
        camara: f.camara_comercio || null, ciiu: f.cod_ciiu_act_econ_pri || null, parecido: Math.max(parecido(nombre, f.razon_social), f.sigla ? parecido(nombre, f.sigla) : 0) };
    }).filter(function(f){ return f.parecido >= 0.5; })
      .sort(function(a, b){ return b.parecido - a.parecido || Number(b.activa) - Number(a.activa) || (b.renovo || 0) - (a.renovo || 0); });
    const vistos = {}, salida = lista.filter(function(f){ if(vistos[f.nit]) return false; vistos[f.nit] = 1; return true; }).slice(0, 5);
    if(salida.length){
      try{
        const g = await leer("6cat-2gcs.json?$select=nit,ingresos_operacionales,a_o_de_corte&$where=" + encodeURIComponent("nit in(" + salida.map(function(f){ return "'" + f.nit.replace(/\D/g, "") + ".00','" + f.nit.replace(/\D/g, "") + "'"; }).join(",") + ")"));
        g.sort(function(a, b){ return parseFloat(b.a_o_de_corte) - parseFloat(a.a_o_de_corte); }).reverse().forEach(function(x){
          const f = salida.find(function(s){ return s.nit === String(x.nit).replace(/\.0+$/, ""); }), billones = parseFloat(String(x.ingresos_operacionales).replace(/[^0-9.]/g, ""));
          if(f && isFinite(billones)) f.grande = { ingresos_millones: Math.round(billones * 1e6), ano: Math.round(parseFloat(x.a_o_de_corte)) };
        });
      }catch(e){ /* el tamaño es un extra: sin él la consulta sirve igual */ }
    }
    return salida;
  }
  // El aviso del mapa a veces es un lema («Aquí sí sabemos de llantas»). Si con él no aparece nada,
  // se prueba con el nombre de su página: tellantas.com → tellantas.
  return async function(nombre, dominio){
    const a = await consultar(nombre), corto = String(dominio || "").replace(/^(www|co|tienda|shop)\./, "").split(".")[0].replace(/-/g, " ");
    return a.length || corto.length < 4 || plano(corto) === plano(nombre) ? a : consultar(corto);
  };
}
module.exports = { crearRegistro, parecido, viva };
