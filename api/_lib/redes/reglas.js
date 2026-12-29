// Reglas de cada red y reglas de la casa. Una pieza que no las cumpla no se puede aprobar.
//
// Límites leídos en la documentación oficial de Meta el 29 dic 2026. Si una red cambia
// un límite, se cambia aquí y en ningún otro lado.

const LIMITES = {
  instagram: { nombre: "Instagram", texto: 2200, hashtags: 30, menciones: 20, carrusel: 10, video: 900 },
  facebook:  { nombre: "Facebook",  texto: 60000, carrusel: 10, video: 14400 },
  threads:   { nombre: "Threads",   texto: 500, carrusel: 20, video: 300 }
};
const REDES = Object.keys(LIMITES);
const FORMATOS = ["reel", "carrusel", "imagen", "texto"];
const PESO_MAXIMO = 50 * 1024 * 1024;

// Las únicas cuentas donde se puede publicar. Nunca una cuenta personal ni la de otra empresa.
const CUENTA = "lomazhome";
function esCuentaPermitida(nombre){
  return String(nombre || "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "") === CUENTA;
}

// Threads cuenta cada emoji por su tamaño en bytes; las demás redes, por caracteres.
function largo(texto, red){
  let n = 0;
  for(const c of String(texto || "")) n += red === "threads" && /\p{Extended_Pictographic}/u.test(c) ? Buffer.byteLength(c) : 1;
  return n;
}

function destinoValido(url){
  try{
    const u = new URL(String(url));
    return u.protocol === "https:" && /^(www\.)?lomazhome\.com$/.test(u.hostname) && !u.username && !u.port;
  }catch(e){ return false; }
}

// Devuelve la lista de lo que falta o está mal, en palabras. Lista vacía = lista para aprobar.
function revisar(pub, ahora){
  const L = LIMITES[pub.red], mal = [], texto = String(pub.texto || ""), archivos = pub.archivos || [];
  if(!L) return ["Esa red no está disponible."];
  const todo = texto + "\n" + String(pub.comentario || "");

  // Reglas de la casa
  if(!texto.trim()) mal.push("Falta el texto de " + L.nombre + ".");
  if(/century\s*21|\bc21\b/i.test(todo)) mal.push("El texto nombra otra inmobiliaria.");
  if(/\b[Cc]omenta(?:me)?\s+(?:la\s+palabra\s+)?["«“']?[A-ZÁÉÍÓÚÑ]{3,}/.test(todo)) mal.push("El texto pide comentar una palabra. El llamado es leer el blog o agendar la visita.");
  if(/\{\{.*?\}\}|\[(?:enlace|link|url|pendiente|completar)[^\]]*\]/i.test(todo)) mal.push("Quedó un espacio sin llenar en el texto.");
  if(pub.destino_url && !destinoValido(pub.destino_url)) mal.push("El enlace debe llevar a lomazhome.com.");

  // Límites de la red
  const n = largo(texto, pub.red);
  if(n > L.texto) mal.push("El texto de " + L.nombre + " tiene " + n + " caracteres y el máximo es " + L.texto + ".");
  if(L.hashtags && (texto.match(/#[\p{L}\p{N}_]+/gu) || []).length > L.hashtags) mal.push("Hay más de " + L.hashtags + " etiquetas.");
  if(L.menciones && (texto.match(/@[\w.]+/g) || []).length > L.menciones) mal.push("Hay más de " + L.menciones + " menciones.");

  // Archivos
  const videos = archivos.filter(function(a){ return a.tipo === "video"; });
  const fotos = archivos.filter(function(a){ return a.tipo === "imagen"; });
  if(archivos.some(function(a){ return a.peso > PESO_MAXIMO; })) mal.push("Hay un archivo de más de 50 MB.");
  if(pub.formato === "reel"){
    if(videos.length !== 1 || archivos.length !== 1) mal.push("Falta el video.");
    else{
      const v = videos[0];
      if(v.duracion < 3) mal.push("El video dura menos de 3 segundos.");
      if(v.duracion > L.video) mal.push("El video dura más de " + Math.round(L.video / 60) + " minutos, el máximo de " + L.nombre + ".");
      if(v.ancho >= v.alto) mal.push("El video no es vertical.");
      if(pub.red === "instagram" && !pub.portada) mal.push("Falta la portada del Reel.");
    }
  }
  if(pub.formato === "carrusel" && (fotos.length !== archivos.length || fotos.length < 2 || fotos.length > L.carrusel)) mal.push("El carrusel necesita entre 2 y " + L.carrusel + " láminas.");
  if(pub.formato === "imagen" && (fotos.length !== 1 || archivos.length !== 1)) mal.push("Falta la foto.");
  if(pub.formato === "texto"){
    if(pub.red === "instagram") mal.push("Instagram no publica solo texto.");
    if(archivos.length) mal.push("Una publicación de solo texto no lleva archivos.");
  }
  if(pub.red === "instagram") fotos.forEach(function(f, i){
    const r = f.ancho / f.alto;
    if(!(r >= 0.795 && r <= 1.92)) mal.push("La lámina " + (i + 1) + " no cabe en Instagram: debe estar entre 4:5 y 1.91:1.");
  });

  const cuando = new Date(pub.programada_para);
  if(isNaN(cuando)) mal.push("Falta la fecha y la hora.");
  else if(ahora && cuando < new Date(ahora.getTime() - 5 * 60000)) mal.push("La hora ya pasó. Elige otra.");
  return mal;
}

module.exports = { revisar: revisar, largo: largo, esCuentaPermitida: esCuentaPermitida, destinoValido: destinoValido, LIMITES: LIMITES, REDES: REDES, FORMATOS: FORMATOS };
