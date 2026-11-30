// Compass extracted from the upstream HUD. The brass strip and bearing math are shared.
import { UI, el, tel } from './dom.js';
import { addCss } from './style.js';

addCss(`
/* ---- compass: a ribbon banner with swallowtail ends (border-image), the bearing strip sliding behind a 400u window ---- */
.hud-compass { position: absolute; left: 50%; top: 12u; width: 476u; height: 40u; margin-left: -238u;
  border: solid transparent; border-width: 12u 46u; border-image: var(--fr-ribbon) 12 46 fill / 12u 46u stretch; filter: drop-shadow(0 2u 5u rgba(0,0,0,.35)); }
.hud-compass .win { position: absolute; left: -8u; right: -8u; top: -12u; bottom: -12u; overflow: hidden;
  -webkit-mask: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); mask: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); }
.hud-compass .ctr { position: absolute; left: 50%; top: 0; bottom: 0; width: 400u; margin-left: -200u; }
.hud-compass .strip { position: absolute; left: 0; top: 0; height: 100%; will-change: transform; }
.hud-compass .tk { position: absolute; top: 24u; width: 1u; height: 5u; margin-left: -.5u; background: rgba(255,247,232,.55); }
.hud-compass .tk.m { top: 15u; width: 8u; height: 8u; margin-left: -4u; background: var(--brass2);
  -webkit-mask: var(--mk-star) center / contain no-repeat; mask: var(--mk-star) center / contain no-repeat; }
.hud-compass .card { position: absolute; top: 7u; width: 26u; margin-left: -13u; text-align: center; font: 700 15.5u/26u var(--fd); color: var(--star); text-shadow: var(--halo); }
.hud-compass .card.n { color: #ffa597; }
.hud-compass .needle { position: absolute; left: 50%; top: -20u; width: 12u; height: 12u; margin-left: -6u; background: var(--brass2); filter: drop-shadow(0 1u 1u rgba(0,0,0,.7));
  -webkit-mask: var(--mk-star) center / contain no-repeat; mask: var(--mk-star) center / contain no-repeat; }
.hud-compass .needle::after { content: ''; position: absolute; left: 50%; top: 40u; margin-left: -4u; border: 4u solid transparent; border-top: 0; border-bottom: 6u solid var(--brass2); }
.hud-compass .mk { position: absolute; left: 0; top: 8u; width: 20u; height: 20u; margin-left: -10u; border-radius: 50%; background: radial-gradient(circle at 50% 35%, #26355c, #0d1328 75%);
  display: none; align-items: center; justify-content: center; font-size: 11.5u; box-shadow: 0 0 0 1.2u currentColor, 0 1u 3u rgba(0,0,0,.5); will-change: transform; }
.hud-compass .mk.on { display: flex; }
.hud-compass .mk.edge { opacity: .5; }

.hud-tr { position: absolute; right: 22u; top: 18u; display: flex; flex-direction: column; align-items: flex-end; }
.hud-tracker { position: relative; margin-top: 12u; width: 290u; padding: 11u 16u 11u 18u; text-align: left; color: var(--ink); border-radius: 4u 10u 10u 4u;
  background: linear-gradient(180deg, rgba(250,245,233,.94), rgba(236,224,198,.92)); box-shadow: inset 0 0 0 1u rgba(122,92,46,.45), inset 3u 0 0 var(--wine), 0 6u 16u rgba(4,6,16,.35);
  opacity: 0; transform: translateX(12u); transition: opacity .4s, transform .4s; text-shadow: none; }
.hud-tracker.on { opacity: 1; transform: none; }
.hud-tracker::before { content: ''; position: absolute; right: 12u; top: -7u; width: 14u; height: 26u; background: linear-gradient(90deg, #6a2231, var(--wine2) 48%, #74283a);
  clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%); }
.hud-tracker::after { content: ''; position: absolute; inset: 4u; border: 1u solid rgba(148,113,47,.28); border-radius: 2u 7u 7u 2u; pointer-events: none; }
.hud-tracker .tt { padding-right: 18u; font: 700 15.5u/1.35 var(--fd); letter-spacing: .04em; color: var(--ink); }
.hud-tracker .ob, .hud-tracker .pg, .hud-tracker .pb { transition: opacity .5s, max-height .5s, margin .5s; max-height: 80u; }
.hud-tracker .ob { margin-top: 4u; font: 400 15u/1.5 var(--fb); letter-spacing: .03em; color: var(--ink2); }
.hud-tracker .pg { margin-top: 3u; font: 700 12.5u/1.3 var(--fd); color: var(--brass3); letter-spacing: .04em; }
`);

export const PPD = 2.4;

export function createCompass(root) {
  const compass = el('div', 'hud-compass cg', root);
  const cwin = el('div', 'win', compass);
  const cctr = el('div', 'ctr', cwin);   // a 400u frame centred in the window: the bearing maths stays in its units
  const strip = el('div', 'strip', cctr);
  for (let a = -90; a <= 450; a += 15) {
    const x = (a + 90) * PPD;
    const n = ((a % 360) + 360) % 360;
    let e;
    if (n % 90 === 0) { const k = ['n', 'e', 's', 'w'][n / 90]; e = tel('span', 'card ' + k, strip, 'ui.compass.' + k); }
    else e = el('i', n % 45 === 0 ? 'tk m' : 'tk', strip);
    e.style.left = `calc(var(--u)*${x.toFixed(1)})`;
  }
  const compassMarks = el('div', '', cctr);
  el('i', 'needle', compass);
  let lastStripX = 1e9;

  function updateCompass(heading) {
    const u = UI.u;
    const x = Math.round((200 - (heading + 90) * PPD) * u * 2) / 2;
    if (x !== lastStripX) { lastStripX = x; strip.style.transform = `translate3d(${x}px,0,0)`; }
  }
  return { compassMarks, updateCompass };
}
