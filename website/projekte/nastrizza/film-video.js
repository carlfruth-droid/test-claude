// Nastrizza – der Film als vorgerendertes Video (per Raymarching berechnet), mit Kapiteln und Untertiteln.
(function () {
  'use strict';
  var KAP = [
    { d: 6, titel: 'Kneten', text: 'Mehl, Wasser, Salz, Olivenöl und Hefe zu einem glatten Teig verkneten.' },
    { d: 7, titel: 'Walzen', text: 'Durch die Nudelmaschine bis Stufe 4: eine Bahn von 1,30 m, 14 cm breit, etwa 1,8 mm dünn.' },
    { d: 7, titel: 'Auf Länge schneiden', text: 'Aus der Bahn werden 35-cm-Stücke. Der Rest wird eine Nastrolla.' },
    { d: 9, titel: 'Belegen', text: 'Vier Sorten: Margherita, Salami, Zucchini-Ziegenkäse, Schinken-Pilze.' },
    { d: 6, titel: 'Einschießen', text: 'Mit dem Schieber auf den heißen Stein, ein kurzer Ruck, und sie liegt.' },
    { d: 6, titel: 'Backen', text: '3 bis 5 Minuten. Der Käse schmilzt, die Ränder werden knusprig.' },
    { d: 5, titel: 'Rausholen', text: 'Schieber drunter und raus damit.' },
    { d: 6, titel: 'Finishing', text: 'Basilikum, Grana und Rucola erst nach dem Backen.' },
    { d: 8, titel: 'Schneiden & Genießen', text: 'In Stücke schneiden, und schon greift jeder zu.' },
    { d: 7, titel: 'Bewerten', text: 'Bei der Nastrizzata vergibt jeder seine Sterne und Medaillen.' }
  ];
  var START = [], GES = 0;
  KAP.forEach(function (k) { START.push(GES); GES += k.d; });
  function init() {
    var h = document.getElementById('film'); if (!h) return;
    var v = h.querySelector('video'), ut = h.querySelector('.film-ut'), uz = h.querySelector('.film-uz'),
        kapEl = h.querySelector('.film-kap'), knopf = h.querySelector('.film-play'), uhr = h.querySelector('.film-uhr');
    var akt = -1;
    function kapitel(t) { var k = 0; while (k < KAP.length - 1 && t >= START[k + 1]) k++; return k; }
    function ui() {
      var t = v.currentTime || 0, k = kapitel(t);
      if (k !== akt) {
        akt = k; ut.textContent = KAP[k].titel; uz.textContent = KAP[k].text;
        Array.prototype.forEach.call(kapEl.children, function (b, i) { b.setAttribute('aria-current', i === k ? 'true' : 'false'); });
      }
      var s = Math.floor(t), g = Math.round(v.duration || GES);
      uhr.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' / ' + Math.floor(g / 60) + ':' + String(g % 60).padStart(2, '0');
    }
    KAP.forEach(function (k, i) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = (i + 1) + ' ' + k.titel;
      b.onclick = function () { v.currentTime = START[i] + 0.05; v.play(); };
      kapEl.appendChild(b);
    });
    function umschalten() { if (v.paused) v.play(); else v.pause(); }
    knopf.addEventListener('click', umschalten);
    v.addEventListener('click', umschalten);
    v.addEventListener('play', function () { knopf.textContent = 'Pause'; knopf.setAttribute('aria-pressed', 'true'); });
    v.addEventListener('pause', function () { knopf.textContent = 'Abspielen'; knopf.setAttribute('aria-pressed', 'false'); });
    v.addEventListener('timeupdate', ui);
    v.addEventListener('loadedmetadata', ui);
    new IntersectionObserver(function (e) { if (!e[0].isIntersecting && !v.paused) v.pause(); }, { threshold: 0.2 }).observe(h);
    ui();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
