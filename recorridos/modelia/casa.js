// La casa en 3D: forma, materiales, luz ya calculada (luz.jpg) y reflejos. No usa luces en vivo, para que corra bien en celular.
import * as T from "three";
const P3 = (x, y, z) => new T.Vector3(y, z, -x), PI = Math.PI, LUZ = 1.6;
const ZONAS = { s: { d: [0, 0, 0], h: [8.46, 3.0, 2.446], c: [5.7, 1.6, 1.3] }, c: { d: [0, 0, 0], h: [8.46, 1.637, 2.446], c: [2.1, 1.05, 1.35] }, b: { d: [2.02, 1.747, 0], h: [3.506, 2.99, 2.42], c: [2.62, 2.2, 1.35] } };
// reflejos que respetan el tamaño del cuarto, y sin sumar otra vez la luz del ambiente
const C = T.ShaderChunk, k = "envmap_physical_pars_fragment";
C[k] = C[k].replace("return PI * envMapColor.rgb * envMapIntensity;", "return vec3( 0.0 );").replace("vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );", `#ifdef CAJA_D
	vec3 pw = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz, qa = ( CAJA_H - pw ) / reflectVec, qb = ( CAJA_D - pw ) / reflectVec, qm = max( qa, qb );
	reflectVec = normalize( pw + reflectVec * max( 0.0, min( min( qm.x, qm.y ), qm.z ) ) - CAJA_C );
	#endif
	vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );`);
// tono: sin aplastar los negros (así se ven los brillos del mesón, la estufa y el salpicadero) y con los blancos suaves
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace("vec3 CustomToneMapping( vec3 color ) { return color; }", `vec3 CustomToneMapping( vec3 color ) {
	color *= toneMappingExposure; float p = max( color.r, max( color.g, color.b ) ); if ( p < .72 ) return color;
	float n = 1. - .0784 / ( p + .28 - .72 ); return mix( color * n / p, vec3( n ), 1. - 1. / ( .15 * ( p - n ) + 1. ) );
}`);
const trae = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
export async function hacerCasa(pintor, escena, ligero) {
  const ani = Math.min(8, pintor.capabilities.getMaxAnisotropy()), gl = pintor.getContext(), tx = {};
  const textura = (img, srgb = true) => { // algunos equipos fallan al subir la imagen: se intenta otra vez con una copia
    let t = new T.Texture(img); const arma = () => { t.needsUpdate = true; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = ani; t.wrapS = t.wrapT = T.RepeatWrapping; pintor.initTexture(t); }; arma();
    if (gl.getError() !== gl.NO_ERROR) { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); t.dispose(); t = new T.CanvasTexture(c); arma(); if (gl.getError() !== gl.NO_ERROR) throw Error("sin textura"); } return t;
  };
  const nom = ["roble", "marmol", "marmol2", "espiga", "rayado", "vista"]; const [cab, bin, iluz, ipiso, ...im] = await Promise.all([fetch("casa.json").then(r => r.json()), fetch("casa.bin").then(r => r.arrayBuffer()), trae("luz.jpg"), trae("piso.jpg"), ...nom.map(n => trae(`tex/${n}.jpg`))]);
  nom.forEach((n, i) => tx[n] = textura(im[i])); tx.vista.wrapS = tx.vista.wrapT = T.ClampToEdgeWrapping; tx.vista.needsUpdate = true; const MAT = cab.mat; // color, aspereza, metal, textura, fuerza del reflejo
  tx.piso = textura(ipiso); const luz = textura(iluz); luz.channel = 1; luz.anisotropy = 1; luz.generateMipmaps = false; luz.minFilter = T.LinearFilter; luz.needsUpdate = true;
  const n = cab.v; let o = 0; const corta = (Tipo, cu) => { const a = new Tipo(bin, o, cu); o += a.byteLength; return a; }; const p16 = corta(Uint16Array, n * 4), nn = corta(Int8Array, n * 4), u = corta(Uint16Array, n * 2), l = corta(Uint16Array, n * 2), idx = corta(Uint16Array, cab.i);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), e = cab.esc / 65535; for (let i = 0; i < n; i++) { pos[i * 3] = p16[i * 4 + 1] * e - 2; pos[i * 3 + 1] = p16[i * 4 + 2] * e - 2; pos[i * 3 + 2] = 2 - p16[i * 4] * e; nor[i * 4] = nn[i * 4 + 1]; nor[i * 4 + 1] = nn[i * 4 + 2]; nor[i * 4 + 2] = -nn[i * 4]; }
  const casa = new T.Group(), mats = [], partes = {};
  for (const [nombre, v0, nv, i0, ni, eu] of cab.partes) {
    for (let i = v0 * 2; i < (v0 + nv) * 2; i++) uv[i] = u[i] * eu / 65535;
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos.subarray(v0 * 3, (v0 + nv) * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(nor.subarray(v0 * 4, (v0 + nv) * 4), 4, true)); g.setAttribute("uv", new T.BufferAttribute(uv.subarray(v0 * 2, (v0 + nv) * 2), 2)); g.setAttribute("uv1", new T.BufferAttribute(l.subarray(v0 * 2, (v0 + nv) * 2), 2, true)); g.setIndex(new T.BufferAttribute(idx.subarray(i0, i0 + ni), 1));
    const [b, zona] = nombre.split("@"), comun = { lightMap: luz, lightMapIntensity: PI * LUZ }; let m;
    if (b === "blanco") m = new T.MeshLambertMaterial({ color: 0xf1f1ef, ...comun });
    else if (b === "luz") m = new T.MeshBasicMaterial({ color: new T.Color(1, .97, .9).multiplyScalar(4.5) });
    else if (b === "rayado") m = new T.MeshBasicMaterial({ map: tx.rayado, color: new T.Color(.62, .62, .62) });
    else if (b === "cristal") { m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .03, transparent: true, opacity: .05, depthWrite: false, envMapIntensity: .8 }); m.premultipliedAlpha = false; }
    else if (b === "vidrio") { m = new T.MeshStandardMaterial({ color: 0xcfe6df, roughness: .02, transparent: true, opacity: .10, depthWrite: false, envMapIntensity: 1 }); m.premultipliedAlpha = false; }
    else { const [c, r, me, tt, f] = MAT[b]; m = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me, map: tt ? tx[tt] : null, envMapIntensity: f, ...comun }); }
    if (m.isMeshStandardMaterial) { const q = ZONAS[zona || "s"], v = a => `vec3(${P3(...a).toArray().map(t => t.toFixed(4)).join(",")})`, x = P3(...q.d), y = P3(...q.h), lo = x.clone().min(y), hi = x.clone().max(y), w = a => `vec3(${a.toArray().map(t => t.toFixed(4)).join(",")})`; m.defines = { ...m.defines, CAJA_D: w(lo), CAJA_H: w(hi), CAJA_C: v(q.c) }; m.userData.zona = zona || "s"; mats.push(m); }
    m.dithering = true; const x = new T.Mesh(g, m); x.name = nombre; const claro = b === "vidrio" || b === "cristal"; x.userData.solido = !claro; x.matrixAutoUpdate = false; if (claro) x.renderOrder = 2; casa.add(x); partes[nombre] = x;
  }
  // lo que se ve por la ventana: un cilindro con las fotos f1, f2 y f6
  { const [A0, A1, E0, E1] = [-1.15, 1.15, -.75, .6], NA = 60, NE = 24, p = [], q = [], ix = []; for (let i = 0; i <= NA; i++) for (let j = 0; j <= NE; j++) { const a = -1.42 + 2.84 * i / NA, e = E0 + (E1 - E0) * j / NE; p.push(...P3(6.5 + 23 * Math.cos(e) * Math.cos(a), 1.7 + 23 * Math.cos(e) * Math.sin(a), 1.45 + 23 * Math.sin(e)).toArray()); q.push((a - A0) / (A1 - A0), j / NE); if (i < NA && j < NE) { const k = i * (NE + 1) + j; ix.push(k, k + 1, k + NE + 1, k + 1, k + NE + 2, k + NE + 1); } }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(q, 2)); g.setIndex(ix); const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: tx.vista, side: T.DoubleSide, color: new T.Color(1.12, 1.12, 1.12) })); m.userData.solido = false; m.matrixAutoUpdate = false; casa.add(m); partes.vista = m; }
  escena.add(casa);
  const pm = new T.PMREMGenerator(pintor), tm = pintor.toneMapping; pintor.toneMapping = T.NoToneMapping; const vm = partes.vista.material.color, v0 = vm.clone(); vm.multiplyScalar(2.6); const vl = partes.luz.material.color, l0 = vl.clone(); vl.multiplyScalar(6); // la ventana y las lámparas brillan más en los reflejos, como en la vida real
  const toma = z => pm.fromScene(escena, 0, .05, 60, { size: 256, position: P3(...z.c) }).texture;
  for (let vez = 0; vez < 2; vez++) { const t = { s: toma(ZONAS.s), c: toma(ZONAS.c), b: toma(ZONAS.b) }; for (const m of mats) { m.envMap = t[m.userData.zona]; m.needsUpdate = true; } } // la segunda vuelta ya trae los reflejos
  pintor.toneMapping = tm; vm.copy(v0); vl.copy(l0);
  return { casa, partes };
}
