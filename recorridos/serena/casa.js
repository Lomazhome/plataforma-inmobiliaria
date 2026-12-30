// La casa en 3D: forma, materiales, luz ya calculada (luz.jpg) y reflejos. No usa luces en vivo, para que corra bien en celular.
import * as T from "three";
const P3 = (x, y, z) => new T.Vector3(y, z, -x), PI = Math.PI, LUZ = 1.6;
const ZONA = { // cajas para que cada reflejo respete el tamaño de su cuarto: d y h esquinas, c desde dónde se mira
  s: { d: [0, 0, 0], h: [6.22, 5.65, 2.52], c: [3.4, 2.4, 1.35] }, r: { d: [.30, -1.55, 0], h: [1.60, 0, 2.52], c: [1.25, -.6, 1.4] }, g: { d: [.45, 4.10, 0], h: [2.05, 5.06, 2.52], c: [1.4, 4.6, 1.4] },
  a: { d: [.066, 5.20, 0], h: [3.084, 8.17, 2.52], c: [1.6, 6.3, 1.4] }, b: { d: [-1.15, 4.32, 0], h: [-.04, 6.40, 2.52], c: [-.5, 5.6, 1.4] }, v: { d: [-1.40, 6.55, 0], h: [.066, 8.10, 2.52], c: [-.6, 7.33, 1.4] } };
const AFUERA = new Set("persiana claridad flores sinfotos jardin cerca cielo cesped terraza concreto fachada fachada2".split(" ")), CLARO = 1.12;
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
// el tamaño de cada cuarto va como dato y no como código: así todos los materiales comparten el mismo programa y el recorrido abre rápido, sobre todo en Windows
function conCaja(s) { Object.assign(s.uniforms, this.userData.caja); }
const respiro = () => new Promise(r => setTimeout(r)); // deja pintar la barra de carga entre un cálculo y otro
const trae = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
export async function hacerCasa(pintor, escena, ligero) {
  const ani = Math.min(8, pintor.capabilities.getMaxAnisotropy()), gl = pintor.getContext(), tx = {};
  const textura = (img, srgb = true) => { // algunos equipos fallan al subir la imagen: se intenta otra vez con una copia
    let t = new T.Texture(img); const arma = () => { t.needsUpdate = true; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = ani; t.wrapS = t.wrapT = T.RepeatWrapping; pintor.initTexture(t); }; arma();
    if (gl.getError() !== gl.NO_ERROR) { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); t.dispose(); t = new T.CanvasTexture(c); arma(); if (gl.getError() !== gl.NO_ERROR) throw Error("sin textura"); } return t;
  };
  const nom = ["piso", "madera", "puerta", "granito", "enchape", "ducha", "oscura", "tela", "colcha", "persiana", "flores", "sinfotos", "jardin", "cerca", "cesped"]; const [cab, bin, iluz, ...im] = await Promise.all([fetch("casa.json").then(r => r.json()), fetch("casa.bin").then(r => r.arrayBuffer()), trae("luz.jpg"), ...nom.map(n => trae(`tex/${n}.jpg`))]);
  nom.forEach((n, i) => tx[n] = textura(im[i])); const luz = textura(iluz); luz.channel = 1; luz.anisotropy = 1; luz.generateMipmaps = false; luz.minFilter = T.LinearFilter; luz.needsUpdate = true;
  const n = cab.v; let o = 0; const corta = (Tipo, cu) => { const a = new Tipo(bin, o, cu); o += a.byteLength; return a; }; const p16 = corta(Uint16Array, n * 4), nn = corta(Int8Array, n * 4), u = corta(Uint16Array, n * 2), l = corta(Uint16Array, n * 2), idx = corta(Uint16Array, cab.i);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), e = cab.esc / 65535; for (let i = 0; i < n; i++) { pos[i * 3] = p16[i * 4 + 1] * e - 16; pos[i * 3 + 1] = p16[i * 4 + 2] * e - 16; pos[i * 3 + 2] = 16 - p16[i * 4] * e; nor[i * 4] = nn[i * 4 + 1]; nor[i * 4 + 1] = nn[i * 4 + 2]; nor[i * 4 + 2] = -nn[i * 4]; }
  const blanca = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blanca.colorSpace = T.SRGBColorSpace; blanca.needsUpdate = true;
  const casa = new T.Group(), mats = [], partes = {}, cambio = []; const espejos = [];
  for (const [nombre, v0, nv, i0, ni, eu] of cab.partes) {
    for (let i = v0 * 2; i < (v0 + nv) * 2; i++) uv[i] = u[i] * eu / 65535;
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos.subarray(v0 * 3, (v0 + nv) * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(nor.subarray(v0 * 4, (v0 + nv) * 4), 4, true)); g.setAttribute("uv", new T.BufferAttribute(uv.subarray(v0 * 2, (v0 + nv) * 2), 2)); g.setAttribute("uv1", new T.BufferAttribute(l.subarray(v0 * 2, (v0 + nv) * 2), 2, true)); g.setIndex(new T.BufferAttribute(idx.subarray(i0, i0 + ni), 1));
    const [b, zona] = nombre.split("@"), comun = { lightMap: luz, lightMapIntensity: PI * LUZ }; let m;
    const [c, r, me, tt, f] = cab.mat[b];
    if (b === "blanco") m = new T.MeshBasicMaterial({ color: c, map: blanca, ...comun }); // mate: solo recibe la luz calculada
    else if (AFUERA.has(b)) { m = new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(CLARO), map: tt ? tx[tt] : blanca, side: T.FrontSide }); }
    else if (/^espejo/.test(b)) m = new T.MeshBasicMaterial({ color: 0xc9cfd0 });
    else if (b === "vidrio" || b === "cristal") { m = new T.MeshStandardMaterial({ color: c, roughness: r, transparent: true, opacity: b === "vidrio" ? .1 : .035, depthWrite: false, envMapIntensity: 1 }); }
    else if (b === "cantovidrio") m = new T.MeshBasicMaterial({ color: c, transparent: true, map: blanca, opacity: .45 });
    else m = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me, map: tt ? tx[tt] : blanca, envMapIntensity: f, ...comun });
    if (m.isMeshStandardMaterial) {
      const q = ZONA[zona || "s"], x = P3(...q.d), y = P3(...q.h); m.defines = { ...m.defines, CAJA: "" }; m.userData = { zona: zona || "s", caja: { cajaD: { value: x.clone().min(y) }, cajaH: { value: x.clone().max(y) }, cajaC: { value: P3(...q.c) } } }; m.onBeforeCompile = conCaja; mats.push(m);
    }
    m.dithering = true; const x = new T.Mesh(g, m); x.name = nombre; if (m.isMeshStandardMaterial) cambio.push([x, m, m.transparent ? new T.MeshBasicMaterial({ color: c, map: blanca, transparent: true, opacity: .06, depthWrite: false }) : new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1 - .45 * me), map: m.map, ...comun })]); x.userData.solido = !/vidrio$/.test(b) && !AFUERA.has(b); x.userData.afuera = AFUERA.has(b); x.matrixAutoUpdate = false; if (/vidrio$|cristal/.test(b)) x.renderOrder = 2; if (/^espejo/.test(b)) espejos.push(x); casa.add(x); partes[nombre] = x;
  }
  escena.add(casa); const sencilla = si => { for (const [x, m, b] of cambio) x.material = si ? b : m; }; // versión sin brillos: con ella se toman los reflejos de cada cuarto
  const afuera = casa.children.filter(o => o.userData.afuera);
  const pm = new T.PMREMGenerator(pintor), tm = pintor.toneMapping; pintor.toneMapping = T.NoToneMapping; for (const o of afuera) o.material.color.multiplyScalar(2.6); // la ventana brilla más en los reflejos, como en la vida real
  sencilla(true); for (const z in ZONA) { const t = pm.fromScene(escena, 0, .05, 60, { size: 256, position: P3(...ZONA[z].c) }).texture; for (const m of mats) if (m.userData.zona === z) m.envMap = t; await respiro(); } sencilla(false);
  pintor.toneMapping = tm; for (const o of afuera) o.material.color.multiplyScalar(1 / 2.6);
  // espejos: se vuelve a dibujar la casa desde el otro lado, solo cuando se ven. X: plano, s: hacia dónde miran, ve: desde dónde alcanzan a verse [x0, x1, y0, y1]
  const DATOS = { espejo1: { X: 3.045, s: -1, ve: [.3, 3.02, 3.2, 5.7] }, espejo2: { X: -1.138, s: 1, ve: [-1.1, 1.6, 4.4, 6.9] }, espejo3: { X: .462, s: 1, ve: [.5, 3.0, 4.1, 5.05] } };
  const flip = new T.Matrix4().makeScale(-1, 1, 1), des = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), fr = new T.Frustum(), mm = new T.Matrix4(), cm = new T.PerspectiveCamera(), plano = new T.Plane(), pl4 = new T.Vector4(), qv = new T.Vector4(); cm.matrixAutoUpdate = cm.matrixWorldAutoUpdate = false;
  for (const o of espejos) {
    const d = DATOS[o.name], z = -d.X; d.rt = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, samples: ligero ? 0 : 2 }); d.caja = new T.Box3().setFromObject(o); d.S = new T.Matrix4().makeTranslation(0, 0, 2 * z).multiply(new T.Matrix4().makeScale(1, 1, -1)); d.n = new T.Vector3(0, 0, -d.s); d.p = new T.Vector3(0, 0, z - d.s * .004);
    o.material = new T.ShaderMaterial({ uniforms: { t: { value: d.rt.texture }, mv: { value: new T.Matrix4() } }, vertexShader: "uniform mat4 mv;varying vec4 q;void main(){q=mv*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform sampler2D t;varying vec4 q;void main(){gl_FragColor=vec4(texture2DProj(t,q).rgb*vec3(.93,.95,.94)+.006,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" }); o.userData.d = d;
  }
  { // deja listos desde ya los programas de lo que se ve en el espejo, para que nada se trabe al llegar a los baños
    const antes = pintor.getRenderTarget(), t = pintor.toneMapping, suyos = espejos.map(o => o.material); for (const o of espejos) o.material = partes.blanco.material;
    pintor.toneMapping = T.NoToneMapping; pintor.setRenderTarget(espejos[0].userData.d.rt); const q = pintor.compileAsync(escena, cm); pintor.setRenderTarget(antes); pintor.toneMapping = t; await q; espejos.forEach((o, i) => o.material = suyos[i]);
  }
  function reflejar(cam) {
    cam.updateMatrixWorld(); const x = -cam.position.z, y = cam.position.x; if (cam.position.y > 2.4) return; fr.setFromProjectionMatrix(mm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const w = Math.max(8, Math.round(gl.drawingBufferWidth * (ligero ? .5 : .75))), h = Math.max(8, Math.round(gl.drawingBufferHeight * (ligero ? .5 : .75)));
    for (const o of espejos) {
      const d = o.userData.d, v = d.ve; if (x < v[0] || x > v[1] || y < v[2] || y > v[3] || (x - d.X) * d.s < .02 || !fr.intersectsBox(d.caja)) continue; if (d.rt.width !== w || d.rt.height !== h) d.rt.setSize(w, h);
      cm.matrixWorld.copy(d.S).multiply(cam.matrixWorld).multiply(flip); cm.matrixWorldInverse.copy(cm.matrixWorld).invert(); cm.projectionMatrix.copy(flip).multiply(cam.projectionMatrix).multiply(flip); // cámara reflejada: se voltea también en horizontal para no invertir las caras
      plano.setFromNormalAndCoplanarPoint(d.n, d.p).applyMatrix4(cm.matrixWorldInverse); pl4.set(plano.normal.x, plano.normal.y, plano.normal.z, plano.constant); const p = cm.projectionMatrix.elements;
      qv.set((Math.sign(pl4.x) + p[8]) / p[0], (Math.sign(pl4.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); pl4.multiplyScalar(2 / pl4.dot(qv)); p[2] = pl4.x; p[6] = pl4.y; p[10] = pl4.z + 1; p[14] = pl4.w; cm.projectionMatrixInverse.copy(cm.projectionMatrix).invert();
      o.material.uniforms.mv.value.copy(des).multiply(cm.projectionMatrix).multiply(cm.matrixWorldInverse); const antes = pintor.getRenderTarget(), t = pintor.toneMapping; for (const e of espejos) e.visible = false; pintor.toneMapping = T.NoToneMapping; pintor.setRenderTarget(d.rt); pintor.render(escena, cm); pintor.setRenderTarget(antes); pintor.toneMapping = t; for (const e of espejos) e.visible = true;
    }
  }
  return { casa, partes, reflejar, afuera };
}
