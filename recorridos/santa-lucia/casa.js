// La casa en 3D: forma, materiales, luz ya calculada (luz.jpg) y reflejos. No usa luces en vivo, para que corra bien en celular.
import * as T from "three";
const P3 = (x, y, z) => new T.Vector3(y, z, -x), PI = Math.PI, LUZ = 1.6;
const ZONA = { // cajas para que cada reflejo respete el tamaño de su cuarto: d y h esquinas, c desde dónde se mira
  s: { d: [0, 3.92, 0], h: [6.966, 6.015, 2.285], c: [3.4, 5.2, 1.3] }, a: { d: [1.862, 0, 0], h: [4.523, 2.455, 2.285], c: [3.2, 1.25, 1.3] },
  b: { d: [1.27, 2.553, 0], h: [3.68, 3.857, 2.285], c: [3.0, 3.3, 1.4] }, d: { d: [4.63, 1.405, 0], h: [7.028, 3.718, 2.285], c: [6.1, 2.6, 1.3] } };
const AFUERA = new Set("fachada fachada2 muro cesped terraza bordillo grava concreto negrof rojo hoja hoja2 hoja3 lonaz".split(" ")), CLARO = 1.12;
// reflejos que respetan el tamaño del cuarto, y sin sumar otra vez la luz del ambiente
// Cada cuarto tiene su foto en redondo (cubo) y el sombreador la lee borrosa según la aspereza. No se usa el PMREM de three: en Windows congelaba la página varios minutos.
const C = T.ShaderChunk, LADO = 256;
const REFLEJO = `{
	vec3 rv = reflect( - geometryViewDir, geometryNormal ); float ra = material.roughness;
	rv = inverseTransformDirection( normalize( mix( rv, geometryNormal, pow4( ra ) ) ), viewMatrix );
	vec3 pw = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz, qm = max( ( cajaH - pw ) / rv, ( cajaD - pw ) / rv );
	rv = normalize( pw + rv * max( 0.0, min( min( qm.x, qm.y ), qm.z ) ) - cajaC );
	float mi = ra >= .8 ? ( 1. - ra ) * 5. - 2. : ra >= .4 ? ( .8 - ra ) * 7.5 - 1. : ra >= .305 ? ( .4 - ra ) * 10.53 + 2. : ra >= .21 ? ( .305 - ra ) * 10.53 + 3. : - 2. * log2( 1.16 * max( ra, .01 ) );
	float lo = clamp( 7.5 - mi, 0., 6. ), pa = exp2( lo ) / 256.; vec3 ta = normalize( cross( rv, abs( rv.y ) < .9 ? vec3( 0., 1., 0. ) : vec3( 1., 0., 0. ) ) ) * pa, ba = cross( rv, ta );
	radiance += cajaF * .25 * ( textureLod( cajaM, rv + ta, lo ).rgb + textureLod( cajaM, rv - ta, lo ).rgb + textureLod( cajaM, rv + ba, lo ).rgb + textureLod( cajaM, rv - ba, lo ).rgb );
}`;
function conReflejo(sh) { Object.assign(sh.uniforms, this.userData.caja); sh.fragmentShader = "uniform samplerCube cajaM; uniform vec3 cajaD, cajaH, cajaC; uniform float cajaF;\n" + sh.fragmentShader.replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n" + REFLEJO); }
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
  const nom = ["piso", "madera", "ladrillo", "enchape", "baldosa", "ducha", "muro", "cesped", "terraza"]; const [cab, bin, iluz, ...im] = await Promise.all([fetch("casa.json").then(r => r.json()), fetch("casa.bin").then(r => r.arrayBuffer()), trae("luz.jpg"), ...nom.map(n => trae(`tex/${n}.jpg`))]);
  nom.forEach((n, i) => tx[n] = textura(im[i])); const luz = textura(iluz); luz.channel = 1; luz.anisotropy = 1; luz.generateMipmaps = false; luz.minFilter = T.LinearFilter; luz.needsUpdate = true;
  const n = cab.v; let o = 0; const corta = (Tipo, cu) => { const a = new Tipo(bin, o, cu); o += a.byteLength; return a; }; const p16 = corta(Uint16Array, n * 4), nn = corta(Int8Array, n * 4), u = corta(Uint16Array, n * 2), l = corta(Uint16Array, n * 2), idx = corta(Uint16Array, cab.i);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), e = cab.esc / 65535; for (let i = 0; i < n; i++) { pos[i * 3] = p16[i * 4 + 1] * e - 16; pos[i * 3 + 1] = p16[i * 4 + 2] * e - 16; pos[i * 3 + 2] = 16 - p16[i * 4] * e; nor[i * 4] = nn[i * 4 + 1]; nor[i * 4 + 1] = nn[i * 4 + 2]; nor[i * 4 + 2] = -nn[i * 4]; }
  const casa = new T.Group(), mats = [], partes = {}; let vidrio, espejo;
  for (const [nombre, v0, nv, i0, ni, eu] of cab.partes) {
    for (let i = v0 * 2; i < (v0 + nv) * 2; i++) uv[i] = u[i] * eu / 65535;
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos.subarray(v0 * 3, (v0 + nv) * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(nor.subarray(v0 * 4, (v0 + nv) * 4), 4, true)); g.setAttribute("uv", new T.BufferAttribute(uv.subarray(v0 * 2, (v0 + nv) * 2), 2)); g.setAttribute("uv1", new T.BufferAttribute(l.subarray(v0 * 2, (v0 + nv) * 2), 2, true)); g.setIndex(new T.BufferAttribute(idx.subarray(i0, i0 + ni), 1));
    const [b, zona] = nombre.split("@"), comun = { lightMap: luz, lightMapIntensity: PI * LUZ }; let m;
    const [c, r, me, tt, f] = cab.mat[b];
    if (b === "blanco") m = new T.MeshLambertMaterial({ color: c, ...comun });
    else if (AFUERA.has(b)) { m = new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(CLARO), map: tt ? tx[tt] : null, side: /^hoja/.test(b) ? T.DoubleSide : T.FrontSide }); if (b === "lonaz") { m.transparent = true; m.opacity = .5; m.depthWrite = false; } }
    else if (b === "espejo") m = new T.MeshBasicMaterial({ color: 0xc9cfd0 });
    else if (b === "vidrio" || b === "cristal") { m = new T.MeshStandardMaterial({ color: c, roughness: r, transparent: true, opacity: b === "vidrio" ? .1 : .035, depthWrite: false}); }
    else if (b === "cantovidrio") m = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .75 });
    else m = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: me, map: tt ? tx[tt] : null, ...comun });
    if (m.isMeshStandardMaterial) { // la misma receta para todos los cuartos: solo cambian los valores, así hay menos que compilar
      const q = ZONA[zona || "s"], x = P3(...q.d), y = P3(...q.h), vid = b === "vidrio" || b === "cristal"; m.userData.zona = zona || "s"; mats.push(m);
      m.userData.caja = { cajaM: { value: null }, cajaD: { value: x.clone().min(y) }, cajaH: { value: x.clone().max(y) }, cajaC: { value: P3(...q.c) }, cajaF: { value: vid ? 1 : f } }; m.onBeforeCompile = conReflejo;
    }
    m.dithering = true; const x = new T.Mesh(g, m); x.name = nombre; x.userData.solido = !/vidrio$/.test(b) && !AFUERA.has(b); x.userData.afuera = AFUERA.has(b); x.matrixAutoUpdate = false; if (/vidrio$|cristal/.test(b)) x.renderOrder = 2; if (b === "lonaz") x.renderOrder = 1; if (b === "espejo") espejo = x; casa.add(x); partes[nombre] = x;
  }
  escena.add(casa);
  const afuera = casa.children.filter(o => o.userData.afuera);
  for (const o of afuera) o.material.color.multiplyScalar(2.6); // la ventana brilla más en los reflejos, como en la vida real
  let viejos = []; for (let vez = 0; vez < 2; vez++) { // la segunda vuelta ya trae los reflejos
    const rs = {}; for (const z in ZONA) { rs[z] = new T.WebGLCubeRenderTarget(LADO, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }); const cc = new T.CubeCamera(.05, 60, rs[z]); cc.position.copy(P3(...ZONA[z].c)); cc.update(pintor, escena); }
    for (const m of mats) m.userData.caja.cajaM.value = rs[m.userData.zona].texture; viejos.forEach(r => r.dispose()); viejos = Object.values(rs);
  }
  for (const o of afuera) o.material.color.multiplyScalar(1 / 2.6);
  // espejo del baño: se vuelve a dibujar el cuarto desde el otro lado, solo cuando se ve
  const rt = new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, samples: ligero ? 0 : 2 }), cm = new T.PerspectiveCamera(), X = 2.573, me = new T.ShaderMaterial({ uniforms: { t: { value: rt.texture }, mv: { value: new T.Matrix4() } }, vertexShader: "uniform mat4 mv;varying vec4 q;void main(){q=mv*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform sampler2D t;varying vec4 q;void main(){gl_FragColor=vec4(texture2DProj(t,q).rgb*vec3(.93,.95,.94)+.006,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
  espejo.material = me; const fr = new T.Frustum(), mm = new T.Matrix4(), caja = new T.Box3().setFromObject(espejo), S = new T.Matrix4().makeTranslation(2 * X, 0, 0).multiply(new T.Matrix4().makeScale(-1, 1, 1)), des = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const plano = new T.Plane(), pl4 = new T.Vector4(), qv = new T.Vector4();
  function reflejar(cam) {
    cam.updateMatrixWorld(); const x = -cam.position.z, y = cam.position.x; if (cam.position.y > 2.2 || y < X + .02 || x < 2.2 || (y < 3 && x > 3.72) || (x < 3.7 && y > 3.86)) return; // solo si el espejo se alcanza a ver
    fr.setFromProjectionMatrix(mm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!fr.intersectsBox(caja)) return;
    const w = Math.max(8, Math.round(gl.drawingBufferWidth * (ligero ? .5 : .75))), h = Math.max(8, Math.round(gl.drawingBufferHeight * (ligero ? .5 : .75))); if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    // cámara reflejada: se voltea también en horizontal para no invertir las caras
    cm.matrixAutoUpdate = false; cm.matrixWorldAutoUpdate = false; const flip = new T.Matrix4().makeScale(-1, 1, 1); cm.matrixWorld.copy(S).multiply(cam.matrixWorld).multiply(flip); cm.matrixWorldInverse.copy(cm.matrixWorld).invert(); cm.projectionMatrix.copy(flip).multiply(cam.projectionMatrix).multiply(flip);
    plano.setFromNormalAndCoplanarPoint(new T.Vector3(1, 0, 0), new T.Vector3(X + .004, 0, 0)).applyMatrix4(cm.matrixWorldInverse); pl4.set(plano.normal.x, plano.normal.y, plano.normal.z, plano.constant); const p = cm.projectionMatrix.elements;
    qv.set((Math.sign(pl4.x) + p[8]) / p[0], (Math.sign(pl4.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); pl4.multiplyScalar(2 / pl4.dot(qv)); p[2] = pl4.x; p[6] = pl4.y; p[10] = pl4.z + 1; p[14] = pl4.w; cm.projectionMatrixInverse.copy(cm.projectionMatrix).invert();
    me.uniforms.mv.value.copy(des).multiply(cm.projectionMatrix).multiply(cm.matrixWorldInverse); const antes = pintor.getRenderTarget(), t = pintor.toneMapping; espejo.visible = false; pintor.toneMapping = T.NoToneMapping; pintor.setRenderTarget(rt); pintor.render(escena, cm); pintor.setRenderTarget(antes); pintor.toneMapping = t; espejo.visible = true;
  }
  return { casa, partes, reflejar, afuera };
}
