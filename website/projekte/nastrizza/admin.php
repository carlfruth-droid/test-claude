<?php
// Nastrizza – Kommentare verwalten (ausbessern, löschen, Datum/Reihenfolge ändern)
// Zugang: wer in TasteLog als Admin angemeldet ist (gleiches Cookie wie die Finanzzentrale).

const DATEI = __DIR__ . '/daten/kommentare.json';
const TASTELOG = __DIR__ . '/../champagner/daten/bewertungen.json';

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Cache-Control: no-store');
header('Referrer-Policy: same-origin');

session_set_cookie_params(['lifetime' => 0, 'path' => '/projekte/nastrizza/', 'secure' => !empty($_SERVER['HTTPS']), 'httponly' => true, 'samesite' => 'Strict']);
session_name('NASTRIZZAADMIN');
session_start();

function e($t) { return htmlspecialchars((string) $t, ENT_QUOTES, 'UTF-8'); }

function istAdmin() {
    $token = (string) ($_COOKIE['benutzer'] ?? '');
    if (!preg_match('/^[a-f0-9]{32}$/', $token) || !is_file(TASTELOG)) return false;
    $d = json_decode((string) file_get_contents(TASTELOG), true);
    foreach (($d['benutzer'] ?? []) as $b) {
        if (is_array($b) && !empty($b['admin']) && hash_equals((string) ($b['token'] ?? ''), $token)) return true;
    }
    return false;
}

function csrf() {
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
    return $_SESSION['csrf'];
}

function lesen() {
    if (!is_file(DATEI)) return [];
    $d = json_decode((string) file_get_contents(DATEI), true);
    return is_array($d) ? $d : [];
}

// Änderung unter Dateisperre
function aendern(callable $f) {
    if (!is_dir(dirname(DATEI))) @mkdir(dirname(DATEI), 0755, true);
    $h = fopen(DATEI, 'c+');
    if (!$h) return false;
    flock($h, LOCK_EX);
    $liste = json_decode(stream_get_contents($h) ?: '[]', true);
    if (!is_array($liste)) $liste = [];
    $liste = $f($liste);
    ftruncate($h, 0); rewind($h);
    fwrite($h, json_encode(array_values($liste), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    fflush($h); flock($h, LOCK_UN); fclose($h);
    return true;
}

function textSauber($t, $max) {
    $t = trim(preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', '', str_replace("\r", '', (string) $t)));
    return mb_substr($t, 0, $max);
}

function seite($titel, $inhalt) {
    echo '<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        . '<meta name="robots" content="noindex, nofollow"><title>' . e($titel) . '</title><style>'
        . ':root{--bg:#141210;--panel:#1c1916;--text:#ece7df;--muted:#a39a8c;--accent:#c46a34;--border:#2c2825;--rot:#d9684f}'
        . '*{box-sizing:border-box;margin:0;padding:0}body{font-family:Georgia,serif;background:var(--bg);color:var(--text);line-height:1.6}'
        . 'main{max-width:46rem;margin:0 auto;padding:1.5rem 1rem 4rem}a{color:var(--accent)}h1{font-weight:normal;font-size:1.6rem;margin:.6rem 0 .3rem}'
        . '.hinweis{color:var(--muted);font-size:.92rem}.meldung{background:var(--panel);border:1px solid var(--accent);border-radius:10px;padding:.5rem .8rem;margin:1rem 0}'
        . 'form.k{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:.9rem 1rem;margin-top:.8rem;display:grid;gap:.55rem}'
        . '.reihe{display:grid;grid-template-columns:1fr 7rem 12.5rem;gap:.5rem}@media(max-width:34rem){.reihe{grid-template-columns:1fr 1fr}.reihe label:first-child{grid-column:1/3}}'
        . 'label{display:flex;flex-direction:column;gap:.2rem;color:var(--muted);font-size:.85rem}'
        . 'input,select,textarea{font:inherit;font-size:.98rem;color:var(--text);background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:.4rem .5rem}'
        . 'textarea{min-height:5rem;resize:vertical}.knoepfe{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center}'
        . 'button{font:inherit;cursor:pointer;border-radius:999px;padding:.35rem 1rem;border:1px solid var(--border);background:transparent;color:var(--text)}'
        . 'button.speichern{background:var(--accent);border-color:var(--accent);color:#1a120c}button.loeschen{border-color:var(--rot);color:var(--rot)}'
        . '.nr{color:var(--muted);font-size:.82rem}.st{color:#e8b04a}'
        . '</style></head><body><main><p><a href="./">&#8592; zur Nastrizza-Seite</a></p>' . $inhalt . '</main></body></html>';
    exit;
}

if (!istAdmin()) {
    http_response_code(403);
    seite('Nastrizza – Admin', '<h1>Kommentare verwalten</h1><p>Dafür musst du in <a href="/projekte/champagner/">TasteLog</a> als Admin angemeldet sein. '
        . 'Danach diese Seite neu laden.</p>');
}

// Aktionen (nur POST mit gültigem CSRF-Token)
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals(csrf(), (string) ($_POST['csrf'] ?? ''))) {
        $_SESSION['meldung'] = 'Sitzung abgelaufen, bitte noch einmal.';
    } else {
        $id = (string) ($_POST['id'] ?? '');
        $aktion = (string) ($_POST['aktion'] ?? '');
        if ($aktion === 'loeschen') {
            aendern(function ($l) use ($id) { return array_filter($l, function ($k) use ($id) { return ($k['id'] ?? '') !== $id; }); });
            $_SESSION['meldung'] = 'Kommentar gelöscht.';
        } elseif ($aktion === 'speichern') {
            $name = textSauber($_POST['name'] ?? '', 40);
            $text = textSauber($_POST['text'] ?? '', 1000);
            $sterne = max(1, min(5, (int) ($_POST['sterne'] ?? 5)));
            $zeit = strtotime((string) ($_POST['zeit'] ?? ''));
            if ($name === '' || $text === '') {
                $_SESSION['meldung'] = 'Name und Text dürfen nicht leer sein.';
            } else {
                aendern(function ($l) use ($id, $name, $text, $sterne, $zeit) {
                    foreach ($l as &$k) {
                        if (($k['id'] ?? '') === $id) {
                            $k['name'] = $name; $k['text'] = $text; $k['sterne'] = $sterne;
                            if ($zeit) $k['zeit'] = $zeit;
                        }
                    }
                    return $l;
                });
                $_SESSION['meldung'] = 'Gespeichert.';
            }
        }
    }
    header('Location: admin.php' . (!empty($_POST['id']) ? '#k-' . rawurlencode((string) $_POST['id']) : ''), true, 303);
    exit;
}

date_default_timezone_set('Europe/Berlin');
$liste = lesen();
usort($liste, function ($a, $b) { return $b['zeit'] <=> $a['zeit']; });
$html = '<h1>Kommentare verwalten</h1><p class="hinweis">' . count($liste) . ' Kommentare, neueste zuerst wie auf der Seite. '
    . 'Die Reihenfolge ergibt sich aus dem Datum: ein späteres Datum rückt einen Kommentar nach oben.</p>';
if (!empty($_SESSION['meldung'])) { $html .= '<p class="meldung">' . e($_SESSION['meldung']) . '</p>'; unset($_SESSION['meldung']); }
if (!$liste) $html .= '<p class="hinweis" style="margin-top:1rem">Noch keine Kommentare.</p>';
foreach ($liste as $i => $k) {
    $id = e($k['id'] ?? '');
    $opt = '';
    for ($s = 5; $s >= 1; $s--) $opt .= '<option value="' . $s . '"' . ((int) $k['sterne'] === $s ? ' selected' : '') . '>' . str_repeat('★', $s) . '</option>';
    $html .= '<form class="k" method="post" id="k-' . $id . '">'
        . '<div class="nr">Platz ' . ($i + 1) . ' · <span class="st">' . str_repeat('★', (int) $k['sterne']) . '</span></div>'
        . '<input type="hidden" name="csrf" value="' . e(csrf()) . '"><input type="hidden" name="id" value="' . $id . '">'
        . '<div class="reihe"><label>Name<input name="name" maxlength="40" value="' . e($k['name']) . '" required></label>'
        . '<label>Sterne<select name="sterne">' . $opt . '</select></label>'
        . '<label>Datum<input type="datetime-local" name="zeit" value="' . e(date('Y-m-d\TH:i', (int) $k['zeit'])) . '"></label></div>'
        . '<label>Text<textarea name="text" maxlength="1000" required>' . e($k['text']) . '</textarea></label>'
        . '<div class="knoepfe"><button class="speichern" name="aktion" value="speichern">Speichern</button>'
        . '<button class="loeschen" name="aktion" value="loeschen" formnovalidate onclick="return confirm(\'Diesen Kommentar wirklich löschen?\')">Löschen</button></div>'
        . '</form>';
}
seite('Nastrizza – Kommentare verwalten', $html);
