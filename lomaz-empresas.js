/* ============================================================
   LoMaz Home — lomaz-empresas.js
   Lo que piensa el buscador de empresas: qué giros existen, cuáles le sirven a cada inmueble,
   cómo se ordenan los resultados, el mensaje de presentación y el horario para escribir.
   Lo usan la pantalla (empresas.html), el servidor (api/_lib/empresas) y las pruebas.
   No tiene claves ni datos de nadie.
   ============================================================ */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.LomazEmpresas = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Giros. «tipos» son las categorías de Overture Maps; «palabras», lo que escribe la gente.
  // Lo que no está aquí no entra al directorio: por eso no hay abogados, médicos independientes,
  // entrenadores ni otros oficios en los que el negocio es una persona.
  var GIROS = {
    mensajeria:   { n: "Mensajería, carga y mudanzas", uno: "mensajería y carga", tipos: ["freight_and_cargo_service", "shipping_center", "post_office", "mover", "food_delivery_service", "luggage_storage"], palabras: ["mensajeria", "mensajerias", "paqueteria", "courier", "domicilios", "logistica", "transporte", "transportadora", "transportadoras", "carga", "mudanza", "mudanzas", "trasteos", "envios"] },
    bodegaje:     { n: "Bodegaje", uno: "bodegaje", tipos: ["storage_facility", "warehouse"], palabras: ["bodegaje", "almacenamiento", "minibodegas", "bodegas"] },
    ferreteria:   { n: "Ferreterías y materiales", uno: "ferretería y materiales", tipos: ["hardware_store", "building_supply_store", "home_improvement_store", "lumber_store", "lighting_store", "hardware_home_and_garden_store", "glass_and_mirror_sales_service", "metal_supplier", "windows_installation", "flooring_contractor", "machine_and_tool_rental"], palabras: ["ferreteria", "ferreterias", "materiales", "construccion", "pinturas", "vidrios", "maderas", "iluminacion", "pisos", "acabados", "herramientas"] },
    autopartes:   { n: "Autopartes y llantas", uno: "autopartes", tipos: ["auto_parts_store", "tire_dealer_and_repair", "wheel_and_rim_repair", "car_stereo_store"], palabras: ["autopartes", "repuestos", "llantas", "lubricantes"] },
    talleres:     { n: "Talleres de carros y motos", uno: "taller automotriz", tipos: ["automotive_repair", "automotive_service", "auto_body_shop", "motorcycle_repair", "oil_change_station", "auto_detailing", "auto_customization", "car_wash", "emissions_inspection", "truck_repair", "car_window_tinting"], palabras: ["taller", "talleres", "lavadero", "lavaderos", "serviteca", "servitecas", "cda", "motos"] },
    gimnasios:    { n: "Gimnasios y deporte", uno: "gimnasio y deporte", tipos: ["gym", "sport_or_fitness_facility", "boot_camp", "boxing_class", "gymnastics_center", "martial_arts_club", "dance_studio"], palabras: ["gimnasio", "gimnasios", "gym", "crossfit", "deporte", "escalada", "academia", "academias", "danza", "fitness"] },
    supermercados:{ n: "Supermercados y cadenas de descuento", uno: "supermercado", tipos: ["grocery_store", "superstore", "discount_store", "warehouse_club_store", "convenience_store", "produce_store", "farmers_market", "organic_grocery_store"], palabras: ["supermercado", "supermercados", "minimercado", "minimercados", "tiendas", "descuento", "fruver", "viveres", "cadenas"] },
    mayoristas:   { n: "Distribuidores y mayoristas", uno: "distribución mayorista", tipos: ["food_beverage_distributor", "beauty_product_supplier", "pharmaceutical_products_wholesaler", "computer_wholesaler", "electronic_equipment_supplier", "electronic_parts_supplier", "bottled_water_company", "b2b_surgical_appliances_and_supplies", "packing_supply_store", "supplier_or_distributor", "wholesaler", "medical_supply_store", "office_supply_store"], palabras: ["distribuidor", "distribuidores", "distribuidora", "distribuidoras", "mayorista", "mayoristas", "proveedores", "importadora", "importadores", "insumos", "empaques"] },
    fabricas:     { n: "Fábricas y talleres industriales", uno: "producción industrial", tipos: ["manufacturer", "industrial_company", "industrial_equipment_manufacturer", "metal_fabricator", "machine_shop", "textile_manufacturer", "plastic_manufacturer", "plastics_company", "glass_manufacturer", "mattress_manufacturing", "commercial_industrial", "chemical_plant", "carpenter", "b2b_industrial_and_machine_service"], palabras: ["fabrica", "fabricas", "industria", "industrias", "industrial", "metalmecanica", "confecciones", "textil", "plasticos", "carpinteria", "produccion"] },
    muebles:      { n: "Muebles, colchones y hogar", uno: "muebles y hogar", tipos: ["furniture_store", "mattress_store", "carpet_store", "home_goods_store", "appliance_store", "furniture_assembly", "kitchen_supply_store", "linen_store"], palabras: ["muebles", "colchones", "electrodomesticos", "hogar", "decoracion", "cocinas"] },
    imprentas:    { n: "Imprentas y publicidad exterior", uno: "impresión", tipos: ["printing_service", "sign_making", "t_shirt_printing_service"], palabras: ["imprenta", "imprentas", "litografia", "litografias", "avisos", "estampados", "impresion"] },
    eventos:      { n: "Eventos y alquiler de equipos", uno: "eventos y alquiler", tipos: ["party_and_event_planning", "event_technology_service", "party_supply_store", "rental_service", "caterer"], palabras: ["evento", "eventos", "fiestas", "alquiler", "catering", "piñateria", "pinateria"] },
    reciclaje:    { n: "Reciclaje", uno: "reciclaje", tipos: ["recycling_center"], palabras: ["reciclaje", "recicladora", "recicladoras"] },
    vehiculos:    { n: "Venta de carros y motos", uno: "venta de vehículos", tipos: ["auto_dealer", "motorcycle_dealer", "truck_dealer", "used_auto_dealer", "commercial_vehicle_dealer", "car_rental_service", "auto_company"], palabras: ["concesionario", "concesionarios", "carros", "vehiculos"] },
    constructoras:{ n: "Constructoras e ingeniería", uno: "construcción", tipos: ["home_developer", "building_or_construction_service", "contractor", "engineering_service"], palabras: ["constructora", "constructoras", "desarrolladora", "desarrolladores", "ingenieria"] },
    estaciones:   { n: "Estaciones de servicio y parqueaderos", uno: "estación de servicio o parqueadero", tipos: ["gas_station", "fueling_station", "parking"], palabras: ["gasolina", "gasolinera", "gasolineras", "estaciones", "parqueadero", "parqueaderos"] },
    farmacias:    { n: "Droguerías", uno: "droguería", tipos: ["pharmacy", "drugstore"], palabras: ["drogueria", "droguerias", "farmacia", "farmacias"] },
    salud:        { n: "Clínicas y laboratorios", uno: "salud", tipos: ["dental_clinic", "hospital", "outpatient_care_facility", "laboratory_testing", "medical_service_organization"], palabras: ["clinica", "clinicas", "salud", "ips", "laboratorio", "laboratorios", "odontologia", "dentales", "hospital", "hospitales"] },
    educacion:    { n: "Jardines, colegios e institutos", uno: "educación", tipos: ["preschool", "school", "private_school", "elementary_school", "high_school", "day_care_preschool", "language_school", "vocational_and_technical_school", "college_university", "driving_school"], palabras: ["jardin", "jardines", "colegio", "colegios", "instituto", "institutos", "universidad", "universidades", "educacion", "idiomas"] },
    restaurantes: { n: "Restaurantes y panaderías", uno: "comidas", tipos: ["restaurant", "fast_food_restaurant", "burger_restaurant", "pizza_restaurant", "chicken_restaurant", "coffee_shop", "cafe", "bakery", "ice_cream_shop", "sandwich_shop"], palabras: ["restaurante", "restaurantes", "comidas", "hamburguesas", "pizzeria", "pizzerias", "cafe", "cafeterias", "panaderia", "panaderias", "heladerias"] },
    ropa:         { n: "Ropa y calzado", uno: "ropa y calzado", tipos: ["clothing_store", "womens_clothing_store", "mens_clothing_store", "childrens_clothing_store", "shoe_store", "sportswear_store", "sporting_goods_store", "uniform_store"], palabras: ["ropa", "calzado", "zapatos", "moda", "uniformes", "boutique"] },
    tecnologia:   { n: "Tecnología y celulares", uno: "tecnología", tipos: ["electronics_store", "computer_store", "mobile_phone_store", "it_service_and_computer_repair"], palabras: ["tecnologia", "computadores", "celulares", "electronica"] },
    mascotas:     { n: "Mascotas y veterinarias", uno: "mascotas", tipos: ["veterinarian", "pet_store", "pet_groomer", "pet_boarding"], palabras: ["mascota", "mascotas", "veterinaria", "veterinarias", "guarderia"] },
    bancos:       { n: "Bancos", uno: "banca", tipos: ["bank", "bank_or_credit_union", "credit_union"], palabras: ["banco", "bancos", "cooperativa", "cooperativas"] },
    oficinas:     { n: "Empresas de servicios", uno: "servicios empresariales", tipos: ["corporate_or_business_office", "information_technology_company", "software_development", "coworking_space", "advertising_agency", "telecommunications_company", "employment_agency", "insurance_agency", "security_service"], palabras: ["empresas", "oficinas", "software", "coworking", "agencias", "seguridad", "publicidad"] },
    hoteles:      { n: "Hoteles", uno: "hotelería", tipos: ["hotel", "hostel", "lodging"], palabras: ["hotel", "hoteles", "hostal", "hostales"] }
  };

  // Qué giros se sugieren para cada tipo de inmueble, del que más encaja al que menos.
  var PERFILES = {
    bodega:   ["mensajeria", "ferreteria", "mayoristas", "autopartes", "muebles", "gimnasios", "fabricas", "supermercados", "eventos", "imprentas", "bodegaje"],
    lote:     ["constructoras", "supermercados", "estaciones", "farmacias", "salud", "educacion", "vehiculos", "gimnasios"],
    local:    ["farmacias", "restaurantes", "supermercados", "ropa", "salud", "mascotas", "tecnologia", "bancos", "gimnasios"],
    oficina:  ["oficinas", "salud", "educacion", "constructoras"],
    edificio: ["constructoras", "hoteles", "salud", "educacion", "oficinas"]
  };
  function perfilDe(tipo) {
    var t = plano(tipo);
    if (/bodega|industrial/.test(t)) return PERFILES.bodega;
    if (/lote|terreno/.test(t)) return PERFILES.lote;
    if (/local|comercial/.test(t)) return PERFILES.local;
    if (/oficina|consultorio/.test(t)) return PERFILES.oficina;
    if (/edificio/.test(t)) return PERFILES.edificio;
    return [];                              // vivienda: no hay giro que sugerir
  }

  var GIRO_DE = {};
  Object.keys(GIROS).forEach(function (g) { GIROS[g].tipos.forEach(function (t) { GIRO_DE[t] = g; }); });

  function plano(s) { return String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim(); }

  // Lo que se escribe en la casilla → giros + palabras para buscar en el nombre.
  var RELLENO = ("a al ante ademas alrededor algun alguna algunos busca buscame buscar busco cerca cercanas cercanos como con cuales de del donde el ella en encuentra encuentrame entre es esta este grandes hay la las lo los me mi muestrame necesito negocio negocios o para pequenas por que quien quienes quiero se sector sean ser sin sobre su tienen todas todos un una unas unos vender y zona " +
    "bogota colombia suba usaquen chapinero engativa fontibon kennedy bosa usme teusaquillo barrios unidos puente aranda candelaria martires antonio narino rafael uribe tunjuelito ciudad bolivar santa fe san cristobal norte sur centro occidente localidad barrio").split(" ");
  function entender(texto) {
    var giros = [], sueltas = [];
    plano(texto).split(" ").forEach(function (p) {
      if (!p || RELLENO.indexOf(p) >= 0) return;
      var g = Object.keys(GIROS).find(function (k) { return GIROS[k].palabras.indexOf(p) >= 0; });
      if (g) { if (giros.indexOf(g) < 0) giros.push(g); }
      else if (p.length >= 2) sueltas.push(p);
    });
    return { giros: giros, nombre: giros.length ? "" : sueltas.join(" ") };
  }

  // Puntaje de encaje, de 0 a 100, con sus razones a la vista. Ordena el trabajo: no dice que la
  // empresa esté buscando inmueble.
  function encaje(e, perfil) {
    var p = 0, r = [], i = perfil.indexOf(e.giro);
    if (i >= 0) { p += i < 4 ? 35 : 28; r.push("su giro (" + GIROS[e.giro].uno + ") suele usar este tipo de espacio"); }
    else p += 12;
    var km = Number(e.distancia_km);
    if (isFinite(km)) {
      p += Math.round(25 * Math.max(0, 1 - Math.max(0, km - 1) / 11));
      if (km <= 5) r.push("ya trabaja a " + (km < 1 ? Math.max(1, Math.round(km * 10)) * 100 + " m" : coma(km) + " km") + " del inmueble");
    }
    if (e.sedes >= 3) { p += 15; r.push("tiene " + e.sedes + " puntos en Bogotá en el directorio"); }
    else if (e.sedes === 2) { p += 8; r.push("tiene 2 puntos en Bogotá en el directorio"); }
    if (e.web) p += 10;
    if (e.telefono) p += 10;
    if (Number(e.confianza) >= 0.8) p += 5;
    p = Math.min(100, p);
    return { puntaje: p, nivel: p >= 75 ? "Encaja muy bien" : p >= 55 ? "Puede encajar" : "Por mirar", razones: r };
  }
  function coma(n) { return (Math.round(n * 10) / 10).toString().replace(".", ","); }

  // ---------- El mensaje ----------
  function pesos(n) { return "$" + Math.round(Number(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function enlaceDe(p) { return "https://www.lomazhome.com/propiedad-publica.html?id=" + encodeURIComponent(p.id); }
  function inmuebleEnFrase(p) {
    var tipo = plano(p.tipo_propiedad) || "inmueble", art = /^(bodega|oficina|casa)/.test(tipo) ? "una " : "un ";
    var lote = /lote|terreno/.test(tipo), m2 = Number(lote ? p.m2_terreno || p.area_total : p.m2_construccion || p.area_construida || p.area_total);
    return art + tipo + (m2 > 0 ? " de " + String(Math.round(m2)).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " m²" : "") +
      (/^arr/.test(plano(p.tipo_operacion)) ? " en arriendo" : " en venta") + (p.barrio ? " en " + String(p.barrio).trim() : "");
  }
  function saludo(ahora) {
    var b = bogota(ahora), md = (b.getUTCMonth() + 1) * 100 + b.getUTCDate();
    if (md >= 1216 && md <= 1225) return "Buen día y feliz Navidad para todo el equipo.";
    if (md >= 1226 || md <= 106) return "Buen día y feliz año para todo el equipo.";
    return "Buen día.";
  }
  // «Smart Fit - Suba» y «CEMEX | Planta Siberia» → el nombre que la gente usa.
  function nombreCorto(n) { n = String(n || "").replace(/\s+/g, " ").trim(); var c = n.split(/\s+[|–—-]\s+/)[0].trim(); return c.length >= 3 ? c : n; }
  // Corto, con quién escribe, qué ofrece y cómo decir que no. Sirve sin inteligencia artificial.
  function mensajeBase(e, p, firma, ahora) {
    var precio = Number(p.precio) > 0 ? (/^arr/.test(plano(p.tipo_operacion)) ? " El canon es de " + pesos(p.precio) + " mensuales." : " El precio es de " + pesos(p.precio) + ".") : "";
    return saludo(ahora || new Date()) + " Soy " + (firma || "Salomón Mazabell") + ", de LoMaz Home.\n\n" +
      "Tenemos " + inmuebleEnFrase(p) + " que podría servirle a " + nombreCorto(e.nombre).replace(/\.$/, "") + "." + precio + "\n\n" +
      "Aquí están las fotos: " + enlaceDe(p) + "\n\n" +
      "¿Con quién puedo hablar de espacios nuevos? Si no les interesa, díganme y no les vuelvo a escribir.";
  }
  // Lo que un mensaje no puede llevar. Devuelve la lista de lo que hay que corregir.
  function revisarMensaje(t, p, nombre) {
    t = String(t || ""); var f = [];
    if (t.trim().length < 40) f.push("El mensaje está vacío o muy corto.");
    if (t.length > 700) f.push("Está muy largo: la gente no lo lee.");
    if (!/lomaz home/i.test(t)) f.push("Falta decir que escribe LoMaz Home.");
    if (!/no les? interesa|no (les?|te) vuelvo a escribir|no recibir/i.test(t)) f.push("Falta la salida para quien no quiera más mensajes.");
    if (/century|\bc21\b/i.test(t)) f.push("No se nombra otra inmobiliaria.");
    if (/\[[^\]]*\]|\{\{/.test(t)) f.push("Quedó un espacio sin llenar.");
    if (/garantiza|asegurad[oa]|sin riesgo|uso de suelo|permite cualquier/i.test(t)) f.push("Promete algo que no nos consta.");
    if (p) {
      var hay = [p.precio, p.m2_construccion, p.area_construida, p.m2_terreno, p.area_total, p.id].concat((String(p.titulo || "") + " " + String(p.descripcion || "")).match(/\d[\d.,]*/g) || []).map(function (x) { return String(x == null ? "" : x).replace(/\.00$/, "").replace(/\D/g, ""); });
      (t.replace(/https?:\/\/\S+/g, "").split(nombreCorto(nombre) || "\u0000").join(" ").match(/\d[\d.,]*/g) || []).forEach(function (n) { var s = n.replace(/\D/g, ""); if (s && hay.indexOf(s) < 0) f.push("El número " + n.replace(/[.,]$/, "") + " no está en la ficha del inmueble."); });
    }
    return f;
  }

  // ---------- Cuándo se puede escribir (Ley 2300 de 2023, artículos 3 y 5) ----------
  // Lunes a viernes de 7:00 a. m. a 7:00 p. m.; sábados de 8:00 a. m. a 3:00 p. m.; nunca domingos ni festivos.
  function bogota(d) { return new Date((d || new Date()).getTime() - 5 * 3600000); }
  function pascua(a) { var c = Math.floor(a / 100), n = a % 19, k = Math.floor((c - 17) / 25), i = (c - Math.floor(c / 4) - Math.floor((c - k) / 3) + 19 * n + 15) % 30; i -= Math.floor(i / 28) * (1 - Math.floor(i / 28) * Math.floor(29 / (i + 1)) * Math.floor((21 - n) / 11)); var j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, l = i - j, m = 3 + Math.floor((l + 40) / 44); return Date.UTC(a, m - 1, l + 28 - 31 * Math.floor(m / 4)); }
  function festivos(a) {
    var DIA = 86400000, fijos = [[1, 1], [5, 1], [7, 20], [8, 7], [12, 8], [12, 25]], lunes = [[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]], P = pascua(a);
    var f = fijos.map(function (x) { return Date.UTC(a, x[0] - 1, x[1]); });
    lunes.forEach(function (x) { var t = Date.UTC(a, x[0] - 1, x[1]); f.push(t + ((8 - new Date(t).getUTCDay()) % 7) * DIA); });
    [-3, -2, 43, 64, 71].forEach(function (n) { f.push(P + n * DIA); });
    return f;
  }
  function puedeEscribir(ahora) {
    var b = bogota(ahora), dia = b.getUTCDay(), min = b.getUTCHours() * 60 + b.getUTCMinutes();
    var hoy = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
    if (festivos(b.getUTCFullYear()).indexOf(hoy) >= 0) return { si: false, por: "Hoy es festivo: la ley no deja mandar mensajes comerciales." };
    if (dia === 0) return { si: false, por: "Hoy es domingo: la ley no deja mandar mensajes comerciales." };
    var r = dia === 6 ? [480, 900, "Los sábados se escribe de 8:00 a. m. a 3:00 p. m."] : [420, 1140, "Entre semana se escribe de 7:00 a. m. a 7:00 p. m."];
    return min >= r[0] && min < r[1] ? { si: true, por: "" } : { si: false, por: r[2] };
  }

  var ESTADOS = [
    { k: "por_revisar", n: "Por revisar" }, { k: "aprobado", n: "Mensaje aprobado" }, { k: "escrito", n: "Le escribimos" },
    { k: "respondio", n: "Respondió" }, { k: "interesado", n: "Interesado" }, { k: "reunion", n: "Reunión" }, { k: "descartado", n: "Descartado" }
  ];

  return { GIROS: GIROS, GIRO_DE: GIRO_DE, PERFILES: PERFILES, ESTADOS: ESTADOS, TOPE_DIARIO: 10, perfilDe: perfilDe, plano: plano, entender: entender, encaje: encaje, pesos: pesos, enlaceDe: enlaceDe,
    inmuebleEnFrase: inmuebleEnFrase, saludo: saludo, mensajeBase: mensajeBase, nombreCorto: nombreCorto, revisarMensaje: revisarMensaje, puedeEscribir: puedeEscribir, festivos: festivos };
});
