<?php
// Nastrizzata – gespeicherte Abende, Einladung per E-Mail und Bewertungen der Gäste
//
// POST {aktion:'anlegen', ...}  → Abend speichern, Mail mit Plan- und Einladungs-PDF an den Gastgeber
// GET  ?e=ID                    → öffentliche Daten für die Bewertungsseite (ohne E-Mail)
// POST {aktion:'bewerten', ...} → Bewertung eines Gastes speichern/ändern
// GET  ?e=ID&k=SCHLÜSSEL        → alles inkl. Bewertungen, nur für den Gastgeber
//
// Daten: daten/nastrizzaten/ID.json (per .htaccess gesperrt). Der Gastgeber-Schlüssel wird nur als Hash gespeichert.

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const ORDNER = __DIR__ . '/daten/nastrizzaten';
const SPERRE = __DIR__ . '/daten/nastrizzata-sperre.json';
const BASIS_URL = 'https://fruthzeug.de/projekte/nastrizza/';
const KRITERIEN = ['geschmack', 'knusprig', 'belag', 'optik', 'idee'];
const MAX_PDF = 1500000;        // Bytes je PDF
const MAX_ANLEGEN_IP = 5;       // pro Absender und Tag
const MAX_ANLEGEN_GESAMT = 60;  // insgesamt pro Tag
const MAX_GAESTE = 120;

function antwort($d, $code = 200) { http_response_code($code); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function sauber($t, $max) {
    $t = trim(preg_replace('/[\x00-\x09\x0B-\x1F\x7F]/u', '', str_replace("\r", '', (string) $t)));
    return mb_substr($t, 0, $max);
}
function einzeilig($t, $max) { return sauber(str_replace("\n", ' ', (string) $t), $max); }
function pfad($id) { return ORDNER . '/' . $id . '.json'; }
function idOk($id) { return is_string($id) && preg_match('/^[a-f0-9]{12}$/', $id); }

function lesen($id) {
    if (!idOk($id) || !is_file(pfad($id))) return null;
    $d = json_decode((string) file_get_contents(pfad($id)), true);
    return is_array($d) ? $d : null;
}

// Änderung unter Dateisperre; $f bekommt die Daten und gibt sie verändert zurück (oder null = abbrechen)
function aendern($id, callable $f) {
    $h = fopen(pfad($id), 'c+');
    if (!$h) return null;
    flock($h, LOCK_EX);
    $d = json_decode(stream_get_contents($h) ?: 'null', true);
    $neu = $f(is_array($d) ? $d : null);
    if (is_array($neu)) {
        ftruncate($h, 0); rewind($h);
        fwrite($h, json_encode($neu, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
        fflush($h);
    }
    flock($h, LOCK_UN); fclose($h);
    return $neu;
}

function oeffentlich($d) {
    return ['id' => $d['id'], 'gastgeber' => $d['gastgeber'], 'datum' => $d['datum'], 'zeit' => $d['zeit'], 'ort' => $d['ort'],
        'sorten' => $d['sorten'], 'kriterien' => KRITERIEN];
}

// Zähler gegen Missbrauch des Mailversands (gehashte IP mit Tagessalz)
function kontingent($art) {
    $heute = date('Y-m-d');
    $ip = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|nastrizzata|' . $heute);
    $s = is_file(SPERRE) ? (json_decode((string) file_get_contents(SPERRE), true) ?: []) : [];
    if (($s['tag'] ?? '') !== $heute) $s = ['tag' => $heute, 'ip' => [], 'gesamt' => 0];
    if ($art === 'pruefen') return ($s['ip'][$ip] ?? 0) < MAX_ANLEGEN_IP && $s['gesamt'] < MAX_ANLEGEN_GESAMT;
    $s['ip'][$ip] = ($s['ip'][$ip] ?? 0) + 1; $s['gesamt']++;
    @file_put_contents(SPERRE, json_encode($s));
    return true;
}

function pdfAusBase64($b64) {
    if (!is_string($b64) || $b64 === '') return null;
    $b64 = preg_replace('~^data:application/pdf[^,]*,~', '', $b64);
    if (strlen($b64) > MAX_PDF * 1.4) return null;
    $bin = base64_decode($b64, true);
    if ($bin === false || strlen($bin) > MAX_PDF || substr($bin, 0, 5) !== '%PDF-') return null;
    return $bin;
}

function mailMitAnhaengen($an, $betreff, $text, $anhaenge) {
    $grenze = 'nz' . bin2hex(random_bytes(10));
    $kopf = "From: Nastrizza fruthzeug.de <tasting@fruthzeug.de>\r\nMIME-Version: 1.0\r\n"
        . "Content-Type: multipart/mixed; boundary=\"$grenze\"";
    $body = "--$grenze\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
        . chunk_split(base64_encode($text)) . "\r\n";
    foreach ($anhaenge as $name => $inhalt) {
        $body .= "--$grenze\r\nContent-Type: application/pdf; name=\"$name\"\r\nContent-Transfer-Encoding: base64\r\n"
            . "Content-Disposition: attachment; filename=\"$name\"\r\n\r\n" . chunk_split(base64_encode($inhalt)) . "\r\n";
    }
    $body .= "--$grenze--\r\n";
    return @mail($an, mb_encode_mimeheader($betreff, 'UTF-8'), $body, $kopf);
}

if (!is_dir(ORDNER)) @mkdir(ORDNER, 0755, true);

// ---------- Lesen ----------
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $d = lesen($_GET['e'] ?? '');
    if (!$d) antwort(['fehler' => 'Diese Nastrizzata gibt es nicht (mehr).'], 404);
    $k = (string) ($_GET['k'] ?? '');
    if ($k !== '') {
        if (!preg_match('/^[a-f0-9]{32}$/', $k) || !hash_equals($d['schluessel'], hash('sha256', $k))) antwort(['fehler' => 'Der Gastgeber-Link stimmt nicht.'], 403);
        $o = oeffentlich($d);
        $o['bewertungen'] = array_values(array_map(function ($b) { return ['name' => $b['name'], 'zeit' => $b['zeit'], 'werte' => $b['werte'], 'platz' => $b['platz'] ?? new stdClass()]; }, (array) ($d['bewertungen'] ?? [])));
        antwort($o);
    }
    $o = oeffentlich($d);
    $gast = (string) ($_GET['gast'] ?? '');
    $bew = (array) ($d['bewertungen'] ?? []);
    if (preg_match('/^[a-f0-9]{16}$/', $gast) && isset($bew[$gast])) $o['meine'] = ['name' => $bew[$gast]['name'], 'werte' => $bew[$gast]['werte'], 'platz' => $bew[$gast]['platz'] ?? new stdClass()];
    $o['anzahlGaeste'] = count($bew);
    antwort($o);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') antwort(['fehler' => 'Nicht erlaubt.'], 405);
$ein = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($ein)) antwort(['fehler' => 'Ungültige Anfrage.'], 400);
$aktion = (string) ($ein['aktion'] ?? '');

// ---------- Anlegen und versenden ----------
if ($aktion === 'anlegen') {
    if (!empty($ein['webseite'])) antwort(['fehler' => 'Ungültige Anfrage.'], 400);
    $gastgeber = einzeilig($ein['gastgeber'] ?? '', 60);
    $email = trim((string) ($ein['email'] ?? ''));
    $datum = (string) ($ein['datum'] ?? '');
    $zeit = (string) ($ein['zeit'] ?? '');
    $ort = einzeilig($ein['ort'] ?? '', 120);
    if ($gastgeber === '') antwort(['fehler' => 'Bitte deinen Namen angeben.'], 400);
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n,;]/', $email) || strlen($email) > 120) antwort(['fehler' => 'Bitte eine gültige E-Mail-Adresse angeben.'], 400);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $datum)) antwort(['fehler' => 'Bitte ein Datum angeben.'], 400);
    if (!preg_match('/^\d{2}:\d{2}$/', $zeit)) $zeit = '19:00';
    if ($ort === '') antwort(['fehler' => 'Bitte angeben, wo die Nastrizzata stattfindet.'], 400);

    $sorten = [];
    foreach (array_slice((array) ($ein['sorten'] ?? []), 0, 26) as $s) {
        if (!is_array($s)) continue;
        $sorten[] = ['b' => einzeilig($s['b'] ?? '', 3), 'farbe' => preg_match('/^#[0-9a-f]{6}$/i', (string) ($s['farbe'] ?? '')) ? $s['farbe'] : '#c46a34',
            'name' => einzeilig($s['name'] ?? '', 140), 'zusatz' => einzeilig($s['zusatz'] ?? '', 200), 'n' => max(1, min(99, (int) ($s['n'] ?? 1)))];
    }
    if (!$sorten) antwort(['fehler' => 'Die Nastrizzata hat noch keine Sorten.'], 400);

    if (!kontingent('pruefen')) antwort(['fehler' => 'Heute wurden von hier schon genug Nastrizzaten verschickt. Bitte morgen noch einmal.'], 429);

    $id = bin2hex(random_bytes(6));
    $schluessel = bin2hex(random_bytes(16));
    $d = ['id' => $id, 'schluessel' => hash('sha256', $schluessel), 'gastgeber' => $gastgeber, 'email' => $email,
        'datum' => $datum, 'zeit' => $zeit, 'ort' => $ort, 'sorten' => $sorten, 'erstellt' => time(), 'mails' => 0, 'bewertungen' => new stdClass()];
    file_put_contents(pfad($id), json_encode($d, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX);
    kontingent('zaehlen');

    antwort(['ok' => true, 'id' => $id, 'schluessel' => $schluessel,
        'gastLink' => BASIS_URL . 'bewerten.html?e=' . $id, 'gastgeberLink' => BASIS_URL . 'ergebnis.html?e=' . $id . '&k=' . $schluessel]);
}

// ---------- Plan- und Einladungs-PDF an den Gastgeber schicken (nur mit Gastgeber-Schlüssel, höchstens 3×) ----------
if ($aktion === 'versenden') {
    $id = (string) ($ein['e'] ?? '');
    $schluessel = (string) ($ein['k'] ?? '');
    $d = lesen($id);
    if (!$d || !preg_match('/^[a-f0-9]{32}$/', $schluessel) || !hash_equals($d['schluessel'], hash('sha256', $schluessel))) antwort(['fehler' => 'Nicht erlaubt.'], 403);
    if (($d['mails'] ?? 0) >= 3) antwort(['fehler' => 'Diese Nastrizzata wurde schon mehrfach verschickt.'], 429);
    $plan = pdfAusBase64($ein['plan_pdf'] ?? '');
    $einladung = pdfAusBase64($ein['einladung_pdf'] ?? '');
    if (!$plan || !$einladung) antwort(['fehler' => 'Die PDFs konnten nicht übertragen werden.'], 400);
    aendern($id, function ($x) { if ($x) $x['mails'] = ($x['mails'] ?? 0) + 1; return $x; });

    $gastLink = BASIS_URL . 'bewerten.html?e=' . $id;
    $gastgeberLink = BASIS_URL . 'ergebnis.html?e=' . $id . '&k=' . $schluessel;
    $tag = date('d.m.Y', strtotime($d['datum']));
    $text = "Hallo {$d['gastgeber']},\n\n"
        . "deine Nastrizzata am $tag um {$d['zeit']} Uhr ({$d['ort']}) ist gespeichert.\n\n"
        . "Im Anhang:\n- nastrizzata-plan.pdf: Ablauf, Einkaufsliste und Zeitplan\n- nastrizzata-einladung.pdf: zum Weiterschicken an deine Gäste\n\n"
        . "LINK FÜR DEINE GÄSTE (steht auch in der Einladung):\n$gastLink\n"
        . "Damit gibt jeder seinen Namen ein und bewertet jede Nastrizza nach fünf Kriterien, mit Kommentar.\n\n"
        . "DEIN GASTGEBER-LINK (nur für dich, nicht weitergeben):\n$gastgeberLink\n"
        . "Dort siehst du die Gesamtbewertung und kannst sie als PDF herunterladen und an alle schicken.\n\n"
        . "Viel Spaß und croccante sempre!\n\n"
        . "Diese E-Mail wurde über https://fruthzeug.de/projekte/nastrizza/ angefordert.";
    $gesendet = mailMitAnhaengen($d['email'], 'Deine Nastrizzata am ' . $tag, $text,
        ['nastrizzata-plan.pdf' => $plan, 'nastrizzata-einladung.pdf' => $einladung]);
    antwort(['ok' => true, 'mail' => (bool) $gesendet]);
}

// ---------- Bewerten ----------
if ($aktion === 'bewerten') {
    $id = (string) ($ein['e'] ?? '');
    if (!lesen($id)) antwort(['fehler' => 'Diese Nastrizzata gibt es nicht (mehr).'], 404);
    $gast = (string) ($ein['gast'] ?? '');
    if (!preg_match('/^[a-f0-9]{16}$/', $gast)) antwort(['fehler' => 'Ungültige Anfrage.'], 400);
    $name = einzeilig($ein['name'] ?? '', 40);
    if ($name === '') antwort(['fehler' => 'Bitte deinen Namen angeben.'], 400);
    $werteEin = is_array($ein['werte'] ?? null) ? $ein['werte'] : [];
    $platzEin = is_array($ein['platz'] ?? null) ? $ein['platz'] : [];

    $ergebnis = aendern($id, function ($d) use ($gast, $name, $werteEin, $platzEin) {
        if (!$d) return null;
        $buchst = array_column($d['sorten'], 'b');
        $werte = [];
        foreach ($werteEin as $b => $w) {
            if (!in_array($b, $buchst, true) || !is_array($w)) continue;
            $eintrag = [];
            foreach (KRITERIEN as $k) { $v = (int) ($w[$k] ?? 0); if ($v >= 1 && $v <= 5) $eintrag[$k] = $v; }
            $t = sauber($w['text'] ?? '', 600);
            if ($t !== '') $eintrag['text'] = $t;
            if ($eintrag) $werte[$b] = $eintrag;
        }
        $bew = (array) ($d['bewertungen'] ?? []);
        if (!isset($bew[$gast]) && count($bew) >= MAX_GAESTE) return null;
        // Favoriten und Verlierer des Gastes: jedes Symbol höchstens einmal, jede Sorte höchstens ein Symbol
        $platz = []; $vergeben = [];
        foreach (['gold', 'silber', 'bronze', 'laterne'] as $sym) {
            $b = (string) ($platzEin[$sym] ?? '');
            if ($b !== '' && in_array($b, $buchst, true) && !isset($vergeben[$b])) { $platz[$sym] = $b; $vergeben[$b] = 1; }
        }
        $bew[$gast] = ['name' => $name, 'zeit' => time(), 'werte' => (object) $werte, 'platz' => (object) $platz];
        $d['bewertungen'] = $bew;
        return $d;
    });
    if (!$ergebnis) antwort(['fehler' => 'Speichern nicht möglich.'], 400);
    antwort(['ok' => true]);
}

antwort(['fehler' => 'Unbekannte Aktion.'], 400);
