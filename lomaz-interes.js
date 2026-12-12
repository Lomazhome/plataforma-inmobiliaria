/* ============================================================
   LoMaz Home — lomaz-interes.js
   Formulario «¿Te interesa este inmueble?» de la ficha de cada inmueble.

   Qué hace: pide nombre completo, correo, teléfono y la autorización de datos; los manda a
   /api/interes-inmueble, que guarda a la persona en Contactos y le avisa al asesor
   responsable. En celular agrega una barra fija «Me interesa» que lleva al formulario.

   Cómo se usa (necesita lomaz-contacto.js cargado antes):
     lhFormularioInteres(elemento, { db: clienteSupabase, propiedad: p, asesor: 'Nombre', precio: '$ 320 millones' });

   El texto de la autorización lo revisó legal. Si cambias una sola palabra, sube la versión
   (VERSION aquí y CONSENT_VERSION en api/interes-inmueble.js): es la prueba de lo que aceptó.
   ============================================================ */
(function () {
  var VERSION = 'ficha-inmueble-v1 · política v5-2026-12-12';
  var POLITICA = '/politica-de-datos.html';
  var AUTORIZACION = 'Autorizo de manera previa, expresa e informada a Salomón Mazabell Torres Barrera (LoMaz Home), Bogotá, a recolectar, almacenar, usar y circular mi nombre, correo y teléfono para atender esta solicitud, asignarme un asesor, coordinar visitas (incluido compartir mi nombre y contacto con el propietario o la administración del inmueble) y contactarme por teléfono, correo o WhatsApp, con proveedores tecnológicos que operan fuera de Colombia. Puedo conocer, actualizar, rectificar y suprimir mis datos, saber cómo se han usado, pedir prueba de esta autorización, revocarla y quejarme ante la SIC: lomazhome@gmail.com o 300 330 0343.';

  var CSS = '\
  .lhi{background:#fff;color:#12233F;border:1px solid rgba(13,27,46,.14);border-top:3px solid #c9a96e;border-radius:18px;padding:24px;font-family:Inter,"DM Sans",system-ui,sans-serif;line-height:1.5;text-align:left;scroll-margin-top:84px}\
  .lhi h2{font-family:"Cormorant Garamond",Georgia,serif;font-size:1.7rem;font-weight:600;line-height:1.15;color:#12233F;margin:0 0 6px}\
  .lhi p{margin:0}\
  .lhi .baja{font-size:.94rem;color:#3A4A66;margin-bottom:16px}\
  .lhi .campo{margin-bottom:12px}\
  .lhi .campo label{display:block;font-size:.85rem;font-weight:500;color:#243550;margin-bottom:5px}\
  .lhi .campo input{width:100%;min-height:48px;padding:11px 13px;border:1px solid #8793A8;border-radius:10px;background:#fff;color:#12233F;font-size:16px;line-height:1.3;font-family:inherit}\
  .lhi .campo input:focus{outline:2px solid #a07840;outline-offset:1px;border-color:#a07840}\
  .lhi [aria-invalid=true]{border-color:#B23B3B!important}\
  .lhi .err{display:none;font-size:.84rem;color:#A32F2F;margin-top:5px}\
  .lhi .err.on{display:block}\
  .lhi .auto{display:flex;gap:11px;align-items:flex-start;margin:16px 0 4px;font-size:.84rem;color:#3A4A66;cursor:pointer}\
  .lhi .auto input{width:22px;height:22px;flex-shrink:0;margin:0;accent-color:#0D1B2E;cursor:pointer}\
  .lhi a{color:#7A5A22;text-decoration:underline;text-underline-offset:2px}\
  .lhi details{font-size:.8rem;color:#3A4A66;margin:0 0 16px 33px}\
  .lhi summary{cursor:pointer;padding:6px 0;color:#7A5A22}\
  .lhi details p{padding:4px 0 2px}\
  .lhi .enviar{display:block;width:100%;min-height:50px;border:0;border-radius:11px;background:#c9a96e;color:#0D1B2E;font-weight:600;font-size:1rem;font-family:inherit;cursor:pointer;transition:background .2s}\
  .lhi .enviar:hover{background:#d8bd88}\
  .lhi .enviar:disabled{opacity:.65;cursor:default}\
  .lhi .trampa{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}\
  .lhi :focus-visible{outline:2px solid #a07840;outline-offset:2px}\
  .lhi [role=status]:focus{outline:none}\
  .lhi-barra{display:none}\
  @media(max-width:920px){\
    .lhi-barra{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;gap:14px;align-items:center;justify-content:space-between;background:#0D1B2E;color:#fff;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));font-family:Inter,"DM Sans",system-ui,sans-serif;transition:transform .25s}\
    .lhi-barra.oculta{transform:translateY(110%);visibility:hidden}\
    .lhi-barra span{font-size:.95rem;font-weight:600;min-width:0}\
    .lhi-barra button{flex-shrink:0;min-height:46px;padding:0 24px;border:0;border-radius:10px;background:#c9a96e;color:#0D1B2E;font-weight:600;font-size:1rem;font-family:inherit;cursor:pointer}\
  }\
  @media(prefers-reduced-motion:reduce){.lhi-barra,.lhi .enviar{transition:none}}';

  function esc(t) { var d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML.replace(/"/g, '&quot;'); }
  function limpio(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

  // Las mismas reglas que validar() en api/interes-inmueble.js
  function revisar(d) {
    var e = {}, dig = d.telefono.replace(/\D/g, '');
    if (!/^[\p{L}\p{M}'’.\-]{2,}( [\p{L}\p{M}'’.\-]+)+$/u.test(d.nombre)) e.nombre = 'Escribe tu nombre y tu apellido.';
    if (!/^[^\s@<>"'&,;]+@[^\s@<>"'&,;]+\.[^\s@<>"'&,;.]{2,}$/.test(d.email)) e.email = 'Revisa tu correo: parece incompleto.';
    var telOk = /^\+?[\d\s().-]+$/.test(d.telefono) && (/^\+(?!57)/.test(d.telefono) ? dig.length >= 8 && dig.length <= 15 : /^(57)?[36]\d{9}$/.test(dig));
    if (!telOk) e.telefono = 'Revisa tu teléfono: debe tener 10 dígitos. Si es de otro país, escríbelo con + y el código del país.';
    if (!d.consent) e.consent = 'Para enviar, autoriza el tratamiento de tus datos.';
    return e;
  }

  function campo(id, etiqueta, extra) {
    return '<div class="campo"><label for="lhi-' + id + '">' + etiqueta + '</label><input id="lhi-' + id + '" name="' + id + '" ' + extra + ' aria-describedby="lhi-e-' + id + '"><p class="err" id="lhi-e-' + id + '"></p></div>';
  }

  window.lhFormularioInteres = function (caja, op) {
    if (!caja || !op || !op.propiedad) return;
    var p = op.propiedad, asesor = limpio(op.asesor);
    if (!document.getElementById('lhi-css')) { var st = document.createElement('style'); st.id = 'lhi-css'; st.textContent = CSS; document.head.appendChild(st); }

    caja.className = 'lhi';
    caja.innerHTML = '<h2>¿Te interesa este inmueble?</h2>' +
      '<p class="baja">Déjanos tus datos y ' + (asesor ? esc(asesor) : 'nuestro equipo') + ' te contacta tan pronto como sea posible.</p>' +
      '<form novalidate>' +
        campo('nombre', 'Nombre completo', 'type="text" autocomplete="name" autocapitalize="words" maxlength="100" required') +
        campo('email', 'Correo electrónico', 'type="email" inputmode="email" autocomplete="email" maxlength="254" required') +
        campo('telefono', 'Teléfono o WhatsApp', 'type="tel" inputmode="tel" autocomplete="tel" maxlength="30" required') +
        '<div class="trampa" aria-hidden="true"><label>No llenes este campo<input name="lh_dejar_vacio" tabindex="-1" autocomplete="off"></label></div>' +
        '<label class="auto"><input type="checkbox" id="lhi-consent" name="consent" required aria-describedby="lhi-e-consent"><span>Autorizo a LoMaz Home a usar mis datos para atender esta solicitud, asignarme un asesor y contactarme por teléfono, correo o WhatsApp, según la autorización completa y la <a href="' + POLITICA + '" target="_blank" rel="noopener">Política de Tratamiento de Datos Personales</a>.</span></label>' +
        '<p class="err" id="lhi-e-consent"></p>' +
        '<details><summary>Ver autorización completa</summary><p>' + esc(AUTORIZACION) + '</p></details>' +
        '<button class="enviar" type="submit">Quiero que me contacten</button>' +
        '<p class="err" id="lhi-e-general" role="alert"></p>' +
      '</form>';

    var f = caja.querySelector('form'), boton = f.querySelector('.enviar');
    function error(id, texto) {
      var e = caja.querySelector('#lhi-e-' + id), i = caja.querySelector('#lhi-' + id);
      if (e) { e.textContent = texto || ''; e.classList.toggle('on', !!texto); }
      if (i) { if (texto) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
    }
    ['nombre', 'email', 'telefono', 'consent'].forEach(function (id) {
      caja.querySelector('#lhi-' + id).addEventListener('input', function () { error(id, ''); });
    });

    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (boton.disabled) return;
      var d = { nombre: limpio(f.elements.nombre.value), email: limpio(f.elements.email.value).toLowerCase(), telefono: limpio(f.elements.telefono.value), consent: f.elements.consent.checked, lh_dejar_vacio: f.elements.lh_dejar_vacio.value };
      var malos = revisar(d), primero = null;
      ['nombre', 'email', 'telefono', 'consent'].forEach(function (id) { error(id, malos[id]); if (malos[id] && !primero) primero = id; });
      error('general', '');
      if (primero) { caja.querySelector('#lhi-' + primero).focus(); return; }

      boton.disabled = true; boton.textContent = 'Enviando…';
      try {
        await window.lhEnviarInteres(op.db, p, d, VERSION);
        barra.remove();
        caja.innerHTML = '<div role="status" tabindex="-1"><h2>Recibimos tus datos, ' + esc(d.nombre.split(' ')[0]) + '.</h2><p class="baja" style="margin:0">' + (asesor ? esc(asesor) : 'Nuestro equipo') + ' te contacta tan pronto como sea posible para hablar de este inmueble.</p></div>';
        caja.firstChild.focus({ preventScroll: true });
        caja.scrollIntoView({ block: 'nearest' });
      } catch (e) {
        boton.disabled = false; boton.textContent = 'Quiero que me contacten';
        var id = e && e.campo;
        if (id && caja.querySelector('#lhi-' + id)) { error(id, e.message); caja.querySelector('#lhi-' + id).focus(); }
        else error('general', (e && e.paraMostrar && e.message) || 'No pudimos enviar tus datos. Inténtalo de nuevo o escríbenos por WhatsApp.');
      }
    });

    // Celular: barra fija que lleva al formulario y se esconde cuando ya está a la vista.
    var barra = document.createElement('div');
    barra.className = 'lhi-barra';
    barra.innerHTML = '<span>' + esc(op.precio || '') + '</span><button type="button">Me interesa</button>';
    barra.querySelector('button').onclick = function () {
      var suave = !matchMedia('(prefers-reduced-motion:reduce)').matches;
      caja.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
      caja.querySelector('#lhi-nombre').focus({ preventScroll: true });
    };
    document.body.appendChild(barra);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (v) { barra.classList.toggle('oculta', v[0].isIntersecting); }).observe(caja);

    // Computador: la columna acompaña el recorrido; si es más alta que la pantalla, se ve su parte final (el botón).
    var lado = caja.closest('.side');
    if (lado) {
      var ajustar = function () { lado.style.top = Math.min(90, window.innerHeight - lado.offsetHeight - 20) + 'px'; };
      ajustar(); window.addEventListener('resize', ajustar);
      if ('ResizeObserver' in window) new ResizeObserver(ajustar).observe(lado);
    }
  };
})();
