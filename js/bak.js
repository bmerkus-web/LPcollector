// De platenbak: kaften staan achter elkaar, de voorste rechtop. Slepen (omlaag
// of naar links) slaat de voorste naar je toe om en brengt de volgende naar voren.
// De positie is een kommagetal, zodat alles meebeweegt met je vinger.
import { kaftStand } from './kaft.js';

const PX_PER_KAFT = { y: 70, x: 90 };

// Dezelfde stand, maar zijwaarts: wat nog achter zit staat rechts en iets hoger,
// de voorste zwaait naar links weg.
function opzijStand(s) {
  // De voorste komt dichter naar je toe (groter), de rest staat vlak erachter.
  const VOORUIT = 110;
  const voor = s.draai < 4;
  if (voor) {
    const slag = Math.min(1, (4 - s.draai) / 82);
    const uit = Math.max(0, s.y - 30) / 90;
    return `translate3d(${(-(slag * 170 + uit * 200)).toFixed(1)}px, 0, ${(VOORUIT * (1 - slag) + slag * 30).toFixed(1)}px) rotateY(${(slag * 62).toFixed(1)}deg)`;
  }
  const a = -s.y / 13;
  const z = VOORUIT * Math.max(0, 1 - a) + s.z * 0.5;
  return `translate3d(${(Math.min(a, 1) * 46 + Math.max(0, a - 1) * 30).toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${(-Math.min(a, 1) * 4).toFixed(1)}deg)`;
}

export class Bak {
  constructor(el, { bijPositie = () => {}, bijWissel = () => {}, bijTik = () => {} } = {}) {
    this.el = el;
    this.kaften = [];
    this.f = 0;
    this.bijPositie = bijPositie;
    this.bijWissel = bijWissel;
    this.bijTik = bijTik;
    this.huidig = -1;
    this.anim = 0;
    // omlaag: de voorste klapt naar je toe; opzij: de voorste zwaait opzij weg.
    this.richting = 'omlaag';
    this.koppel();
  }

  // Nieuwe rij kaften (elementen), en waar we beginnen.
  zet(kaften, index = 0) {
    this.el.replaceChildren(...kaften);
    this.kaften = kaften;
    this.f = Math.max(0, Math.min(kaften.length - 1, index));
    this.huidig = -1;
    this.teken();
  }

  get index() {
    return Math.round(this.f);
  }

  // Naar een kaft, met een korte glijbeweging of meteen.
  ga(index, glad = true) {
    const doel = Math.max(0, Math.min(this.kaften.length - 1, index));
    cancelAnimationFrame(this.anim);
    if (!glad || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.f = doel;
      this.teken();
      return;
    }
    const van = this.f;
    const begin = performance.now();
    const duur = Math.min(600, 220 + Math.abs(doel - van) * 40);
    const stap = (nu) => {
      const t = Math.min(1, (nu - begin) / duur);
      const e = 1 - (1 - t) ** 3;
      this.f = van + (doel - van) * e;
      this.teken();
      if (t < 1) this.anim = requestAnimationFrame(stap);
    };
    this.anim = requestAnimationFrame(stap);
  }

  zetRichting(richting) {
    this.richting = richting === 'opzij' ? 'opzij' : 'omlaag';
    this.el.dataset.richting = this.richting;
    this.teken(false);
  }

  // Zonder animatie op een kommagetal zetten (bijvoorbeeld vanuit de foto).
  zetPositie(f) {
    cancelAnimationFrame(this.anim);
    this.f = Math.max(-0.45, Math.min(this.kaften.length - 0.55, f));
    this.teken(false);
  }

  teken(melden = true) {
    const n = this.kaften.length;
    for (let i = 0; i < n; i++) {
      const k = this.kaften[i];
      const s = kaftStand(i - this.f);
      if (!s) {
        if (!k.hidden) k.hidden = true;
        continue;
      }
      k.hidden = false;
      k.style.transform = this.richting === 'opzij' ? opzijStand(s) : `translate3d(0, ${s.y.toFixed(1)}px, ${s.z.toFixed(1)}px) rotateX(${s.draai.toFixed(1)}deg)`;
      k.style.filter = s.licht < 1 ? `brightness(${s.licht.toFixed(2)})` : '';
      k.style.opacity = s.zicht < 1 ? s.zicht.toFixed(2) : '';
      k.style.zIndex = String(1000 - Math.round((i - this.f) * 10));
      k.classList.toggle('vooraan', i === this.index);
    }
    if (melden) this.bijPositie(this.f);
    if (this.index !== this.huidig && n) {
      this.huidig = this.index;
      this.bijWissel(this.huidig);
    }
  }

  koppel() {
    let start = null;
    let as = null;
    let laatste = null;
    let snelheid = 0;
    const el = this.el;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      cancelAnimationFrame(this.anim);
      start = { x: e.clientX, y: e.clientY, f: this.f, t: performance.now() };
      laatste = { f: this.f, t: start.t };
      as = null;
      snelheid = 0;
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!as) {
        if (Math.hypot(dx, dy) < 8) return;
        // Alleen de gekozen richting telt: omlaag of opzij.
        as = this.richting === 'opzij' ? 'x' : 'y';
        el.setPointerCapture(e.pointerId);
        el.classList.add('sleept');
      }
      const delta = as === 'y' ? dy / PX_PER_KAFT.y : -dx / PX_PER_KAFT.x;
      this.zetPositie(start.f + delta);
      this.bijPositie(this.f);
      const nu = performance.now();
      if (nu - laatste.t > 16) {
        snelheid = (this.f - laatste.f) / (nu - laatste.t);
        laatste = { f: this.f, t: nu };
      }
    });
    const los = (e) => {
      if (!start) return;
      const was = as;
      start = null;
      el.classList.remove('sleept');
      if (!was) {
        // Een tik: op de voorste opent de plaat, op een kaft erachter ga je erheen.
        const k = e.target.closest?.('[data-i]');
        if (k) {
          const i = Number(k.dataset.i);
          if (i === this.index) this.bijTik(i, e);
          else this.ga(i);
        }
        return;
      }
      // Wat vaart erin houden, dan op de dichtstbijzijnde kaft.
      this.ga(Math.round(this.f + Math.max(-6, Math.min(6, snelheid * 220))));
    };
    el.addEventListener('pointerup', los);
    el.addEventListener('pointercancel', los);
    let wielTik = 0;
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zetPositie(this.f + (e.deltaY + e.deltaX) / 120);
      this.bijPositie(this.f);
      clearTimeout(wielTik);
      wielTik = setTimeout(() => this.ga(Math.round(this.f)), 140);
    }, { passive: false });
  }
}
