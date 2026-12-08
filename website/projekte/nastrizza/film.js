// Ältere, zwischengespeicherte Seitenversionen laden diese Datei. Sie macht absichtlich nichts,
// damit der alte, schwere Film den Browser nicht mehr einfrieren kann. Der Film liegt jetzt in film2.js.
(function () {
  var f = document.getElementById('film');
  if (f) {
    var t = f.querySelector('.film-uz');
    if (t) t.textContent = 'Bitte die Seite einmal neu laden, um den Film zu sehen.';
  }
})();
