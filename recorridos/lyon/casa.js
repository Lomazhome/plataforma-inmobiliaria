// La casa en 3D: forma, materiales, luz ya calculada (luz.jpg) y reflejos. No usa luces en vivo, para que corra bien en celular.
import * as T from "three";
const P3 = (x, y, z) => new T.Vector3(y, z, -x), PI = Math.PI, LUZ = 1.6;
const ZONA = { // cajas para que cada reflejo respete el tamaño de su cuarto: d y h esquinas, c desde dónde se mira
  s: { d: [0, 0, 0], h: [7.88, 2.8, 2.33], c: [5.9, 1.75, 1.35] }, k: { d: [2.5, 0, 0], h: [7.88, 2.8, 2.2], c: [3.75, 1.75, 1.3] }, b: { d: [3.616, 2.95, 0], h: [4.8, 5.47, 2.15], c: [4.0, 3.85, 1.35] },
  p: { d: [5.494, 2.95, 0], h: [7.88, 5.5, 2.31], c: [6.7, 4.2, 1.25] }, q: { d: [1.21, 2.95, 0], h: [3.4, 5.5, 2.3], c: [2.7, 4.4, 1.25] }, r: { d: [.53, 1.2, 0], h: [1.9, 2.8, 2.3], c: [1.05, 1.9, 1.3] } };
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
  const nom = ["roble", "liston", "marmola", "marmolb", "pisococ", "bano", "calacata", "persiana", "vista"]; const [cab, bin, iluz, ipiso, ...im] = await Promise.all([fetch("casa.json").then(r => r.json()), fetch("casa.bin").then(r => r.arrayBuffer()), trae("luz.jpg"), trae("piso.jpg"), ...nom.map(n => trae(`tex/${n}.jpg`))]);
  nom.forEach((n, i) => tx[n] = textura(im[i])); tx.piso = textura(ipiso); const luz = textura(iluz); luz.channel = 1; luz.anisotropy = 1; luz.generateMipmaps = false; luz.minFilter = T.LinearFilter; luz.needsUpdate = true;
  const n = cab.v; let o = 0; const corta = (Tipo, cu) => { const a = new Tipo(bin, o, cu); o += a.byteLength; return a; }; const p16 = corta(Uint16Array, n * 4), nn = corta(Int8Array, n * 4), u = corta(Uint16Array, n * 2), l = corta(Uint16Array, n * 2), idx = corta(Uint16Array, cab.i);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), e = cab.esc / 65535; for (let i = 0; i < n; i++) { pos[i * 3] = p16[i * 4 + 1] * e - 2; pos[i * 3 + 1] = p16[i * 4 + 2] * e - 2; pos[i * 3 + 2] = 2 - p16[i * 4] * e; nor[i * 4] = nn[i * 4 + 1]; nor[i * 4 + 1] = nn[i * 4 + 2]; nor[i * 4 + 2] = -nn[i * 4]; }
  const blanca = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blanca.colorSpace = T.SRGBColorSpace; blanca.needsUpdate = true;
  const casa = new T.Group(), mats = [], partes = {}, cambio = []; let vidrio, espejo;
  for (const [nombre, v0, nv, i0, ni, eu] of cab.partes) {
    for (let i = v0 * 2; i < (v0 + nv) * 2; i++) uv[i] = u[i] * eu / 65535;
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos.subarray(v0 * 3, (v0 + nv) * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(nor.subarray(v0 * 4, (v0 + nv) * 4), 4, true)); g.setAttribute("uv", new T.BufferAttribute(uv.subarray(v0 * 2, (v0 + nv) * 2), 2)); g.setAttribute("uv1", new T.BufferAttribute(l.subarray(v0 * 2, (v0 + nv) * 2), 2, true)); g.setIndex(new T.BufferAttribute(idx.subarray(i0, i0 + ni), 1));
    const [b, zona] = nombre.split("@"), comun = { lightMap: luz, lightMapIntensity: PI * LUZ }; let m;
    const [c, r, me, tt, f] = cab.mat[b];
    if (b === "blanco" || b === "verde" || b === "nicho") m = new T.MeshBasicMaterial({ color: c, map: blanca, ...comun }); // mate: solo recibe la luz calculada
    else if (/^luz|calida|ambar/.test(b)) m = new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(b === "ambar" ? 1.3 : b === "calida" ? 3 : 4.5) });
    else if (b === "espejo") m = new T.MeshBasicMaterial({ color: 0xc9cfd0 });
    else if (b === "vidrio" || b === "cristal") { m = new T.MeshStandardMaterial({ color: c, roughness: r, transparent: true, opacity: b === "vidrio" ? .1 : .035, depthWrite: false, envMapIntensity: 1 }); }
    else if (b === "cantovidrio") m = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .75 });
    else m = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me, map: tt ? tx[tt] : blanca, envMapIntensity: f, ...comun });
    if (m.isMeshStandardMaterial) {
      const q = ZONA[zona || "s"], x = P3(...q.d), y = P3(...q.h); m.defines = { ...m.defines, CAJA: "" }; m.userData = { zona: zona || "s", caja: { cajaD: { value: x.clone().min(y) }, cajaH: { value: x.clone().max(y) }, cajaC: { value: P3(...q.c) } } }; m.onBeforeCompile = conCaja; mats.push(m);
    }
    m.dithering = true; const x = new T.Mesh(g, m); x.name = nombre; if (m.isMeshStandardMaterial) cambio.push([x, m, m.transparent ? new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .06, depthWrite: false }) : new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1 - .45 * me), map: m.map, ...comun })]); x.userData.solido = !/vidrio$/.test(b); x.matrixAutoUpdate = false; if (/vidrio$|cristal/.test(b)) x.renderOrder = 2; if (b === "espejo") espejo = x; casa.add(x); partes[nombre] = x;
  }
  escena.add(casa); const sencilla = si => { for (const [x, m, b] of cambio) x.material = si ? b : m; }; // versión sin brillos: con ella se toman los reflejos y se dibuja el espejo
  // lo que se ve por las ventanas: panorámica armada con el video, muy lejos
  const na = 48, ne = 24, vp = [], vu = [], vi = []; for (let i = 0; i <= na; i++) for (let j = 0; j <= ne; j++) { const a = -1.25 + 2.5 * i / na, q = -.8 + 1.35 * j / ne; vp.push(...P3(6.9 + 44 * Math.cos(q) * Math.cos(a), 2.4 + 44 * Math.cos(q) * Math.sin(a), 1.5 + 44 * Math.sin(q)).toArray()); vu.push(i / na, j / ne); if (i < na && j < ne) { const k = i * (ne + 1) + j; vi.push(k, k + 1, k + ne + 1, k + 1, k + ne + 2, k + ne + 1); } }
  const vg = new T.BufferGeometry(); vg.setAttribute("position", new T.Float32BufferAttribute(vp, 3)); vg.setAttribute("uv", new T.Float32BufferAttribute(vu, 2)); vg.setIndex(vi); tx.vista.wrapS = tx.vista.wrapT = T.ClampToEdgeWrapping; tx.vista.needsUpdate = true;
  const afuera = new T.Mesh(vg, new T.MeshBasicMaterial({ map: tx.vista, side: T.DoubleSide, color: new T.Color(1.12, 1.12, 1.12) })); afuera.matrixAutoUpdate = false; escena.add(afuera);
  const pm = new T.PMREMGenerator(pintor), tm = pintor.toneMapping; pintor.toneMapping = T.NoToneMapping; const vm = afuera.material.color, v0 = vm.clone(); vm.multiplyScalar(3.6); const vl = ["luz", "luzfria"].map(n => partes[n].material.color); vl.forEach(c => c.multiplyScalar(5)); // la ventana y las lámparas brillan más en los reflejos, como en la vida real
  sencilla(true); for (const z of Object.keys(ZONA)) { const t = pm.fromScene(escena, 0, .05, 80, { size: 256, position: P3(...ZONA[z].c) }).texture; for (const m of mats) if (m.userData.zona === z) m.envMap = t; await respiro(); } sencilla(false);
  pintor.toneMapping = tm; vm.copy(v0); vl.forEach(c => c.multiplyScalar(.2));
  // espejo del baño: se vuelve a dibujar el cuarto desde el otro lado, solo cuando se ve
  const rt = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, samples: ligero ? 0 : 2 }), cm = new T.PerspectiveCamera(), X = -4.794, me = new T.ShaderMaterial({ uniforms: { t: { value: rt.texture }, mv: { value: new T.Matrix4() } }, vertexShader: "uniform mat4 mv;varying vec4 q;void main(){q=mv*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform sampler2D t;varying vec4 q;void main(){gl_FragColor=vec4(texture2DProj(t,q).rgb*vec3(.93,.95,.94)+.006,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
  espejo.material = me; const fr = new T.Frustum(), mm = new T.Matrix4(), caja = new T.Box3().setFromObject(espejo), S = new T.Matrix4().makeTranslation(0, 0, 2 * X).multiply(new T.Matrix4().makeScale(1, 1, -1)), des = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const plano = new T.Plane(), pl4 = new T.Vector4(), qv = new T.Vector4();
  function reflejar(cam) {
    cam.updateMatrixWorld(); if (cam.position.y > 2.2 || cam.position.x < 2.1 || cam.position.z < X + .02 || cam.position.z > -2.9) return; fr.setFromProjectionMatrix(mm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!fr.intersectsBox(caja)) return;
    const w = Math.max(8, Math.round(gl.drawingBufferWidth * (ligero ? .5 : .75))), h = Math.max(8, Math.round(gl.drawingBufferHeight * (ligero ? .5 : .75))); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    // cámara reflejada: se voltea también en horizontal para no invertir las caras
    cm.matrixAutoUpdate = false; cm.matrixWorldAutoUpdate = false; const flip = new T.Matrix4().makeScale(-1, 1, 1); cm.matrixWorld.copy(S).multiply(cam.matrixWorld).multiply(flip); cm.matrixWorldInverse.copy(cm.matrixWorld).invert(); cm.projectionMatrix.copy(flip).multiply(cam.projectionMatrix).multiply(flip);
    plano.setFromNormalAndCoplanarPoint(new T.Vector3(0, 0, 1), new T.Vector3(0, 0, X + .004)).applyMatrix4(cm.matrixWorldInverse); pl4.set(plano.normal.x, plano.normal.y, plano.normal.z, plano.constant); const p = cm.projectionMatrix.elements;
    qv.set((Math.sign(pl4.x) + p[8]) / p[0], (Math.sign(pl4.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); pl4.multiplyScalar(2 / pl4.dot(qv)); p[2] = pl4.x; p[6] = pl4.y; p[10] = pl4.z + 1; p[14] = pl4.w; cm.projectionMatrixInverse.copy(cm.projectionMatrix).invert();
    me.uniforms.mv.value.copy(des).multiply(cm.projectionMatrix).multiply(cm.matrixWorldInverse); const antes = pintor.getRenderTarget(), t = pintor.toneMapping; espejo.visible = false; sencilla(true); pintor.toneMapping = T.NoToneMapping; pintor.setRenderTarget(rt); pintor.render(escena, cm); pintor.setRenderTarget(antes); pintor.toneMapping = t; sencilla(false); espejo.visible = true;
  }
  return { casa, partes, reflejar, afuera };
}
