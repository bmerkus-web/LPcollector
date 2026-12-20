// De foto van het vak als brede strook: zo ingezoomd dat elke rug een paar
// vingers breed is. De rug in het midden is de plaat vooraan in de bak; slepen
// over de foto bladert mee. De schuine rand van elke rug komt uit de foto zelf.
import { xOpHoogte } from './ruggen.js';

const SVG = 'http://www.w3.org/2000/svg';
const RUG_PX = 10;
const STREEP = 12;

export class Panorama {
  constructor(el, { bijSlepen = () => {}, bijLos = () => {} } = {}) {
    this.el = el;
    this.bijSlepen = bijSlepen;
    this.bijLos = bijLos;
    this.baan = document.createElement('div');
    this.baan.className = 'baan';
    this.img = document.createElement('img');
    this.img.alt = '';
    this.img.draggable = false;
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.donker = document.createElementNS(SVG, 'path');
    this.donker.setAttribute('class', 'donker');
    this.donker.setAttribute('fill-rule', 'evenodd');
    this.rand = document.createElementNS(SVG, 'polygon');
    this.rand.setAttribute('class', 'rand');
    this.svg.append(this.donker, this.rand);
    this.baan.append(this.img, this.svg);
    this.strook = document.createElement('div');
    this.strook.className = 'strook';
    const boven = document.createElement('i');
    boven.className = 'pijl boven';
    const onder = document.createElement('i');
    onder.className = 'pijl onder';
    el.replaceChildren(this.baan, this.strook, boven, onder);
    this.fotoId = null;
    this.x = 0;
    this.koppel();
  }

  // foto: {id, url, breedte, hoogte, bereik}; ruggen: [{id, status, box}] van links naar rechts.
  toon(foto, ruggen) {
    this.ruggen = ruggen;
    const nieuw = this.fotoId !== foto.id;
    this.fotoId = foto.id;
    this.foto = foto;
    const bereik = foto.bereik ?? { boven: 0, onder: foto.hoogte, midden: foto.hoogte / 2 };
    this.midden = bereik.midden;
    const breedtes = ruggen.map((r) => r.box.x_rechts - r.box.x_links).sort((a, b) => a - b);
    const mediaan = breedtes[breedtes.length >> 1] || foto.breedte / 40;
    // De fotostrook is de hoogte van het element min het statusstreepje eronder.
    const hoogte = (this.el.clientHeight || 176) - STREEP;
    // Zo ver inzoomen dat een rug RUG_PX breed is, maar de strook altijd gevuld.
    this.schaal = Math.max(RUG_PX / mediaan, hoogte / (bereik.onder - bereik.boven || foto.hoogte), this.el.clientWidth / foto.breedte);
    const s = this.schaal;
    if (nieuw) this.img.src = foto.url;
    Object.assign(this.baan.style, { width: `${foto.breedte * s}px`, height: `${foto.hoogte * s}px` });
    this.strook.style.width = `${foto.breedte * s}px`;
    this.el.style.setProperty('--top', `${(hoogte / 2 - this.midden * s).toFixed(1)}px`);
    this.svg.setAttribute('viewBox', `0 0 ${foto.breedte} ${foto.hoogte}`);
    // Het statusstreepje per rug, op de plek van de rug.
    this.strook.replaceChildren(...ruggen.map((r) => {
      const i = document.createElement('i');
      i.className = r.status;
      i.style.left = `${(r.box.x_links / foto.breedte) * 100}%`;
      i.style.width = `${((r.box.x_rechts - r.box.x_links) / foto.breedte) * 100}%`;
      return i;
    }));
  }

  // De rug die vooraan staat oplichten; de rest iets donkerder.
  markeer(id) {
    const r = this.ruggen?.find((x) => x.id === id);
    for (const [i, el] of [...this.strook.children].entries()) el.classList.toggle('doel', this.ruggen[i]?.id === id);
    if (!r) {
      this.rand.setAttribute('points', '');
      this.donker.setAttribute('d', '');
      return;
    }
    const b = r.box;
    const hl = b.helling_links ?? 0;
    const hr = b.helling_rechts ?? 0;
    const h = this.foto.hoogte;
    const m = this.midden;
    const p = [
      [xOpHoogte({ x: b.x_links, helling: hl }, 0, m), 0],
      [xOpHoogte({ x: b.x_rechts, helling: hr }, 0, m), 0],
      [xOpHoogte({ x: b.x_rechts, helling: hr }, h, m), h],
      [xOpHoogte({ x: b.x_links, helling: hl }, h, m), h],
    ].map(([x, y]) => `${x.toFixed(1)},${y}`);
    this.rand.setAttribute('points', p.join(' '));
    this.donker.setAttribute('d', `M0,0H${this.foto.breedte}V${h}H0Z M${p.join(' L')}Z`);
  }

  // Zet x (fotopixels, op de middelste rij) in het midden van de strook. Aan de
  // randen van de foto blijft de foto staan en schuiven de pijltjes naar de rug.
  centreer(x, glad = false) {
    this.x = x;
    const breed = this.el.clientWidth;
    const tx = Math.min(0, Math.max(breed - this.foto.breedte * this.schaal, breed / 2 - x * this.schaal));
    this.el.classList.toggle('glad', glad);
    this.el.style.setProperty('--x', `${tx.toFixed(1)}px`);
    this.el.style.setProperty('--pijl', `${(x * this.schaal + tx).toFixed(1)}px`);
  }

  koppel() {
    let start = null;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !this.foto) return;
      start = { x: e.clientX, fotoX: this.x, bewogen: false };
      this.el.setPointerCapture(e.pointerId);
      this.el.classList.add('sleept');
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (Math.abs(dx) > 4) start.bewogen = true;
      if (!start.bewogen) return;
      const x = Math.max(0, Math.min(this.foto.breedte, start.fotoX - dx / this.schaal));
      this.centreer(x);
      this.bijSlepen(x);
    });
    const los = (e) => {
      if (!start) return;
      this.el.classList.remove('sleept');
      // Een tik op de foto: naar de rug die je aantikt.
      if (!start.bewogen) {
        const r = this.el.getBoundingClientRect();
        const tx = parseFloat(this.el.style.getPropertyValue('--x')) || 0;
        const x = (e.clientX - r.left - tx) / this.schaal;
        this.bijSlepen(Math.max(0, Math.min(this.foto.breedte, x)));
      }
      start = null;
      this.bijLos();
    };
    this.el.addEventListener('pointerup', los);
    this.el.addEventListener('pointercancel', los);
  }
}
