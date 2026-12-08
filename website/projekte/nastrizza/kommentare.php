<?php
// Nastrizza – Kommentare mit Sternebewertung
// GET  → alle Kommentare als JSON (neueste zuerst) plus Durchschnitt
// POST → neuen Kommentar speichern (Name, Sterne 1–5, Text)
// Die Daten liegen in daten/kommentare.json (per .htaccess nicht direkt abrufbar).

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const DATEI = __DIR__ . '/daten/kommentare.json';
const SPERRE = __DIR__ . '/daten/sperre.json';
const MAX_NAME = 40;
const MAX_TEXT = 1000;
const ABSTAND_SEK = 120;      // ein Kommentar pro Absender alle 2 Minuten
const MIN_FORMULARZEIT = 4;   // Sekunden zwischen Laden und Absenden (gegen Bots)

function antwort($daten, $code = 200) {
    http_response_code($code);
    echo json_encode($daten, JSON_UNESCAPED_UNICODE);
    exit;
}

function lesen() {
    if (!is_file(DATEI)) return [];
    $d = json_decode((string) file_get_contents(DATEI), true);
    return is_array($d) ? $d : [];
}

function oeffentlich($liste) {
    usort($liste, function ($a, $b) { return $b['zeit'] <=> $a['zeit']; });
    $summe = 0;
    foreach ($liste as $k) $summe += $k['sterne'];
    $n = count($liste);
    return [
        'anzahl' => $n,
        'schnitt' => $n ? round($summe / $n, 1) : 0,
        'kommentare' => array_map(function ($k) {
            return ['name' => $k['name'], 'sterne' => $k['sterne'], 'text' => $k['text'], 'zeit' => $k['zeit']];
        }, $liste),
    ];
}

function textSauber($t, $max) {
    $t = trim(preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', '', (string) $t));
    $t = preg_replace("/\n{3,}/", "\n\n", str_replace("\r", '', $t));
    return mb_substr($t, 0, $max);
}

if (!is_dir(__DIR__ . '/daten')) @mkdir(__DIR__ . '/daten', 0755, true);

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    antwort(oeffentlich(lesen()));
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') antwort(['fehler' => 'Nicht erlaubt.'], 405);

$ein = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($ein)) antwort(['fehler' => 'Ungültige Anfrage.'], 400);

// Honeypot: dieses Feld ist für Menschen unsichtbar
if (!empty($ein['webseite'])) antwort(['ok' => true]);
// Zu schnell abgeschickt → vermutlich Bot
$geladen = (int) ($ein['geladen'] ?? 0);
if ($geladen && (time() - intdiv($geladen, 1000)) < MIN_FORMULARZEIT) antwort(['fehler' => 'Bitte kurz warten und noch einmal absenden.'], 429);

$name = textSauber($ein['name'] ?? '', MAX_NAME);
$text = textSauber($ein['text'] ?? '', MAX_TEXT);
$sterne = (int) ($ein['sterne'] ?? 0);
if ($name === '') antwort(['fehler' => 'Bitte einen Namen angeben.'], 400);
if ($sterne < 1 || $sterne > 5) antwort(['fehler' => 'Bitte 1 bis 5 Sterne vergeben.'], 400);
if (mb_strlen($text) < 3) antwort(['fehler' => 'Bitte einen kurzen Kommentar schreiben.'], 400);
if (preg_match_all('~https?://~i', $text) > 1) antwort(['fehler' => 'Bitte höchstens einen Link.'], 400);

// Zeitsperre pro Absender (nur ein Hash der IP, Tagessalz, nichts Personenbezogenes gespeichert)
$absender = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|nastrizza|' . date('Y-m-d'));

$h = fopen(DATEI, 'c+');
if (!$h) antwort(['fehler' => 'Speichern gerade nicht möglich.'], 500);
flock($h, LOCK_EX);
$inhalt = stream_get_contents($h);
$liste = json_decode($inhalt ?: '[]', true);
if (!is_array($liste)) $liste = [];

$sperre = is_file(SPERRE) ? (json_decode((string) file_get_contents(SPERRE), true) ?: []) : [];
$jetzt = time();
foreach ($sperre as $k => $t) if ($jetzt - $t > 86400) unset($sperre[$k]);
if (isset($sperre[$absender]) && $jetzt - $sperre[$absender] < ABSTAND_SEK) {
    flock($h, LOCK_UN); fclose($h);
    antwort(['fehler' => 'Du hast gerade schon kommentiert. Bitte in ein paar Minuten noch einmal.'], 429);
}

$liste[] = ['id' => bin2hex(random_bytes(6)), 'name' => $name, 'sterne' => $sterne, 'text' => $text, 'zeit' => $jetzt];
if (count($liste) > 2000) $liste = array_slice($liste, -2000);

ftruncate($h, 0); rewind($h);
fwrite($h, json_encode($liste, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
fflush($h);
flock($h, LOCK_UN); fclose($h);

$sperre[$absender] = $jetzt;
@file_put_contents(SPERRE, json_encode($sperre));

antwort(oeffentlich($liste));
