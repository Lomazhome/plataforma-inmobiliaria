// La casa en 3D: forma, materiales, luz ya calculada (luz.jpg) y reflejos. No usa luces en vivo, para que corra bien en celular.
import * as T from "three";
const P3 = (x, y, z) => new T.Vector3(y, z, -x), PI = Math.PI, LUZ = 1.6;
const SALA = { d: [0, 0, 0], h: [6.63, 3.37, 2.33], c: [2.3, 1.25, 1.25] }, BANO = { d: [5.56, 2.47, 0], h: [6.63, 4.04, 2.33], c: [5.93, 2.95, 1.35] };
// reflejos que respetan el tamaño del cuarto, y sin sumar otra vez la luz del ambiente
const C = T.ShaderChunk, k = "envmap_physical_pars_fragment";
C[k] = "#ifdef CAJA\nuniform vec3 cajaD, cajaH, cajaC;\n#endif\n" + C[k].replace("return PI * envMapColor.rgb * envMapIntensity;", "return vec3( 0.0 );").replace("vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );", `#ifdef CAJA
	vec3 pw = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz, qa = ( cajaH - pw ) / reflectVec, qb = ( cajaD - pw ) / reflectVec, qm = max( qa, qb );
	reflectVec = normalize( pw + reflectVec * max( 0.0, min( min( qm.x, qm.y ), qm.z ) ) - cajaC );
	#endif
	vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );`);
// tono: sin aplastar los negros (así se ven los brillos del mesón, la estufa y el salpicadero) y con los blancos suaves
C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace("vec3 CustomToneMapping( vec3 color ) { return color; }", `vec3 CustomToneMapping( vec3 color ) {
	color *= toneMappingExposure; float p = max( color.r, max( color.g, color.b ) ); if ( p < .72 ) return color;
	float n = 1. - .0784 / ( p + .28 - .72 ); return mix( color * n / p, vec3( n ), 1. - 1. / ( .15 * ( p - n ) + 1. ) );
}`);
const MAT = { // color, aspereza, metal, textura, fuerza del reflejo
  piso: [0xffffff, .3, 0, "piso", 1], zocalo: [0xffffff, .45, 0, "piso", .4], laca: [0xf0f3f6, .13, 0, 0, 1], closet: [0xffffff, .55, 0, "closet", .6], puerta: [0xffffff, .5, 0, "puerta", .7], marco: [0xf2ecea, .5, 0, "puerta", .7], mueble: [0xffffff, .5, 0, "mueble", .7],
  granito: [0xffffff, .16, 0, "granito", .6], salpicadero: [0x251b1b, .05, 0, 0, .9], oxido: [0xe6e2de, .3, 0, "oxido", .8], oxidopiso: [0xe6e2de, .36, 0, "oxido", .7], marmol: [0xffffff, .12, 0, "marmol", .9], mosaico: [0xc2bab6, .12, 0, "mosaico", 1], mosaicov: [0xc2bab6, .12, 0, "mosaico", 1],
  loza: [0xf3f3f2, .06, 0, 0, 1.1], plastico: [0xf4f3f0, .4, 0, 0, .6], marfil: [0xe9e2c4, .4, 0, 0, .6], acero: [0xcfcdca, .3, 1, 0, 1.15], cromo: [0xe9eaec, .07, 1, 0, 1.15], poceta: [0xc9cacb, .27, 1, 0, 1.25],
  negro: [0x0e0e0f, .25, 0, 0, .5], negrobr: [0x0c0c0d, .1, 0, 0, 1], estante: [0x161618, .45, 0, 0, .3], ranura: [0x35332f, .6, 0, 0, .3], gola: [0xc4c6c8, .35, .2, 0, 1], gola2: [0x1a1817, .8, 0, 0, .1], estufa: [0x050506, .03, 0, 0, 1.5], cantoestufa: [0x6d7073, .18, .8, 0, 1.2], serigrafia: [0x3a3c3f, .4, 0, 0, .5], vidriohorno: [0x6a6761, .04, .9, 0, 1], visor: [0x3a3b3c, .15, 0, 0, 1], esmerilado: [0x9ea5a6, .45, 0, 0, .8] };
// el tamaño de cada cuarto va como dato y no como código: así todos los materiales comparten el mismo programa de video y el recorrido abre rápido, sobre todo en Windows
function conCaja(s) { Object.assign(s.uniforms, this.userData.caja); }
const respiro = () => new Promise(r => setTimeout(r)); // deja respirar la página entre un cálculo y otro
const trae = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
export async function hacerCasa(pintor, escena, ligero) {
  const ani = Math.min(8, pintor.capabilities.getMaxAnisotropy()), gl = pintor.getContext(), tx = {};
  const textura = (img, srgb = true) => { // algunos equipos fallan al subir la imagen: se intenta otra vez con una copia
    let t = new T.Texture(img); const arma = () => { t.needsUpdate = true; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = ani; t.wrapS = t.wrapT = T.RepeatWrapping; pintor.initTexture(t); }; arma();
    if (gl.getError() !== gl.NO_ERROR) { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); t.dispose(); t = new T.CanvasTexture(c); arma(); if (gl.getError() !== gl.NO_ERROR) throw Error("sin textura"); } return t;
  };
  const nom = ["closet", "puerta", "mueble", "granito", "oxido", "marmol", "mosaico", "ventana"]; const [cab, bin, iluz, ipiso, ...im] = await Promise.all([fetch("casa.json").then(r => r.json()), fetch("casa.bin").then(r => r.arrayBuffer()), trae("luz.jpg"), trae("piso.jpg"), ...nom.map(n => trae(`tex/${n}.jpg`))]);
  nom.forEach((n, i) => tx[n] = textura(im[i])); tx.piso = textura(ipiso); const luz = textura(iluz); luz.channel = 1; luz.anisotropy = 1; luz.generateMipmaps = false; luz.minFilter = T.LinearFilter; luz.needsUpdate = true;
  const n = cab.v; let o = 0; const corta = (Tipo, cu) => { const a = new Tipo(bin, o, cu); o += a.byteLength; return a; }; const p16 = corta(Uint16Array, n * 4), nn = corta(Int8Array, n * 4), u = corta(Uint16Array, n * 2), l = corta(Uint16Array, n * 2), idx = corta(Uint16Array, cab.i);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), e = cab.esc / 65535; for (let i = 0; i < n; i++) { pos[i * 3] = p16[i * 4 + 1] * e - .5; pos[i * 3 + 1] = p16[i * 4 + 2] * e - .5; pos[i * 3 + 2] = .5 - p16[i * 4] * e; nor[i * 4] = nn[i * 4 + 1]; nor[i * 4 + 1] = nn[i * 4 + 2]; nor[i * 4 + 2] = -nn[i * 4]; }
  const blanca = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blanca.colorSpace = T.SRGBColorSpace; blanca.needsUpdate = true; // para que los materiales sin foto usen el mismo programa
  const casa = new T.Group(), mats = [], partes = {}; let vidrio, espejo;
  for (const [nombre, v0, nv, i0, ni, eu] of cab.partes) {
    for (let i = v0 * 2; i < (v0 + nv) * 2; i++) uv[i] = u[i] * eu / 65535;
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos.subarray(v0 * 3, (v0 + nv) * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(nor.subarray(v0 * 4, (v0 + nv) * 4), 4, true)); g.setAttribute("uv", new T.BufferAttribute(uv.subarray(v0 * 2, (v0 + nv) * 2), 2)); g.setAttribute("uv1", new T.BufferAttribute(l.subarray(v0 * 2, (v0 + nv) * 2), 2, true)); g.setIndex(new T.BufferAttribute(idx.subarray(i0, i0 + ni), 1));
    const [b, zona] = nombre.split("@"), comun = { lightMap: luz, lightMapIntensity: PI * LUZ }; let m;
    if (b === "blanco") m = new T.MeshBasicMaterial({ color: 0xf1f1ef, map: blanca, ...comun }); // mate: solo recibe la luz calculada
    else if (b === "luz") m = new T.MeshBasicMaterial({ color: new T.Color(1, .97, .9).multiplyScalar(4.5) });
    else if (b === "ventana") m = new T.MeshBasicMaterial({ map: tx.ventana, color: new T.Color(1.25, 1.25, 1.25) });
    else if (b === "espejo") { m = new T.MeshBasicMaterial({ color: 0xc9cfd0 }); }
    else if (b === "vidrio") { m = new T.MeshStandardMaterial({ color: 0xcfe6df, roughness: .02, transparent: true, opacity: .10, depthWrite: false, envMapIntensity: 1 }); m.premultipliedAlpha = false; }
    else if (b === "cantovidrio") m = new T.MeshBasicMaterial({ color: 0x7fae9f, transparent: true, opacity: .75 });
    else { const [c, r, me, tt, f] = MAT[b]; m = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me, map: tt ? tx[tt] : blanca, envMapIntensity: f, ...comun }); }
    if (m.isMeshStandardMaterial) { const q = zona ? BANO : SALA, x = P3(...q.d), y = P3(...q.h); m.defines = { ...m.defines, CAJA: "" }; m.userData = { zona: zona ? "b" : "s", caja: { cajaD: { value: x.clone().min(y) }, cajaH: { value: x.clone().max(y) }, cajaC: { value: P3(...q.c) } } }; m.onBeforeCompile = conCaja; mats.push(m); }
    m.dithering = true; const x = new T.Mesh(g, m); x.name = nombre; x.userData.solido = !/vidrio/.test(b); x.matrixAutoUpdate = false; if (/vidrio/.test(b)) x.renderOrder = 2; if (b === "espejo") espejo = x; casa.add(x); partes[nombre] = x;
  }
  escena.add(casa);
  const pm = new T.PMREMGenerator(pintor), tm = pintor.toneMapping; pintor.toneMapping = T.NoToneMapping; const vm = partes.ventana.material.color, v0 = vm.clone(); vm.multiplyScalar(4.5); const vl = partes.luz.material.color, l0 = vl.clone(); vl.multiplyScalar(6); // la ventana y las lámparas brillan más en los reflejos, como en la vida real
  const toma = z => { const r = pm.fromScene(escena, 0, .05, 20, { size: 256, position: P3(...z.c) }); return r.texture; };
  const negro = new T.Scene(); negro.background = new T.Color(0); const nada = pm.fromScene(negro, 0, .05, 20, { size: 256 }).texture; for (const m of mats) m.envMap = nada; // empieza sin reflejos, pero ya con el programa definitivo
  for (let vez = 0; vez < 2; vez++) { const s = toma(SALA), b = toma(BANO); for (const m of mats) { m.envMap = m.userData.zona === "b" ? b : s; } await respiro(); } // la segunda vuelta ya trae los reflejos
  pintor.toneMapping = tm; vm.copy(v0); vl.copy(l0);
  // espejo del baño: se vuelve a dibujar el cuarto desde el otro lado, solo cuando se ve
  const rt = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, samples: ligero ? 0 : 2 }), cm = new T.PerspectiveCamera(), X = -6.624, me = new T.ShaderMaterial({ uniforms: { t: { value: rt.texture }, mv: { value: new T.Matrix4() } }, vertexShader: "uniform mat4 mv;varying vec4 q;void main(){q=mv*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform sampler2D t;varying vec4 q;void main(){gl_FragColor=vec4(texture2DProj(t,q).rgb*vec3(.93,.95,.94)+.006,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
  espejo.material = me; const fr = new T.Frustum(), mm = new T.Matrix4(), caja = new T.Box3().setFromObject(espejo), S = new T.Matrix4().makeTranslation(0, 0, 2 * X).multiply(new T.Matrix4().makeScale(1, 1, -1)), des = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const plano = new T.Plane(), pl4 = new T.Vector4(), qv = new T.Vector4();
  function reflejar(cam) {
    cam.updateMatrixWorld(); if (cam.position.y > 2.33 || cam.position.x < 1.2 || cam.position.z > -4.2) return; fr.setFromProjectionMatrix(mm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!fr.intersectsBox(caja)) return;
    const w = Math.max(8, Math.round(gl.drawingBufferWidth * (ligero ? .5 : .75))), h = Math.max(8, Math.round(gl.drawingBufferHeight * (ligero ? .5 : .75))); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    // cámara reflejada: se voltea también en horizontal para no invertir las caras
    cm.matrixAutoUpdate = false; cm.matrixWorldAutoUpdate = false; const flip = new T.Matrix4().makeScale(-1, 1, 1); cm.matrixWorld.copy(S).multiply(cam.matrixWorld).multiply(flip); cm.matrixWorldInverse.copy(cm.matrixWorld).invert(); cm.projectionMatrix.copy(flip).multiply(cam.projectionMatrix).multiply(flip);
    plano.setFromNormalAndCoplanarPoint(new T.Vector3(0, 0, 1), new T.Vector3(0, 0, X + .004)).applyMatrix4(cm.matrixWorldInverse); pl4.set(plano.normal.x, plano.normal.y, plano.normal.z, plano.constant); const p = cm.projectionMatrix.elements;
    qv.set((Math.sign(pl4.x) + p[8]) / p[0], (Math.sign(pl4.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); pl4.multiplyScalar(2 / pl4.dot(qv)); p[2] = pl4.x; p[6] = pl4.y; p[10] = pl4.z + 1; p[14] = pl4.w; cm.projectionMatrixInverse.copy(cm.projectionMatrix).invert();
    me.uniforms.mv.value.copy(des).multiply(cm.projectionMatrix).multiply(cm.matrixWorldInverse); const antes = pintor.getRenderTarget(), t = pintor.toneMapping; espejo.visible = false; pintor.toneMapping = T.NoToneMapping; pintor.setRenderTarget(rt); pintor.render(escena, cm); pintor.setRenderTarget(antes); pintor.toneMapping = t; espejo.visible = true;
  }
  return { casa, partes, reflejar };
}
