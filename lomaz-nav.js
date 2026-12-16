/**
 * LoMaz Home — Universal Navigation System v2
 * Navbar + Chat Widget ARIA compacto + FAB orb
 */
(function() {
'use strict';

const S = `
:root {
  --lm-navy:#0D1B2E; --lm-navy-light:#162540; --hlm-gold:#c9a96e;
  --lm-gold-dark:#a07840; --lm-cream:#f5f0e8; --lm-cream-light:#faf8f4;
  --lm-ink:#1c1917; --lm-ink-soft:#4a4540; --lm-white:#ffffff;
  --lm-serif:'Cormorant Garamond','Georgia',serif;
  --lm-sans:'Inter','Helvetica Neue',sans-serif;
  --lm-tr:0.25s cubic-bezier(0.4,0,0.2,1);
  --lm-sh:0 4px 24px rgba(13,27,46,0.12);
}
/* Hide old navs and ARIA legacy */
#lhNav,#lhOverlay,.nav__overlay,
nav.topnav,nav.nav__primary,nav.legacy-nav,nav.main-nav,nav.top-bar,nav.navbar:not(#lm-nav) { display:none!important; }
#aria-fab,#aria-overlay,#aria-panel { display:none!important; }
/* Hide WhatsApp float */
.wa-float,.whatsapp-float,.float-wa,.wa-btn-float,
a.wa-float,[class*="wa-float"],[class*="whatsapp-float"] {
  display:none!important; visibility:hidden!important;
}
/* Progress bar */
#lm-progress {
  position:fixed; top:0; left:0; height:2px;
  background:linear-gradient(90deg,var(--lm-navy),var(--lm-gold));
  transition:width 0.1s; z-index:99999; pointer-events:none;
}
/* NAV */
#lm-nav {
  position:fixed; top:0; left:0; right:0; z-index:9999;
  font-family:var(--lm-sans); transition:all var(--lm-tr);
}
#lm-nav.lm-scrolled { background:rgba(255,255,255,0.97); backdrop-filter:blur(12px); box-shadow:var(--lm-sh); }
#lm-nav.lm-dark { background:rgba(13,27,46,0.97); backdrop-filter:blur(12px); }
#lm-nav.lm-transparent { background:transparent; }
.lm-nav-inner {
  display:flex; align-items:center; justify-content:space-between;
  padding:0 2rem; height:64px; max-width:1440px; margin:0 auto;
}
.lm-logo {
  text-decoration:none; font-family:var(--lm-serif);
  font-size:1.35rem; color:var(--lm-ink); flex-shrink:0;
}
.lm-logo span { color:var(--lm-gold); font-style:italic; }
#lm-nav.lm-dark .lm-logo { color:var(--lm-white); }
.lm-menu { display:flex; align-items:center; gap:0.25rem; list-style:none; margin:0; padding:0; }
.lm-item { position:relative; } .lm-item::after { content:''; position:absolute; bottom:-8px; left:0; right:0; height:8px; }
.lm-link {
  display:flex; align-items:center; gap:4px; padding:0.5rem 0.75rem;
  font-size:0.9rem; font-weight:500; letter-spacing:0;
  text-decoration:none; color:var(--lm-ink-soft); border-radius:4px;
  transition:color var(--lm-tr); white-space:nowrap; position:relative;
}
.lm-link:hover { color:var(--lm-ink); }
@media (max-width:1180px){ .lm-link { padding:0.5rem 0.5rem; font-size:0.85rem; } .lm-menu { gap:0; } }
.lm-link svg { width:10px; height:10px; opacity:0.5; transition:transform var(--lm-tr); }
.lm-item:hover .lm-link svg { transform:rotate(180deg); opacity:1; }
#lm-nav.lm-dark .lm-link { color:rgba(255,255,255,0.7); }
#lm-nav.lm-dark .lm-link:hover { color:var(--lm-white); }
.lm-link.lm-active { color:var(--lm-ink); }
.lm-link.lm-active::after {
  content:''; position:absolute; bottom:-2px; left:0.75rem; right:0.75rem;
  height:1px; background:var(--lm-gold);
}
.lm-dropdown {
  position:absolute; top:calc(100% + 2px); left:0; min-width:220px;
  background:var(--lm-white); border:1px solid rgba(0,0,0,0.06);
  border-radius:8px; box-shadow:0 12px 40px rgba(0,0,0,0.12);
  padding:0.5rem; opacity:0; visibility:hidden; transform:translateY(-8px);
  transition:opacity 0.2s cubic-bezier(.16,1,.3,1),transform 0.2s cubic-bezier(.16,1,.3,1),visibility 0.2s; pointer-events:none;
}
.lm-item:hover .lm-dropdown {
  opacity:1; visibility:visible; transform:translateY(0); pointer-events:all;
}
.lm-dropdown a {
  display:flex; align-items:center; gap:10px; padding:0.6rem 0.875rem;
  text-decoration:none; color:var(--lm-ink-soft); font-size:0.83rem;
  border-radius:6px; transition:all 0.15s;
}
.lm-dropdown a:hover { background:var(--lm-cream-light); color:var(--lm-ink); }
.dd-icon { font-size:1rem; flex-shrink:0; }
.dd-text { display:flex; flex-direction:column; gap:1px; }
.dd-label { font-weight:500; font-size:0.9rem; }
.dd-sub { font-size:0.8125rem; color:var(--lm-ink-soft); opacity:0.8; }
.lm-nav-right { display:flex; align-items:center; gap:0.75rem; flex-shrink:0; }
.lm-aria-nav-btn {
  display:flex; align-items:center; gap:6px;
  padding:0.35rem 0.875rem 0.35rem 0.6rem;
  background:rgba(255,255,255,0.55); backdrop-filter:blur(14px) saturate(160%); -webkit-backdrop-filter:blur(14px) saturate(160%); color:var(--lm-gold-dark);
  border:1px solid rgba(201,169,110,0.3); border-radius:20px;
  font-size:0.875rem; font-weight:600; letter-spacing:0;
  cursor:pointer; font-family:var(--lm-sans); transition:all var(--lm-tr);
}
.lm-aria-nav-btn:hover { background:rgba(255,255,255,0.75); border-color:rgba(201,169,110,0.55); box-shadow:0 4px 18px rgba(201,169,110,0.18); }
.lm-aria-dot {
  width:5px; height:5px; background:var(--lm-gold); border-radius:50%;
  
}
@keyframes lm-pulse {
  0%,100% { opacity:1; transform:scale(1); }
  50% { opacity:0.7; transform:scale(0.85); }
}
.lm-asesores-btn {
  padding:0.4rem 1rem; border:1px solid var(--lm-ink); border-radius:2px;
  font-size:0.875rem; font-weight:500; letter-spacing:0;
  color:var(--lm-ink); text-decoration:none; transition:background-color var(--lm-tr),color var(--lm-tr);
}
.lm-asesores-btn:hover { background:var(--lm-ink); color:var(--lm-white); }
#lm-nav.lm-dark .lm-asesores-btn { border-color:rgba(255,255,255,0.4); color:var(--lm-white); }
#lm-nav.lm-dark .lm-asesores-btn:hover { background:var(--lm-white); color:var(--lm-navy); }
.lm-hamburger { display:none; flex-direction:column; gap:4px; cursor:pointer; padding:4px; background:none; border:none; }
.lm-hamburger span { display:block; width:22px; height:1.5px; background:var(--lm-ink); }
#lm-nav.lm-dark .lm-hamburger span { background:var(--lm-white); }
/* FAB ORB */
#lm-aria-fab {
  position:fixed; bottom:28px; right:28px; z-index:99990;
  cursor:pointer; display:flex; align-items:center; justify-content:center;
}
.lm-fab-orb { position:relative; width:52px; height:52px; }
.lm-fab-ring {
  position:absolute; inset:-6px; border-radius:50%;
  border:1px solid rgba(201,169,110,0.25);
  animation:lm-frp 3s ease-in-out infinite;
}
.lm-fab-ring-2 {
  position:absolute; inset:-12px; border-radius:50%;
  border:1px solid rgba(201,169,110,0.12);
  animation:lm-frp 3s ease-in-out infinite 0.8s;
}
@keyframes lm-frp {
  0%,100% { opacity:0; transform:scale(0.9); }
  50% { opacity:1; transform:scale(1); }
}
.lm-fab-circle {
  position:relative; width:52px; height:52px; border-radius:50%;
  background:radial-gradient(135deg at 35% 35%,#1e3a5f,#0D1B2E);
  border:1px solid rgba(201,169,110,0.4);
  box-shadow:0 0 0 1px rgba(201,169,110,0.15),0 8px 32px rgba(13,27,46,0.4),0 0 20px rgba(201,169,110,0.12);
  display:flex; align-items:center; justify-content:center;
  transition:all 0.35s cubic-bezier(0.34,1.56,0.64,1);
}
#lm-aria-fab:hover .lm-fab-circle {
  transform:scale(1.08);
  box-shadow:0 0 0 1px rgba(201,169,110,0.3),0 12px 40px rgba(13,27,46,0.5),0 0 30px rgba(201,169,110,0.25);
}
.lm-fab-letter {
  font-family:'Cormorant Garamond','Georgia',serif;
  font-size:1.4rem; font-weight:600; font-style:italic;
  color:var(--lm-gold); text-shadow:0 0 12px rgba(201,169,110,0.5);
  position:relative; z-index:2; line-height:1;
}
.lm-fab-status {
  position:absolute; bottom:2px; right:2px; width:10px; height:10px;
  background:#4ade80; border-radius:50%; border:2px solid white;
  box-shadow:0 0 8px rgba(74,222,128,0.6); animation:lm-pulse 2s infinite; z-index:3;
}
.lm-fab-tooltip {
  position:absolute; bottom:calc(100% + 10px); right:0;
  background:var(--lm-navy); color:var(--lm-white);
  font-family:var(--lm-sans); font-size:0.72rem; font-weight:500;
  padding:0.35rem 0.7rem; border-radius:6px;
  border:1px solid rgba(201,169,110,0.2); white-space:nowrap;
  opacity:0; transform:translateY(4px); transition:all 0.2s; pointer-events:none;
}
.lm-fab-tooltip::after {
  content:''; position:absolute; top:100%; right:18px;
  border:4px solid transparent; border-top-color:var(--lm-navy);
}
#lm-aria-fab:hover .lm-fab-tooltip { opacity:1; transform:translateY(0); }
/* CHAT WIDGET */
#lm-chat-widget {
  position:fixed; bottom:96px; right:28px; width:380px; height:520px;
  z-index:99980; display:flex; flex-direction:column; border-radius:16px;
  overflow:hidden; background:#0c1420; border:1px solid rgba(201,169,110,0.2);
  box-shadow:0 24px 80px rgba(0,0,0,0.4);
  font-family:var(--lm-sans); transform:scale(0.9) translateY(16px);
  transform-origin:bottom right; opacity:0; visibility:hidden;
  transition:all 0.3s cubic-bezier(0.34,1.56,0.64,1); pointer-events:none;
}
#lm-chat-widget.lm-chat-open {
  transform:scale(1) translateY(0); opacity:1; visibility:visible; pointer-events:all;
}
.lm-chat-header {
  display:flex; align-items:center; gap:10px; padding:14px 16px;
  background:linear-gradient(135deg,#0D1B2E,#1a2d4a);
  border-bottom:1px solid rgba(201,169,110,0.15); flex-shrink:0;
}
.lm-chat-avatar {
  width:36px; height:36px; border-radius:50%;
  background:radial-gradient(135deg,#1e3a5f,#0D1B2E);
  border:1px solid rgba(201,169,110,0.5);
  display:flex; align-items:center; justify-content:center;
  font-family:var(--lm-serif); font-style:italic;
  font-size:1rem; color:var(--lm-gold); flex-shrink:0;
}
.lm-chat-info { flex:1; min-width:0; }
.lm-chat-name { font-size:0.88rem; font-weight:600; color:#fff; margin:0; }
.lm-chat-status {
  display:flex; align-items:center; gap:5px;
  font-size:0.68rem; color:rgba(255,255,255,0.5); margin-top:1px;
}
.lm-chat-status-dot {
  width:5px; height:5px; background:#4ade80; border-radius:50%;
  box-shadow:0 0 6px rgba(74,222,128,0.7); animation:lm-pulse 2s infinite;
}
.lm-chat-actions { display:flex; gap:4px; align-items:center; }
.lm-chat-action-btn,.lm-chat-close-btn {
  width:28px; height:28px; background:rgba(255,255,255,0.07);
  border:none; border-radius:6px; color:rgba(255,255,255,0.5);
  cursor:pointer; display:flex; align-items:center; justify-content:center;
  font-size:0.9rem; transition:all 0.15s;
}
.lm-chat-action-btn:hover { background:rgba(255,255,255,0.12); color:#fff; }
.lm-chat-close-btn { font-size:1.1rem; }
.lm-chat-close-btn:hover { background:rgba(220,50,50,0.2); color:#ff6b6b; }
.lm-chat-messages {
  flex:1; overflow-y:auto; padding:16px; display:flex;
  flex-direction:column; gap:12px; background:#0a1019; scroll-behavior:smooth;
}
.lm-chat-messages::-webkit-scrollbar { width:3px; }
.lm-chat-messages::-webkit-scrollbar-thumb { background:rgba(201,169,110,0.3); border-radius:2px; }
.lm-msg { display:flex; gap:8px; align-items:flex-end; animation:lm-mi 0.25s ease-out; }
@keyframes lm-mi { from{opacity:0;transform:translateY(8px);} to{opacity:1;transform:translateY(0);} }
.lm-msg.lm-msg-user { flex-direction:row-reverse; }
.lm-msg-bubble { max-width:82%; padding:10px 13px; border-radius:14px; font-size:0.82rem; line-height:1.55; word-break:break-word; }
.lm-msg-aria .lm-msg-bubble { background:rgba(13,27,46,0.7); border:1px solid rgba(201,169,110,0.12); color:rgba(255,255,255,0.9); border-radius:4px 14px 14px 14px; }
.lm-msg-user .lm-msg-bubble { background:linear-gradient(135deg,#c9a96e,#a07840); color:#0D1B2E; font-weight:500; border-radius:14px 14px 4px 14px; }
.lm-msg-avatar { width:24px; height:24px; border-radius:50%; background:radial-gradient(135deg,#1e3a5f,#0D1B2E); border:1px solid rgba(201,169,110,0.3); display:flex; align-items:center; justify-content:center; font-family:var(--lm-serif); font-style:italic; font-size:0.7rem; color:var(--lm-gold); flex-shrink:0; }
.lm-typing { display:flex; gap:8px; align-items:flex-end; animation:lm-mi 0.25s ease-out; }
.lm-typing-bubble { background:rgba(13,27,46,0.7); border:1px solid rgba(201,169,110,0.12); border-radius:4px 14px 14px 14px; padding:12px 16px; display:flex; gap:4px; align-items:center; }
.lm-typing-dot { width:5px; height:5px; background:rgba(201,169,110,0.6); border-radius:50%; animation:lm-tb 1.2s infinite ease-in-out; }
.lm-typing-dot:nth-child(2){animation-delay:0.15s;} .lm-typing-dot:nth-child(3){animation-delay:0.3s;}
@keyframes lm-tb { 0%,60%,100%{transform:translateY(0);} 30%{transform:translateY(-5px);} }
.lm-chat-welcome { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:1.5rem; gap:12px; }
.lm-chat-welcome-logo { width:52px; height:52px; border-radius:50%; background:radial-gradient(135deg,#1e3a5f,#0D1B2E); border:1px solid rgba(201,169,110,0.4); display:flex; align-items:center; justify-content:center; font-family:var(--lm-serif); font-style:italic; font-size:1.6rem; color:var(--lm-gold); text-shadow:0 0 16px rgba(201,169,110,0.5); box-shadow:0 0 24px rgba(201,169,110,0.12); margin-bottom:4px; }
.lm-chat-welcome h3 { font-family:var(--lm-serif); font-size:1.1rem; font-weight:600; color:#fff; margin:0; }
.lm-chat-welcome p { font-size:0.77rem; color:rgba(255,255,255,0.45); margin:0; line-height:1.5; }
.lm-chat-suggestions { display:flex; flex-direction:column; gap:6px; width:100%; margin-top:4px; }
.lm-suggestion-chip { background:rgba(201,169,110,0.07); border:1px solid rgba(201,169,110,0.18); border-radius:8px; padding:8px 12px; font-size:0.75rem; color:rgba(201,169,110,0.85); cursor:pointer; text-align:left; transition:all 0.15s; font-family:var(--lm-sans); width:100%; }
.lm-suggestion-chip:hover { background:rgba(201,169,110,0.12); border-color:rgba(201,169,110,0.35); color:var(--lm-gold); }
.lm-chat-input-area { padding:12px; background:#0c1420; border-top:1px solid rgba(255,255,255,0.05); flex-shrink:0; }
.lm-chat-input-row { display:flex; align-items:flex-end; gap:8px; background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:8px 10px; transition:border-color 0.2s; }
.lm-chat-input-row:focus-within { border-color:rgba(201,169,110,0.35); box-shadow:0 0 0 3px rgba(201,169,110,0.06); }
.lm-chat-textarea { flex:1; background:none; border:none; outline:none; color:rgba(255,255,255,0.9); font-family:var(--lm-sans); font-size:0.82rem; line-height:1.5; resize:none; max-height:100px; min-height:20px; }
.lm-chat-textarea::placeholder { color:rgba(255,255,255,0.2); }
.lm-chat-send-btn { width:30px; height:30px; background:linear-gradient(135deg,#c9a96e,#a07840); border:none; border-radius:8px; display:flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; transition:all 0.2s; color:var(--lm-navy); }
.lm-chat-send-btn:hover { transform:scale(1.05); }
.lm-chat-send-btn:disabled { opacity:0.4; cursor:not-allowed; transform:none; }
.lm-chat-footer-note { text-align:center; font-size:0.62rem; color:rgba(255,255,255,0.15); margin-top:6px; }
@media (max-width:768px) {
  /* MOVIL: se ocultan los enlaces de escritorio y los botones ARIA/Acceso,
     pero la barra derecha sigue visible para que el boton hamburguesa (☰) aparezca */
  .lm-menu { display:none; }
  .lm-nav-right .lm-aria-nav-btn, .lm-nav-right .lm-asesores-btn { display:none; }
  .lm-hamburger { display:flex; align-items:center; justify-content:center; width:44px; height:44px; margin-right:-8px; }
  .lm-hamburger span { width:24px; height:2px; }
  .lm-nav-inner { padding:0 1.1rem; }
  #lm-chat-widget { bottom:0; right:0; left:0; width:100%; height:70vh; border-radius:20px 20px 0 0; transform-origin:bottom center; }
  #lm-aria-fab { bottom:20px; right:20px; }
}
#lm-mobile-menu { display:none; position:fixed; inset:0; background:rgba(13,27,46,0.98); z-index:10001; flex-direction:column; padding:80px 2rem 2rem; overflow-y:auto; }
#lm-mobile-menu.lm-open { display:flex; }
.lm-mob-link { display:block; padding:1.05rem 0; min-height:48px; border-bottom:1px solid rgba(255,255,255,0.06); color:rgba(255,255,255,0.8); font-size:1.2rem; text-decoration:none; font-family:var(--lm-serif); }
.lm-mob-link:hover { color:var(--lm-gold); }
`;

const NAV = [
  {l:'Inmuebles',h:'propiedades-publica.html',d:[
    {l:'En venta',s:'Apartamentos, casas y lotes',h:'propiedades-publica.html?negocio=venta'},
    {l:'En arriendo',s:'Listos para habitar',h:'propiedades-publica.html?negocio=arriendo'},
    {l:'Apartamentos',s:'Venta y arriendo',h:'propiedades-publica.html?tipo=apartamento'},
    {l:'Casas',s:'Venta y arriendo',h:'propiedades-publica.html?tipo=casa'},
    {l:'Busca en el mapa',s:'Dibuja la zona que te interesa',h:'mapa.html'},
  ]},
  {l:'Vende',h:'vender.html',d:[
    {l:'Diagnóstico LO MÁS',s:'20 min · sin costo',h:'vender.html#diagnostico'},
    {l:'Cómo trabajamos',s:'Método LO MÁS',h:'vender.html#metodo'},
    {l:'Arrienda tu inmueble',s:'Administración y arriendo',h:'vender.html'},
    {l:'¿Cuánto te queda?',s:'Calcula tu dinero neto',h:'calculadora.html#neto'},
    {l:'Negocios cerrados',s:'Ventas y arriendos que ya hicimos',h:'index.html#cerrados'},
  ]},
  {l:'Zonas',h:'index.html#zonas',d:[
    {l:'Colina Campestre',s:'Norte de Bogotá',h:'propiedades-publica.html?barrio=Colina%20Campestre'},
    {l:'Suba',s:'Pinar, El Redil y alrededores',h:'propiedades-publica.html?barrio=Suba'},
    {l:'Usaquén',s:'Norte de Bogotá',h:'propiedades-publica.html?barrio=Usaqu%C3%A9n'},
    {l:'Chapinero',s:'Centro-norte de Bogotá',h:'propiedades-publica.html?barrio=Chapinero'},
    {l:'Todas las zonas',s:'Dónde trabajamos',h:'index.html#zonas',f:1},
  ]},
  {l:'Blog',h:'blog.html',d:[
    {l:'Arrendamiento',s:'Guías para arrendar',h:'blog.html?cat=Arrendamiento'},
    {l:'Compraventa',s:'Guías para comprar y vender',h:'blog.html?cat=Compraventa'},
    {l:'Financiación',s:'Crédito y subsidios',h:'blog.html?cat=Financiaci%C3%B3n'},
    {l:'Trámites',s:'Notaría, registro e impuestos',h:'blog.html?cat=Tr%C3%A1mites'},
    {l:'Todas las guías',s:'El blog completo',h:'blog.html'},
  ]},
  {l:'Calculadora',h:'calculadora.html',d:[
    {l:'Gastos notariales',s:'Escrituración y cierre',h:'calculadora.html#notariales'},
    {l:'Crédito hipotecario',s:'Cuota y amortización',h:'calculadora.html#credito'},
    {l:'Rentabilidad',s:'Cap rate e inversión',h:'calculadora.html#rentabilidad'},
    {l:'Ganancia ocasional',s:'Impuesto al vender',h:'calculadora.html#ganancia'},
    {l:'Capacidad de endeudamiento',s:'VIS / no VIS',h:'calculadora.html#endeudamiento'},
    {l:'Tradicional vs. Airbnb',s:'Compara los dos modelos',h:'calculadora.html#airbnb'},
    {l:'Vacancia y reserva',s:'Costos ocultos',h:'calculadora.html#vacancia'},
    {l:'Compra de cartera',s:'Refinanciación',h:'calculadora.html#cartera'},
    {l:'Prorrateo predial',s:'Vendedor y comprador',h:'calculadora.html#prorrateo'},
    {l:'ACM · valor comercial',s:'Análisis comparativo',h:'calculadora.html#acm'},
    {l:'¿Cuánto te queda?',s:'Dinero neto al vender',h:'calculadora.html#neto'},
  ]},
  {l:'Nosotros',h:'sobre-nosotros.html',d:[
    {l:'Nuestra historia',s:'Quiénes somos',h:'sobre-nosotros.html'},
    {l:'El equipo',s:'Los asesores',h:'asesores.html'},
  ]},
  {l:'Contacto',h:'contacto.html',d:[
    {l:'Habla con un asesor',s:'WhatsApp o llamada',h:'contacto.html'},
    {l:'Dónde estamos',s:'Bogotá, Colombia',h:'contacto.html#ubicacion'},
    {l:'Escríbenos',s:'lomazhome@gmail.com',h:'mailto:lomazhome@gmail.com'},
  ]},
];

const CV = '<svg viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 1l4 4 4-4"/></svg>';

function lmEnsureSb(cb){
  if(window.supabase&&window.supabase.createClient){cb();return;}
  var ex=document.getElementById("lm-sb-lib");
  if(ex){ex.addEventListener("load",cb);return;}
  var s=document.createElement("script");
  s.id="lm-sb-lib";
  s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  s.onload=cb;
  s.onerror=function(){};
  document.head.appendChild(s);
}
function lmFilterZonas(){
  lmEnsureSb(function(){
    try{
      if(!window.supabase||!window.supabase.createClient)return;
      var _u="https://lniouebpuuuqctrgxoiw.supabase.co";
      var _k=atob("ZXlKaGJHY2lPaUpJVXpJMU5pSXNJblI1Y0NJNklrcFhWQ0o5LmV5SnBjM01pT2lKemRYQmhZbUZ6WlNJc0luSmxaaUk2SW14dWFXOTFaV0p3ZFhWMWNXTjBjbWQ0YjJsM0lpd2ljbTlzWlNJNkltRnViMjRpTENKcFlYUWlPakUzTnpnd09ETTVOamdzSW1WNGNDSTZNakE1TXpZMU9UazJPSDAuOHctVGNEOEpLa0hRcG55YmFqLUFOei00azRoem5Gb0l3RnJfWmF0cVB0QQ==");
      var sb=window.supabase.createClient(_u,_k);
      sb.from("propiedades").select("barrio,ciudad,tipo_operacion,tipo_propiedad").eq("estado","activa").limit(1000).then(function(r){
        if(r.error||!r.data)return;
        window.__lmInv=r.data;
        var barrios=r.data.map(function(x){return (x.barrio||"").toLowerCase().trim();}).filter(Boolean);
        var lis=document.querySelectorAll("#lm-nav .lm-item");
        var zonasLi=null;
        lis.forEach(function(li){var lk=li.querySelector(".lm-link");if(lk&&/zonas/i.test(lk.textContent))zonasLi=li;});
        if(!zonasLi)return;
        var items=zonasLi.querySelectorAll(".lm-dropdown a");
        var visible=0;
        items.forEach(function(a){
          if(a.getAttribute("data-fijo"))return;
          var el=a.querySelector(".dd-label");
          var z=(el?el.textContent:"").toLowerCase().trim();
          var match=!!z&&barrios.some(function(b){return b.indexOf(z)>-1||z.indexOf(b)>-1;});
          if(match){a.style.display="";visible++;}else{a.style.display="none";}
        });
        zonasLi.style.display=(visible===0)?"none":"";
      });
    }catch(e){}
  });
}
function bNav() {
  const cp = location.pathname.split('/').pop()||'index.html';
  const mi = NAV.map(n=>{
    const act = cp===n.h||cp===n.h.split('#')[0];
    const dd = n.d.map(d=>'<a href="'+d.h+'"'+(d.f?' data-fijo="1"':'')+'><span class="dd-text"><span class="dd-label">'+d.l+'</span><span class="dd-sub">'+d.s+'</span></span></a>').join('');
    return '<li class="lm-item"><a class="lm-link'+(act?' lm-active':'')+'" href="'+n.h+'">'+n.l+' '+CV+'</a><div class="lm-dropdown">'+dd+'</div></li>';
  }).join('');
  return '<nav id="lm-nav" class="lm-transparent"><div id="lm-progress"></div><div class="lm-nav-inner"><a class="lm-logo" href="index.html">Lo<span>Maz</span> Home</a><ul class="lm-menu">'+mi+'</ul><div class="lm-nav-right"><button class="lm-aria-nav-btn" id="lm-aria-btn"><span class="lm-aria-dot"></span>ARIA</button><a class="lm-asesores-btn" href="login.html">Acceso asesores</a><button class="lm-hamburger" id="lm-ham"><span></span><span></span><span></span></button></div></div></nav>';
}

function bFAB() {
  return '<div id="lm-aria-fab" role="button" tabindex="0"><div class="lm-fab-orb"><div class="lm-fab-ring-2"></div><div class="lm-fab-ring"></div><div class="lm-fab-circle"><span class="lm-fab-letter">A</span><span class="lm-fab-status"></span></div></div><div class="lm-fab-tooltip">ARIA · Asesora IA</div></div>';
}

function bChat() {
  return '<div id="lm-chat-widget"><div class="lm-chat-header"><div class="lm-chat-avatar">A</div><div class="lm-chat-info"><p class="lm-chat-name">ARIA</p><div class="lm-chat-status"><span class="lm-chat-status-dot"></span><span>Asesora IA · En línea</span></div></div><div class="lm-chat-actions"><button class="lm-chat-action-btn" id="lm-chat-exp">⤢</button><button class="lm-chat-close-btn" id="lm-chat-cls">✕</button></div></div><div class="lm-chat-messages" id="lm-msgs"><div class="lm-chat-welcome" id="lm-cwel"><div class="lm-chat-welcome-logo">A</div><h3>Hola, soy ARIA</h3><p>Tu asesora inmobiliaria IA.<br>¿En qué puedo ayudarte?</p><div class="lm-chat-suggestions"><button class="lm-suggestion-chip" data-msg="¿Qué inmuebles tienen disponibles?">Inmuebles disponibles</button><button class="lm-suggestion-chip" data-msg="¿Cómo funciona el proceso de compra?">Proceso de compra</button><button class="lm-suggestion-chip" data-msg="¿Qué gastos notariales debo considerar?">Gastos notariales</button></div></div></div><div class="lm-chat-input-area"><div class="lm-chat-input-row"><textarea class="lm-chat-textarea" id="lm-cinp" placeholder="Escribe tu consulta..." rows="1"></textarea><button class="lm-chat-send-btn" id="lm-csnd" disabled><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 2L11 13"/><path d="M22 2L15 22 11 13 2 9l20-7z"/></svg></button></div><div class="lm-chat-footer-note">ARIA · LoMaz Home IA · Guardamos el chat sin tus datos de contacto para mejorar la atención</div></div></div>';
}

function bMob() {
  return '<div id="lm-mobile-menu"><button id="lm-mob-cls" aria-label="Cerrar menu" style="position:absolute;top:1rem;right:1rem;width:48px;height:48px;background:none;border:none;color:white;font-size:1.6rem;cursor:pointer">✕</button>'+NAV.map(n=>'<a class="lm-mob-link" href="'+n.h+'">'+n.l+'</a>').join('')+'<a class="lm-mob-link" href="login.html" style="color:var(--lm-gold)">Acceso asesores</a></div>';
}

// === ARIA: Motor de captacion de leads ===
const LEAD={intencion:null,nombre:null,whatsapp:null,email:null,zona:null,tipo_inmueble:null,habitaciones:null,area_m2:null,precio_esperado:null,presupuesto_aprox:null,ocupacion:null,franja_visita:null,propietario:false,mensaje_libre:'',consentimiento:false};
let LEAD_STEP='idle';
let RETRY=0;
const HIST=[];
const RX={email:/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,wa:/(?:\+?57\s?)?(3\d{2})\s?\d{3}\s?\d{4}/,hab:/(\d+)\s*(hab|habitaciones|alcobas|cuartos|dormitorios)/i,area:/(\d{2,4})\s*(m2|m²|metros)/i};
const ZONAS=['colina campestre','colina','suba','cedritos','chicó','chico','usaquen','usaquén','chapinero','la cabrera','cabrera','rosales','santa bárbara','santa barbara'];
const TIPOS=['apartamento','apto','casa','local','oficina','penthouse','duplex','dúplex','lote','bodega'];
const norm=s=>(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function cleanName(s){
  let n=(s||'').replace(/^\s*(soy|me llamo|mi nombre es|me dicen|soy el|soy la)\s+/i,'');
  // Cortar antes del primer correo/teléfono/conector
  n=n.replace(RX.email,'').replace(RX.wa,'');
  n=n.split(/[,;.]|\s+(?:mi|y |con |whatsapp|wpp|wa|tel|telefono|teléfono|cel|celular|correo|email|e-mail|@)/i)[0];
  // Quedarnos con solo letras y espacios
  n=n.replace(/[^A-Za-zÁÉÍÓÚáéíóúñÑ\s'-]/g,'').trim().replace(/\s+/g,' ');
  return n.substring(0,80);
}
// Dueño que quiere poner su inmueble en arriendo (no alguien que busca dónde vivir).
const RX_DUENO=/\b(tengo|mi|nuestro|nuestra)\s+(un|una)?\s*(apartamento|apto|casa|local|oficina|inmueble|propiedad|bodega|lote)|soy propietari|soy (el|la) duen|para arrendar mi|poner en arriendo|arrendar(lo|la)\b/;
function esDuenoArriendo(t){return RX_DUENO.test(norm(t));}
function esPropietario(){return LEAD.intencion==='venta'||(LEAD.intencion==='arriendo'&&LEAD.propietario);}
function detectIntent(t){
  const x=norm(t);
  if(/arriend|arrend|alquil|rentar/.test(x)&&!/\bvend/.test(x)&&esDuenoArriendo(x)) return 'arriendo';
  if(/\bvend(o|er|emos|iendo)\b|deseo vender|quiero vender|soy propietari|tengo (un|una) (apartamento|apto|casa|local|oficina|propiedad|inmueble|finca)|consignar|publicar mi/.test(x)) return 'venta';
  if(/\barriend(o|ar|amiento)\b|\barrend(ar|o|emos|amos)\b|alquil(o|ar|er)|rentar|en renta/.test(x)) return 'arriendo';
  if(/\bcompr(o|ar|ando)\b|busco (un|una|apartamento|apto|casa)|estoy buscando|interesa(do|da) en (un|una)/.test(x)) return 'compra';
  return null;
}
function extractContacts(t){
  const e=t.match(RX.email); if(e&&!LEAD.email) LEAD.email=e[0].toLowerCase();
  const w=t.match(RX.wa); if(w&&!LEAD.whatsapp){let n=w[0].replace(/\D/g,'');if(n.startsWith('57'))n=n.slice(2);LEAD.whatsapp=n.slice(0,10);}
}
function extractDetails(t){
  const x=norm(t);
  if(!LEAD.zona){for(const z of ZONAS){if(x.includes(norm(z))){LEAD.zona=norm(z);break;}}}
  if(!LEAD.tipo_inmueble){for(const tp of TIPOS){if(x.includes(tp)){LEAD.tipo_inmueble=tp;break;}}}
  const h=t.match(RX.hab); if(h&&!LEAD.habitaciones) LEAD.habitaciones=parseInt(h[1],10);
  const a=t.match(RX.area); if(a&&!LEAD.area_m2) LEAD.area_m2=parseInt(a[1],10);
}
function extractName(t){if(LEAD.nombre)return;const m=t.match(/(?:^|\b)(?:soy|me llamo|mi nombre es)\s+([A-Za-zÁÉÍÓÚáéíóúñÑ][A-Za-zÁÉÍÓÚáéíóúñÑ\s'-]{2,60})(?=[,.;]|\s+(?:mi|y |con |whatsapp|wpp|wa|tel|telefono|teléfono|cel|celular|correo|email|e-mail|@)|$)/i);if(m){const n=cleanName(m[1]);if(n.length>=2)LEAD.nombre=n;}}
function isValidName(s){const n=cleanName(s);return n.length>=2&&/[A-Za-zÁÉÍÓÚáéíóúñÑ]/.test(n)&&!RX.email.test(s)&&!RX.wa.test(s)?n:null;}
function isValidEmail(s){const m=s.match(RX.email);return m?m[0].toLowerCase():null;}
function isValidWhatsapp(s){const m=s.match(RX.wa);if(!m)return null;let n=m[0].replace(/\D/g,'');if(n.startsWith('57'))n=n.slice(2);return n.length===10?n:null;}
function hasDetailInfo(){return !!(LEAD.area_m2||LEAD.habitaciones||LEAD.precio_esperado||LEAD.presupuesto_aprox);}
// Cada visita tiene su propio identificador de chat. El servidor (api/aria-chat.js) guarda la
// conversación sin datos de contacto, y si la persona autoriza, la pasa a Contactos.
const ARIA_SESION=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12));
let ARIA_TIMER=null;
function ariaOrigen(){
  let o={};try{o=JSON.parse(sessionStorage.getItem('lh_origen_visita')||'{}');}catch(e){}
  const q=new URLSearchParams(location.search);
  ['utm_source','utm_medium','utm_campaign','utm_content'].forEach(k=>{if(!o[k]&&q.get(k))o[k]=q.get(k);});
  const s=(o.utm_source||'').toLowerCase(),r=(o.referidor||document.referrer||'').toLowerCase();
  const fuente=(o.fbclid||/facebook|fb|instagram|ig/.test(s)||/facebook|instagram/.test(r))?((/instagram|ig/.test(s)||/instagram/.test(r))?'instagram':'facebook'):(o.gclid||/google/.test(s)||/google\./.test(r))?'google':(/tiktok/.test(s)||/tiktok/.test(r))?'tiktok':(s||'web');
  return {fuente:fuente,campana:o.utm_campaign||null,anuncio:o.utm_content||null,utm_source:o.utm_source||null,utm_medium:o.utm_medium||null,utm_campaign:o.utm_campaign||null,utm_content:o.utm_content||null,pagina:location.pathname+location.search};
}
function ariaMensajes(){return HIST.map(h=>({de:h.who==='user'?'cliente':'aria',texto:h.text,ts:h.ts}));}
async function ariaEnviar(extra){
  const r=await fetch('/api/aria-chat',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:!extra,body:JSON.stringify(Object.assign({sesion:ARIA_SESION,mensajes:ariaMensajes(),origen:ariaOrigen(),ocultar:LEAD.nombre||null},extra||{}))});
  let j=null;try{j=await r.json();}catch(e){}
  return !!(r.ok&&j&&j.ok);
}
// Guarda el chat poco después de cada respuesta (sin datos de contacto).
function guardarChatAria(){
  clearTimeout(ARIA_TIMER);
  ARIA_TIMER=setTimeout(()=>{ariaEnviar().catch(()=>{});},1200);
}
// Pasa a la persona a Contactos. Si el servidor no responde, la guarda directo para no perderla.
async function saveLead(){
  clearTimeout(ARIA_TIMER);
  LEAD.propietario=LEAD.intencion==='arriendo'&&(LEAD.propietario||esDuenoArriendo(LEAD.mensaje_libre));
  try{if(await ariaEnviar({lead:LEAD}))return;}catch(e){}
  try{
    if(!window.supabase||!window.supabase.createClient)return;
    const c=window.supabase.createClient('https://lniouebpuuuqctrgxoiw.supabase.co',window.SUPABASE_ANON_KEY||atob("ZXlKaGJHY2lPaUpJVXpJMU5pSXNJblI1Y0NJNklrcFhWQ0o5LmV5SnBjM01pT2lKemRYQmhZbUZ6WlNJc0luSmxaaUk2SW14dWFXOTFaV0p3ZFhWMWNXTjBjbWQ0YjJsM0lpd2ljbTlzWlNJNkltRnViMjRpTENKcFlYUWlPakUzTnpnd09ETTVOamdzSW1WNGNDSTZNakE1TXpZMU9UazJPSDAuOHctVGNEOEpLa0hRcG55YmFqLUFOei00azRoem5Gb0l3RnJfWmF0cVB0QQ=="));
    const o=ariaOrigen(),comprador=LEAD.intencion!=='venta'&&!LEAD.propietario;
    const chat=HIST.map(h=>(h.who==='user'?'Cliente: ':'ARIA: ')+h.text).join(' | ');
    await c.from('contactos').insert([{
      nombre:LEAD.nombre||'Sin nombre',telefono:LEAD.whatsapp,email:LEAD.email,
      tipo:comprador?(LEAD.intencion==='compra'?'comprador':'inquilino'):'propietario',
      negocio:LEAD.intencion==='arriendo'?'arriendo':'venta',
      mensaje:('Chat ARIA: '+chat).slice(0,1500),
      zona:comprador?null:LEAD.zona,zonas_interes:comprador?LEAD.zona:null,
      canal:'chat_aria',fuente:o.fuente,campana:o.campana,anuncio:o.anuncio,
      utm_source:o.utm_source,utm_medium:o.utm_medium,utm_campaign:o.utm_campaign,utm_content:o.utm_content,
      pagina_origen:o.pagina,etapa:'nuevo',
      consent_at:new Date().toISOString(),consent_version:'chat-aria-v1 · política v5-2026-12-12',consent_canal:'chat_aria',consent_pagina:o.pagina
    }]);
  }catch(e){console.warn('saveLead',e);}
}
// Opciones de la visita de captación: de día, para que las fotos salgan con luz natural.
const FRANJAS=['Mañana entre semana (9 a 11 a. m.)','Tarde entre semana (2 a 4 p. m.)','Sábado en la mañana','Sin visita por ahora'];
const PREGUNTADO={};
function nextQuestion(){
  if(!LEAD.intencion) return '¿Quieres comprar, vender o arrendar? Cuéntame en una frase qué necesitas.';
  if(!LEAD.nombre){LEAD_STEP='nombre';return '¡Perfecto! Para que un asesor te contacte necesito unos datos rápidos. ¿Cuál es tu nombre?';}
  if(!LEAD.email){LEAD_STEP='email';return 'Gracias '+LEAD.nombre.split(' ')[0]+'. ¿Cuál es tu correo electrónico?';}
  if(!LEAD.whatsapp){LEAD_STEP='whatsapp';return '¿Cuál es tu número de WhatsApp (10 dígitos)?';}
  if(LEAD.intencion==='venta'&&!hasDetailInfo()){LEAD_STEP='detalle_venta';return 'Cuéntame en una frase: área aproximada (m²), número de habitaciones y precio que esperas por la propiedad.';}
  if(LEAD.intencion==='arriendo'&&LEAD.propietario&&!hasDetailInfo()){LEAD_STEP='detalle_venta';return 'Cuéntame en una frase: área aproximada (m²), número de habitaciones y canon mensual que esperas.';}
  if(LEAD.intencion==='compra'&&!hasDetailInfo()){LEAD_STEP='detalle_compra';return '¿Qué tipo de inmueble buscas, en qué zona y cuál es tu presupuesto aproximado?';}
  if(LEAD.intencion==='arriendo'&&!LEAD.propietario&&!hasDetailInfo()){LEAD_STEP='detalle_arriendo';return '¿Qué tipo de inmueble quieres arrendar, en qué zona y cuál es tu presupuesto mensual?';}
  if(esPropietario()){
    // Camino del propietario: calificar, ofrecer el diagnóstico y dejar la visita pedida.
    if((!LEAD.zona||!LEAD.tipo_inmueble)&&!PREGUNTADO.zona){LEAD_STEP='zona_tipo';PREGUNTADO.zona=1;return '¿En qué barrio queda y qué es: apartamento, casa, local u oficina?';}
    if(!LEAD.ocupacion){LEAD_STEP='ocupacion';return 'Hoy el inmueble ¿está desocupado, lo habitas tú o tiene arrendatario?';}
    if(!LEAD.franja_visita){LEAD_STEP='visita';return 'Te ofrecemos el Diagnóstico LO MÁS, sin costo y sin compromiso: en una visita corta revisamos precio, competencia y demanda de tu inmueble con datos reales de la zona, y si quieres tomamos fotos. Para que salgan con buena luz natural, ¿qué te queda mejor?<br>1. '+FRANJAS[0]+'<br>2. '+FRANJAS[1]+'<br>3. '+FRANJAS[2]+'<br>4. Por ahora solo quiero el análisis, sin visita';}
  }
  if(!LEAD.consentimiento){LEAD_STEP='consent';return TEXTO_AUTORIZACION;}
  LEAD_STEP='done';return finalizeLead();
}
// Lee la respuesta sobre quién ocupa el inmueble. Lo que no entienda lo guarda tal cual.
function leerOcupacion(t){
  const x=norm(t);
  if(/arrendatari|arrendad|inquilin|tiene arriendo|alquilad/.test(x)) return 'Con arrendatario';
  if(/desocupad|vaci|nadie|libre/.test(x)) return 'Desocupado';
  if(/\b(yo|vivo|vivimos|habito|lo habito|la habito|mi familia|nosotros)\b/.test(x)) return 'Lo habita el propietario';
  const c=(t||'').replace(/<[^>]*>/g,'').trim();
  return c.length>=2?c.slice(0,60):null;
}
// Lee la franja elegida (número o palabras). Null si no se entiende.
function leerFranja(t){
  const x=norm(t).trim();
  const n=x.match(/^\s*([1-4])\b/); if(n) return FRANJAS[parseInt(n[1],10)-1];
  if(/solo|sin visita|no quiero (la )?visita|todavia no|aun no|despues|mas adelante|por ahora no/.test(x)) return FRANJAS[3];
  if(/sabado/.test(x)) return FRANJAS[2];
  if(/tarde/.test(x)) return FRANJAS[1];
  if(/manana|temprano/.test(x)) return FRANJAS[0];
  return null;
}
// Texto exacto que la persona acepta en el chat. Si se cambia, sube CONSENT_VERSION en api/aria-chat.js.
const TEXTO_AUTORIZACION='Para que un asesor te contacte necesito tu autorización: ¿autorizas a LoMaz Home a guardar y usar tu nombre, correo, WhatsApp y esta conversación para atender tu solicitud y contactarte por teléfono, correo o WhatsApp, incluido su almacenamiento en servidores de proveedores fuera de Colombia, según la Ley 1581 de 2012 y nuestra <a href="politica-de-datos.html" target="_blank" rel="noopener" style="color:var(--lm-gold-dark);text-decoration:underline">Política de Tratamiento de Datos</a>? Puedes revocarla cuando quieras escribiendo a lomazhome@gmail.com. Responde sí o no.';
function finalizeLead(){
  if(LEAD.consentimiento){
    saveLead();
    const wa=(window.LH_WHATSAPP_ASESOR||'573003300343');
    const txt=encodeURIComponent('Hola, soy '+LEAD.nombre+'. Vengo del chat de LoMaz Home. Intención: '+LEAD.intencion+'.');
    if(esPropietario()&&LEAD.franja_visita){
      const sinVisita=LEAD.franja_visita===FRANJAS[3];
      return '¡Listo '+LEAD.nombre.split(' ')[0]+'! Un asesor te escribe al '+LEAD.whatsapp+(sinVisita?' para enviarte el análisis de tu inmueble.':' para confirmar el día de la visita ('+LEAD.franja_visita.toLowerCase()+').')+' Si quieres escribir ya, contáctanos por <a href="https://wa.me/'+wa+'?text='+txt+'" target="_blank" rel="noopener" style="color:#25D366;font-weight:600;text-decoration:underline">WhatsApp</a>';
    }
    return '¡Listo '+LEAD.nombre.split(' ')[0]+'! Un asesor te contactará al '+LEAD.whatsapp+' muy pronto. Si quieres escribir ya, contáctanos por <a href="https://wa.me/'+wa+'?text='+txt+'" target="_blank" rel="noopener" style="color:#25D366;font-weight:600;text-decoration:underline">WhatsApp</a>';
  }
  return 'Entendido, no guardo tus datos. Si cambias de opinión, escríbeme.';
}
// ARIA responde con el inventario publicado hoy (window.__lmInv); nunca con cifras fijas.
const LISTADO='propiedades-publica.html';
const enlace=(h,txt)=>'<a href="'+h+'" style="color:var(--lm-gold-dark);font-weight:600;text-decoration:underline">'+txt+'</a>';
const cuantos=(n)=>n===1?'1 inmueble':n+' inmuebles';
const ZONAS_ARIA=[
  {k:'colina',n:'Colina Campestre',q:'Colina Campestre'},
  {k:'suba',n:'Suba',q:'Suba',alias:['pinar','redil','angeles']},
  {k:'usaquen',n:'Usaquén',q:'Usaquén'},
  {k:'chapinero',n:'Chapinero',q:'Chapinero'},
  {k:'cedritos',n:'Cedritos',q:'Cedritos'},
  {k:'chico',n:'Chicó',q:'Chicó'},
  {k:'cabrera',n:'La Cabrera',q:'La Cabrera'},
  {k:'rosales',n:'Rosales',q:'Rosales'},
  {k:'santa barbara',n:'Santa Bárbara',q:'Santa Bárbara'},
  {k:'cali',n:'Cali',q:'Cali',ciudad:true},
  {k:'cartagena',n:'Cartagena',q:'Cartagena de Indias',ciudad:true}
];
function invResumen(){
  const inv=window.__lmInv;
  if(!inv) return 'Puedes ver los inmuebles publicados hoy en '+enlace(LISTADO,'el listado')+', con filtros por zona, tipo y precio.';
  if(!inv.length) return 'Hoy no tenemos inmuebles publicados. Si me cuentas qué buscas, un asesor te avisa cuando entre algo que te sirva.';
  const v=inv.filter(p=>norm(p.tipo_operacion).includes('venta')).length;
  const a=inv.filter(p=>norm(p.tipo_operacion).includes('arriendo')).length;
  return 'Hoy tenemos '+cuantos(inv.length)+' publicados: '+v+' en venta y '+a+' en arriendo. Míralos en '+enlace(LISTADO,'el listado')+' o '+enlace('mapa.html','en el mapa')+'. ¿Buscas para comprar o para arrendar?';
}
function invZona(z){
  const inv=window.__lmInv;
  const url=LISTADO+'?'+(z.ciudad?'ciudad=':'barrio=')+encodeURIComponent(z.q);
  if(!inv) return 'Puedes ver lo que hay publicado en '+z.n+' en '+enlace(url,'el listado')+'.';
  const claves=[z.k].concat(z.alias||[]);
  const n=inv.filter(p=>{const b=norm(z.ciudad?p.ciudad:p.barrio);return claves.some(c=>b.includes(c));}).length;
  if(!n) return 'Hoy no tenemos inmuebles publicados en '+z.n+'. Puedes ver lo que sí hay en '+enlace(LISTADO,'el listado')+'. Si quieres, deja tus datos y un asesor te avisa cuando entre algo en esa zona.';
  return 'Hoy tenemos '+cuantos(n)+' en '+z.n+'. '+(n===1?'Míralo':'Míralos')+' en '+enlace(url,'el listado')+'. ¿Quieres que un asesor te lo muestre?';
}
const KB_ARIA={
  proceso:'Una compra pasa por estos pasos: oferta, promesa de compraventa, estudio de títulos, crédito si lo necesitas, escritura en notaría y registro. Un asesor te acompaña en cada uno. ¿Buscas para comprar?',
  notarial:'Los gastos de notaría y registro dependen del valor de la venta. Calcula el estimado de tu caso en '+enlace('calculadora.html#notariales','la calculadora de gastos notariales')+'; el valor definitivo lo liquida la notaría.',
  credito:'El crédito lo aprueba el banco según tus ingresos y tu historial. Puedes simular la cuota en '+enlace('calculadora.html#credito','la calculadora de crédito')+' y tu capacidad en '+enlace('calculadora.html#endeudamiento','la de endeudamiento')+'. Si quieres, un asesor te orienta.'
};
function kbAnswerAria(t){
  const x=norm(t);
  for(const z of ZONAS_ARIA){ if(x.includes(z.k)||(z.alias||[]).some(a=>x.includes(a))) return invZona(z); }
  if(/proceso|pasos|como funciona|como es la compra/.test(x)) return KB_ARIA.proceso;
  if(/notarial|notaria|escritura|registro/.test(x)) return KB_ARIA.notarial;
  if(/credito|hipotec|financ/.test(x)) return KB_ARIA.credito;
  if(/que (tienen|hay)|disponibles|inmuebles|propiedades|portafolio|inventario|catalogo/.test(x)) return invResumen();
  if(/contacto|asesor|hablar con|llamar|wpp|whatsapp/.test(x)) return 'Con gusto te conecto con un asesor. ¿Cuál es tu nombre?';
  return null;
}
async function resp(m){
  const txt=(m||'').trim();
  HIST.push({who:'user',text:txt,ts:Date.now()});
  if(txt) LEAD.mensaje_libre=(LEAD.mensaje_libre+' '+txt).trim().slice(0,1000);

  // En cualquier momento extraemos contactos y detalles oportunistamente
  extractName(txt);
  extractContacts(txt);
  extractDetails(txt);

  // Si aún no hay intención, intentar detectar
  if(!LEAD.intencion){
    // Primero las preguntas informativas (zonas, inventario, gastos, crédito); luego la intención
    const it=detectIntent(txt);
    if(it==='arriendo'&&esDuenoArriendo(txt)) LEAD.propietario=true;
    if(it==='venta'||(it==='arriendo'&&LEAD.propietario)){LEAD.intencion=it;RETRY=0;return nextQuestion();}
    const kb=kbAnswerAria(txt);
    if(kb) return kb;
    if(it){LEAD.intencion=it;RETRY=0;return nextQuestion();}
    if(LEAD_STEP==='idle'){RETRY++;if(RETRY===1)return 'Hola, soy ARIA. ¿Quieres comprar, vender o arrendar? También te digo qué inmuebles hay publicados hoy y te ayudo con gastos notariales o crédito.';return 'Cuéntame en una frase qué necesitas: comprar, vender o arrendar.';}
  }

  // Flujo paso a paso
  if(LEAD_STEP==='nombre'){
    const n=isValidName(txt);
    if(!n){RETRY++;return RETRY>=2?'Para continuar necesito tu nombre real (solo letras). ¿Cómo te llamas?':'Necesito tu nombre para que el asesor te identifique. ¿Cuál es tu nombre?';}
    LEAD.nombre=n;RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='email'){
    const e=isValidEmail(txt);
    if(!e){RETRY++;return RETRY>=2?'El correo no parece válido. Debe tener formato nombre@dominio.com.':'Necesito un correo válido (ej: tucorreo@gmail.com). ¿Cuál es tu correo?';}
    LEAD.email=e;RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='whatsapp'){
    const w=isValidWhatsapp(txt);
    if(!w){RETRY++;return RETRY>=2?'El número debe tener 10 dígitos y empezar por 3.':'Necesito tu WhatsApp con 10 dígitos (ej: 3001234567). ¿Cuál es?';}
    LEAD.whatsapp=w;RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='detalle_venta'){
    // Validar que mencione área, habitaciones o precio
    if(/\b(si|sí|acepto|claro|ok|de acuerdo)\b/i.test(txt)&&txt.length<20){RETRY++;return 'Necesito un poco más de información sobre la propiedad. ¿Puedes contarme área (m²), número de habitaciones y precio que esperas?';}
    if(!/\d/.test(txt)){RETRY++;return RETRY>=2?'Para que el asesor te haga una propuesta seria necesito al menos un dato numérico: área en m², habitaciones o precio esperado.':'Necesito datos del inmueble. ¿Cuál es el área aproximada en m², cuántas habitaciones tiene y qué precio esperas?';}
    LEAD.precio_esperado=txt.substring(0,200);RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='zona_tipo'){
    if(!LEAD.zona){const z=txt.replace(/<[^>]*>/g,'').replace(/\b(es|un|una|el|la|en|queda|apartamento|apto|casa|local|oficina|penthouse|bodega|lote)\b/gi,' ').replace(/[,.;]+/g,' ').replace(/\s+/g,' ').trim();if(z.length>=3)LEAD.zona=z.slice(0,80);}
    RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='ocupacion'){
    const o=leerOcupacion(txt);
    if(!o){RETRY++;return '¿Está desocupado, lo habitas tú o tiene arrendatario?';}
    LEAD.ocupacion=o;RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='visita'){
    let f=leerFranja(txt);
    if(!f){RETRY++;if(RETRY<2)return 'Respóndeme con el número: 1 mañana entre semana, 2 tarde entre semana, 3 sábado en la mañana o 4 solo el análisis.';f=txt.replace(/<[^>]*>/g,'').trim().slice(0,60)||FRANJAS[3];}
    LEAD.franja_visita=f;RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='detalle_compra'){
    if(/\b(si|sí|acepto|claro|ok|de acuerdo)\b/i.test(txt)&&txt.length<20){RETRY++;return '¿Puedes contarme qué tipo de inmueble buscas, en qué zona y cuál es tu presupuesto aproximado?';}
    if(!/\d/.test(txt)&&!LEAD.tipo_inmueble&&!LEAD.zona){RETRY++;return 'Necesito al menos un dato: tipo de inmueble, zona o presupuesto. ¿Qué buscas?';}
    LEAD.presupuesto_aprox=txt.substring(0,200);RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='detalle_arriendo'){
    if(/\b(si|sí|acepto|claro|ok|de acuerdo)\b/i.test(txt)&&txt.length<20){RETRY++;return '¿Qué tipo de inmueble quieres arrendar, en qué zona y cuál es tu presupuesto mensual?';}
    if(!/\d/.test(txt)&&!LEAD.tipo_inmueble&&!LEAD.zona){RETRY++;return 'Cuéntame al menos el tipo de inmueble, zona o presupuesto mensual.';}
    LEAD.presupuesto_aprox=txt.substring(0,200);RETRY=0;return nextQuestion();
  }
  if(LEAD_STEP==='consent'){
    const x=norm(txt);
    if(/\b(si|claro|acepto|de acuerdo|ok|dale|autorizo)\b/.test(x)){LEAD.consentimiento=true;LEAD_STEP='done';return finalizeLead();}
    if(/\b(no|nunca|jamas|jamás|niego)\b/.test(x)){LEAD.consentimiento=false;LEAD_STEP='done';return finalizeLead();}
    RETRY++;return 'Por favor responde sí o no. ¿Aceptas que un asesor te contacte y trate tus datos según la Ley 1581 de 2012?';
  }

  // Sin step activo: responder KB_ARIA o repreguntar
  const kb=kbAnswerAria(txt);
  if(kb) return kb;
  if(LEAD.intencion) return nextQuestion();
  return 'Cuéntame: ¿quieres comprar, vender o arrendar? También puedo ayudarte con dudas de zonas, crédito o gastos notariales.';
}
// === Fin motor ARIA ===


let open=false,typing=false;

function addMsg(t,r) {
  const m=document.getElementById('lm-msgs'), w=document.getElementById('lm-cwel');
  if(w) w.remove();
  const d=document.createElement('div'); d.className='lm-msg lm-msg-'+r;
  d.innerHTML=r==='aria'?'<div class="lm-msg-avatar">A</div><div class="lm-msg-bubble">'+t+'</div>':'<div class="lm-msg-bubble">'+t+'</div>';
  m.appendChild(d); m.scrollTop=m.scrollHeight;
}

function showTyp() {
  const m=document.getElementById('lm-msgs'), d=document.createElement('div');
  d.id='lm-typ'; d.className='lm-typing';
  d.innerHTML='<div class="lm-msg-avatar">A</div><div class="lm-typing-bubble"><span class="lm-typing-dot"></span><span class="lm-typing-dot"></span><span class="lm-typing-dot"></span></div>';
  m.appendChild(d); m.scrollTop=m.scrollHeight;
}
function hideTyp() { const e=document.getElementById('lm-typ'); if(e) e.remove(); }

async function stream(t) {
  const m=document.getElementById('lm-msgs'), w=document.getElementById('lm-cwel'); if(w) w.remove();
  const d=document.createElement('div'); d.className='lm-msg lm-msg-aria';
  const b=document.createElement('div'); b.className='lm-msg-bubble';
  d.innerHTML='<div class="lm-msg-avatar">A</div>'; d.appendChild(b); m.appendChild(d);
  let i=0;
  const pl=String(t).replace(/<[^>]+>/g,'');return new Promise(r=>{(function f(){if(i<pl.length){b.textContent+=pl[i++];m.scrollTop=m.scrollHeight;setTimeout(f,16);}else{b.innerHTML=t;m.scrollTop=m.scrollHeight;r();}})();});
}

async function send(t) {
  if(!t.trim()||typing) return; typing=true;
  const sb=document.getElementById('lm-csnd'), inp=document.getElementById('lm-cinp');
  if(sb) sb.disabled=true; if(inp){inp.value='';inp.style.height='auto';}
  addMsg(t,'user');
  await new Promise(r=>setTimeout(r,300)); showTyp();
  await new Promise(r=>setTimeout(r,800+Math.random()*600)); hideTyp();
  const rta=await resp(t);
  HIST.push({who:'aria',text:String(rta).replace(/<[^>]+>/g,''),ts:Date.now()});
  await stream(rta);
  guardarChatAria();
  typing=false; if(sb) sb.disabled=false; if(inp) inp.focus();
}

function tog() {
  open=!open;
  const w=document.getElementById('lm-chat-widget'); if(!w) return;
  if(open){w.classList.add('lm-chat-open');setTimeout(()=>{const i=document.getElementById('lm-cinp');if(i)i.focus();},350);}
  else w.classList.remove('lm-chat-open');
}

function init() {
  // Styles
  const st=document.createElement('style'); st.textContent=S; document.head.appendChild(st);
  
  // Hide old elements immediately
  ['#lhNav','#lhOverlay','.nav__overlay','#aria-fab','#aria-overlay','#aria-panel'].forEach(sel=>{
    document.querySelectorAll(sel).forEach(el=>{el.style.cssText+='display:none!important;';});
  });
  
  // Build UI
  const ne=document.createElement('div'); ne.innerHTML=bNav(); document.body.prepend(ne.firstChild);
  lmFilterZonas();
  [bFAB,bChat,bMob].forEach(fn=>{const d=document.createElement('div');d.innerHTML=fn();document.body.appendChild(d.firstChild);});
  
  // Body padding
  if(!document.body.style.paddingTop) document.body.style.paddingTop='64px';
  
  // Hide WA float
  const hideWA=()=>{
    ['.wa-float','.whatsapp-float','.float-wa','.wa-btn-float'].forEach(s=>{try{document.querySelectorAll(s).forEach(e=>{e.style.cssText+='display:none!important;';});}catch(e){}});
    document.querySelectorAll('a[href*="wa.me"]').forEach(e=>{if(['fixed','sticky'].includes(getComputedStyle(e).position)){e.style.cssText+='display:none!important;';}});
    // Also re-hide old ARIA elements
    ['#aria-fab','#aria-overlay','#aria-panel'].forEach(s=>{document.querySelectorAll(s).forEach(e=>{e.style.cssText+='display:none!important;';});});
  };
  [0,300,1000,3000].forEach(t=>setTimeout(hideWA,t));
  
  // Scroll
  const nav=document.getElementById('lm-nav'), pb=document.getElementById('lm-progress');
  const dark=['calculadora','panel','admin','clientes','leads'].some(p=>location.pathname.includes(p));
  if(dark){nav.classList.remove('lm-transparent');nav.classList.add('lm-dark');}
  window.addEventListener('scroll',()=>{
    const sy=scrollY;
    if(!dark){if(sy>80){nav.classList.remove('lm-transparent');nav.classList.add('lm-scrolled');}else{nav.classList.remove('lm-scrolled');nav.classList.add('lm-transparent');}}
    if(pb){const dh=document.documentElement.scrollHeight-innerHeight;pb.style.width=dh>0?(sy/dh*100)+'%':'0';}
  },{passive:true});
  
  // FAB events
  const fab=document.getElementById('lm-aria-fab');
  fab.addEventListener('click',tog);
  fab.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')tog();});
  document.getElementById('lm-chat-cls').addEventListener('click',()=>{if(open){open=true;tog();}});
  document.getElementById('lm-chat-exp').addEventListener('click',()=>{location.href='aria.html';});
  document.getElementById('lm-aria-btn').addEventListener('click',()=>{open?(open=true,tog()):tog();});
  
  // Input
  const inp=document.getElementById('lm-cinp'), sb=document.getElementById('lm-csnd');
  inp.addEventListener('input',function(){this.style.height='auto';this.style.height=Math.min(this.scrollHeight,100)+'px';sb.disabled=!this.value.trim();});
  inp.addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!sb.disabled)send(this.value.trim());}});
  sb.addEventListener('click',()=>send(inp.value.trim()));
  
  document.querySelectorAll('.lm-suggestion-chip').forEach(c=>c.addEventListener('click',function(){send(this.dataset.msg);}));
  
  // Mobile menu
  // Menu movil: el boton ☰ abre/cierra (toggle), la ✕ cierra, y tocar cualquier enlace tambien cierra
  const mm=document.getElementById('lm-mobile-menu');
  const cerrarMenu=()=>{mm.classList.remove('lm-open');document.body.style.overflow='';};
  const abrirMenu=()=>{mm.classList.add('lm-open');document.body.style.overflow='hidden';};
  document.getElementById('lm-ham').addEventListener('click',e=>{e.stopPropagation();mm.classList.contains('lm-open')?cerrarMenu():abrirMenu();});
  document.getElementById('lm-mob-cls').addEventListener('click',e=>{e.stopPropagation();cerrarMenu();});
  mm.querySelectorAll('a').forEach(a=>a.addEventListener('click',cerrarMenu));
  mm.addEventListener('click',e=>{if(e.target===mm)cerrarMenu();});
  
  // Keyboard
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){if(open){open=true;tog();}cerrarMenu();}
  });
  
  // Click outside
  document.addEventListener('click',e=>{
    if(open){
      const cw=document.getElementById('lm-chat-widget'),f=document.getElementById('lm-aria-fab'),nb=document.getElementById('lm-aria-btn');
      if(cw&&f&&nb&&!cw.contains(e.target)&&!f.contains(e.target)&&!nb.contains(e.target)){open=true;tog();}
    }
  });
}

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);
else init();

})();
