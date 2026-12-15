import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import SeoMeta from '../components/SeoMeta';
import './LegalPage.css';
import { CANDLE_ROOM_NAME } from '../utils/candleRoom';
import { useRegion } from '../hooks/useRegion';
import { homePathFor } from '../utils/regionRouting';
import { DEFAULT_INSTAGRAM_HANDLE, instagramChannels, instagramProfileUrl } from '../utils/regions';
import { TERMS_LAST_UPDATED } from '../utils/terms';

// Dark launch: the per-region wording and the channel list only appear once at
// least two Instagram channels exist; with one channel the text stays as it was.
const MIN_CHANNELS_FOR_LIST = 2;

// The one channel while there is no list: the stored name of the single active
// region (Vorarlberg: @tribevorarlberg when none is stored).
const singleChannel = (channels) => channels[0]?.handle ?? DEFAULT_INSTAGRAM_HANDLE;

const RESPONSIBLE_PEOPLE = [
  {
    role: 'Präsident',
    name: 'Peter Mathis',
    photo: '/impressum/peter-mathis.jpg',
    contacts: [
      { href: 'mailto:info@petermathis.at', label: 'info@petermathis.at' },
      { href: 'tel:+4368181828713', label: '+4368181828713' },
    ],
  },
  {
    role: 'Vizepräsident',
    name: 'Thomas Ender',
    photo: '/impressum/thomas-ender.jpg',
    contacts: [
      { href: 'mailto:thomas@blissofkundalini.yoga', label: 'thomas@blissofkundalini.yoga' },
      { href: 'tel:+436602673509', label: '+43 660 2673509' },
    ],
  },
  {
    role: 'Mitgründerin',
    name: 'Jana Sunjevic',
    photo: '/impressum/jana-sunjevic.jpg',
    contacts: [{ href: 'https://www.instagram.com/jana_suu/', label: '@jana_suu' }],
  },
];

const content = {
  datenschutz: {
    title: 'Datenschutzerklärung',
    description:
      'Datenschutzerklärung von tribe Vorarlberg: welche Daten wir erheben, wie wir sie schützen und welche Rechte du hast.',
    lastUpdated: 'Dezember 2026',
    sections: [
      {
        heading: '1. Verantwortlicher',
        text: `Verantwortlicher für die Verarbeitung personenbezogener Daten im Sinne der DSGVO ist:

**Tribe Vorarlberg - Verein zur Förderung einer ganzheitlichen Lebensweise und Gesundheitsförderung**

ZVR-Zahl: 1865711062
Vordere Achmühlerstraße 17C
A-6850 Dornbirn
Vorarlberg / Österreich

E-Mail: [admin@thetribe.at](mailto:admin@thetribe.at)
Tel: +43 68181828713`,
      },
      {
        heading: '2. Welche Daten wir erheben',
        text: `Wir erheben und verarbeiten nur die Daten, die für den Betrieb dieser App notwendig sind.

*Bei der Registrierung:*
- E-Mail-Adresse (für die Authentifizierung)
- Passwort (verschlüsselt gespeichert, Firebase Authentication)
- Zeitpunkt und Fassung Ihrer Zustimmung zu den [Nutzungsbedingungen](/nutzungsbedingungen) (als Nachweis; bei Konten, die vor Einführung der Nutzungsbedingungen angelegt wurden, nicht vorhanden)

*Bei der Erstellung von Events:*
- Titel, Datum, Uhrzeit, Ort
- Beschreibung
- Beitrag (kostenlos, gegen Gebühr oder freie Spende)
- Link (optional)
- Bild (optional, max. 15MB; wird automatisch für die Anzeige komprimiert)
- Name der Veranstalterin bzw. des Veranstalters
- Kontaktangaben zum Event (optional, z.B. Telefonnummer, E-Mail-Adresse oder Website, so wie Sie sie eingeben)

Diese Daten werden in Firestore (Firebase) gespeichert. Event-Bilder werden in Firebase Cloud Storage gespeichert.

Nach der Freigabe sind die Angaben zum Event, einschließlich Veranstalter-Name und Kontaktangaben, öffentlich auf der Website sichtbar. Sie erscheinen außerdem in den Kalenderdateien und im Kalender-Abo, die angemeldete Nutzer:innen herunterladen bzw. abonnieren können (siehe Abschnitt 13). Die E-Mail-Adresse Ihres Kontos wird dabei nicht veröffentlicht.

*Bei Nutzung des Kalender-Exports:*
- Ein zufällig erzeugter, persönlicher Kalender-Schlüssel, der Ihrem Konto zugeordnet ist (siehe Abschnitt 13)

*Bei Nutzung des Community-Chats (nur mit Login und bestätigter E-Mail-Adresse):*
- Ihre Chat-Nachrichten, Ihre Emoji-Reaktionen darauf, Ihr Anzeigename und Ihr Profilfoto sowie Zeitpunkt des Sendens (siehe Abschnitt 14)

*Bei Nutzung der Privatnachrichten (nur mit Login und bestätigter E-Mail-Adresse):*
- Ihre Privatnachrichten und Emoji-Reaktionen darauf, deren Zeitpunkt, die Konto-Kennungen der beiden Beteiligten sowie Ihre Einstellungen dazu (siehe Abschnitt 15)

*Bei E-Mail-Benachrichtigungen über neue Nachrichten (im Profil abschaltbar):*
- Ihre E-Mail-Adresse und Ihr Name, der Name der schreibenden Person, ein kurzer Textauszug der Nachricht, beim ${CANDLE_ROOM_NAME} der Titel des Events, sowie der Zeitpunkt der letzten Benachrichtigung (siehe Abschnitte 14 und 15)

*Bei aktiviertem Online-Status (freiwillig, standardmäßig aus):*
- Ein Zeitstempel Ihrer letzten Aktivität auf der Website (siehe Abschnitt 16)

*Wenn Sie Mitglied des Vereins Tribe Vorarlberg sind:*
- Die Angabe, dass Sie Vereinsmitglied sind; sie wird nur mit Ihrer Einwilligung als Abzeichen an Ihrem Profilbild öffentlich angezeigt (siehe Abschnitt 18)
- Bei der Vereinsaufnahme: Angaben zur Mitgliedschaft und zur Zahlung des Beitrags (siehe Abschnitt 20)

*Bei einer Spende mit Eintrag in der Spenderliste (freiwillig):*
- Ein optionaler Kommentar (max. 140 Zeichen), den Sie nur zusammen mit Ihrer Einwilligung zur Nennung in der Spenderliste angeben können; er wird zusammen mit Ihrem Eintrag öffentlich auf der „Über uns“-Seite angezeigt. Sie können Ihre Einwilligung jederzeit per E-Mail an admin@thetribe.at widerrufen, dann entfernen wir Kommentar und Eintrag

*Beim Aufruf der Website:*
- Technische Zugriffsdaten in Server-Protokollen (siehe Abschnitt 9)`,
      },
      {
        heading: '3. Zweck und Rechtsgrundlage der Verarbeitung',
        text: `Wir verarbeiten Ihre Daten auf Grundlage folgender Rechtsgrundlagen:

*Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO):*
- Registrierung und Authentifizierung
- Verwaltung Ihrer Events
- Kalender-Export und Kalender-Abo, wenn Sie diese Funktion nutzen (siehe Abschnitt 13)
- E-Mail-Benachrichtigungen über neue Privatnachrichten und über neue Nachrichten im ${CANDLE_ROOM_NAME} Ihrer Veranstaltungen (siehe Abschnitte 14 und 15)

*Einwilligung (Art. 6 Abs. 1 lit. a DSGVO):*
- Statistik mit Google Analytics (siehe Abschnitt 7)
- Veröffentlichung im Verzeichnis und Teilen Ihrer Events an anderen Orten, derzeit auf Social Media (siehe Abschnitte 11 und 12)

*Berechtigte Interessen (Art. 6 Abs. 1 lit. f DSGVO):*
- Bereitstellung der App-Funktionalität
- Sicherstellung des ordnungsgemäßen Betriebs und der Sicherheit, einschließlich der Server-Protokolle (siehe Abschnitt 9)
- Veröffentlichung der freigegebenen Event-Angaben, auch in Kalenderdateien und im Kalender-Abo (siehe Abschnitt 13)
- Abzeichen für Vereinsmitglieder an ihrem Profilbild, nur mit Einwilligung (siehe Abschnitt 18)
- Hilfe bei Fragen und Problemen (Support): Super-Admins des Vereins können sich die Verwaltung eines Mitglieds (Events, Entwürfe, Profil und Favoriten) ansehen, nur lesend und ohne etwas zu ändern. Vom Postfach sehen sie dabei nur die Zahl der Unterhaltungen, mit wem und wann zuletzt geschrieben wurde und ob etwas ungelesen ist, nie den Inhalt von Nachrichten (siehe Abschnitt 15). Jede solche Ansicht wird mit Person und Zeitpunkt protokolliert`,
      },
      {
        heading: '4. Keine Weitergabe an Dritte',
        text: `Wir geben Ihre personenbezogenen Daten nicht an Dritte weiter (Ausnahmen: das freiwillige Teilen Ihrer Events an anderen Orten, derzeit auf unserem Instagram-Kanal, mit Ihrer Einwilligung, siehe Abschnitt 12, sowie die Nutzungsstatistik mit Google Analytics, die nur mit Ihrer Einwilligung erfolgt, siehe Abschnitt 7, sowie die Zahlung von Mitgliedsbeiträgen über Mollie, siehe Abschnitt 20, sowie das Laden der Karte vom Kartendienst VersaTiles im Fenster „Wo bist du?“, siehe Abschnitt 17). Ihre Daten werden nicht verkauft, vermietet oder in sonstiger Weise an externe Unternehmen oder Organisationen übermittelt.

Firebase (Google) fungiert als Auftragsverarbeiter und erhält Ihre Daten nur insoweit, als dies für die Bereitstellung der Authentifizierungs-, Datenbank- und Hosting-Dienste erforderlich ist.

*Zahlung (Mollie):* Bei einem Mitgliedsbeitrag wickelt der Zahlungsdienstleister Mollie die Zahlung ab. Mollie erhält dafür die nötigen Angaben (Name, E-Mail-Adresse, Betrag, Zahlungsart). Kartennummer oder Bankverbindung geben Sie direkt bei Mollie ein; wir erhalten sie nicht. Näheres in Abschnitt 20.

*E-Mail-Versand (Mailgun):* Unsere automatischen E-Mails (z.B. zum Status Ihrer Events, zum Zurücksetzen des Passworts und Benachrichtigungen über neue Nachrichten, siehe Abschnitte 14 und 15) versenden wir über den Dienst Mailgun der Mailgun Technologies, Inc. (USA). Wir nutzen die EU-Region von Mailgun. Mailgun erhält dafür Ihre E-Mail-Adresse und den Inhalt der jeweiligen E-Mail und speichert Versandprotokolle (Empfängeradresse, Betreff, Zeitpunkt, Zustellstatus) für begrenzte Zeit, um die Zustellung nachvollziehen zu können. Mailgun ist als Auftragsverarbeiter auf Grundlage eines Auftragsverarbeitungsvertrags gemäß Art. 28 DSGVO tätig und verarbeitet die Daten nur nach unserer Weisung. Soweit dabei Daten in die USA übermittelt werden können, erfolgt dies auf Grundlage der EU-Standardvertragsklauseln bzw. des EU-US Data Privacy Framework.

Wenn Sie den Kalender in einer Kalender-App oder bei einem Kalenderdienst (z.B. Google Kalender) abonnieren, ruft dieser Dienst die öffentlichen Event-Daten auf Ihre Veranlassung bei uns ab (siehe Abschnitt 13).

*Karte (VersaTiles):* Wenn Sie das Fenster „Wo bist du?“ öffnen, lädt Ihr Browser die Karte (Kartendaten von OpenStreetMap) direkt vom Kartendienst VersaTiles (Betreiber: Michael Kreil, Berlin, Deutschland). Dabei erhält dieser Ihre IP-Adresse und technische Angaben Ihres Browsers. Näheres in Abschnitt 17.`,
      },
      {
        heading: '5. Speicherdauer',
        text: `Wir speichern Ihre Daten so lange, wie Sie Ihr Konto aktiv nutzen:

- *Account-Daten:* Werden gelöscht, sobald Sie Ihr Konto löschen
- *Events:* Werden gelöscht, wenn Sie diese löschen oder Ihr Konto entfernen lassen
- *Kalender-Schlüssel:* Wird gelöscht, sobald Sie Ihr Konto löschen; wenn Sie einen neuen Kalender-Link erzeugen, wird der alte Schlüssel ersetzt
- *Chat-Nachrichten:* Werden automatisch nach 10 Tagen gelöscht, beim Löschen Ihres Kontos sofort (siehe Abschnitt 14)
- *Privatnachrichten:* Werden automatisch nach 90 Tagen gelöscht, beim Löschen Ihres Kontos werden Ihre Nachrichten sofort entfernt (siehe Abschnitt 15)
- *Zeitpunkt der letzten Benachrichtigungs-E-Mail:* Wird nur zur Begrenzung der Anzahl der E-Mails gespeichert und automatisch gelöscht, bei Privatnachrichten nach einem Tag, beim ${CANDLE_ROOM_NAME} nach zwei Tagen (siehe Abschnitte 14 und 15)
- *Online-Status:* Der Zeitstempel wird beim Verlassen der Seite, beim Abmelden und beim Ausschalten der Option gelöscht, spätestens nach einem Tag automatisch (siehe Abschnitt 16)
- *Vereinsmitgliedschaft (Abzeichen):* Wird entfernt, wenn Ihre Mitgliedschaft endet, wenn Sie Ihre Einwilligung widerrufen oder wenn Sie Ihr Konto löschen (siehe Abschnitt 18)
- *Mitgliedsdaten (Vereinsaufnahme):* Solange die Mitgliedschaft besteht; Zahlungsbelege nach den gesetzlichen Aufbewahrungsfristen (siehe Abschnitt 20)
- *Server-Protokolle:* Siehe Abschnitt 9

Nach einer Löschunganfrage werden die Daten innerhalb von 30 Tagen entfernt.`,
      },
      {
        heading: '6. Ihre Rechte',
        text: `Sie haben folgende Rechte bezüglich Ihrer personenbezogenen Daten:

- *Auskunftsrecht (Art. 15 DSGVO):* Sie können Auskunft über Ihre gespeicherten Daten verlangen
- *Recht auf Berichtigung (Art. 16 DSGVO):* Sie können unrichtige Daten korrigieren lassen
- *Recht auf Löschung (Art. 17 DSGVO):* Sie können die Löschung Ihrer Daten verlangen
- *Recht auf Einschränkung (Art. 18 DSGVO):* Sie können die Verarbeitung einschränken lassen
- *Widerspruchsrecht (Art. 21 DSGVO):* Sie können der Verarbeitung widersprechen
- *Recht auf Datenübertragbarkeit (Art. 20 DSGVO):* Sie können Ihre Daten in einem gängigen Format erhalten

Um Ihre Rechte auszuüben, senden Sie eine E-Mail an kontakt@spirituelle-events-vorarlberg.at`,
      },
      {
        heading: '7. Statistik mit Google Analytics (nur mit Einwilligung)',
        text: `Wir möchten verstehen, wie diese Website genutzt wird, um sie zu verbessern und mehr Menschen zu erreichen. Dafür verwenden wir Google Analytics 4, einen Dienst der Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland. Google Analytics wird über Firebase eingebunden.

*Nur mit Ihrer Einwilligung:*
- Google Analytics wird erst aktiv, wenn Sie im Hinweis beim ersten Besuch auf „Akzeptieren“ klicken. Wenn Sie „Ablehnen“ wählen oder keine Auswahl treffen, wird Google Analytics nicht geladen, es werden keine Daten an Google gesendet und es wird kein Analyse-Cookie gesetzt
- Die Seite können Sie in beiden Fällen uneingeschränkt nutzen

*Rechtsgrundlage:* Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO) sowie § 165 Abs. 3 TKG 2021 für das Speichern und Auslesen von Informationen auf Ihrem Endgerät (Cookies).

*Welche Daten werden verarbeitet?*
- Gekürzte (anonymisierte) IP-Adresse
- Geräte- und Browserinformationen (z.B. Gerätetyp, Betriebssystem, Browser, Sprache)
- Aufgerufene Seiten und Ihre Interaktionen auf der Website (z.B. Klicks, Favoriten, Teilen, Filter)
- Eine pseudonyme Kennung, die in Cookies gespeichert wird (Cookies mit dem Namen „_ga“ bzw. „_ga_“ und der Mess-ID)

Wir erfassen in der Statistik keine E-Mail-Adressen, Namen oder Freitext-Eingaben und führen keine Daten mit Ihrem Benutzerkonto zusammen. Besuche von Administrator:innen werden nicht gezählt.

*Speicherdauer:* Die Ereignisdaten werden bei Google Analytics nach 2 Monaten automatisch gelöscht. Die Cookies bleiben bis zu 2 Jahre auf Ihrem Gerät gespeichert, sofern Sie sie nicht vorher löschen.

*Keine Werbenutzung:* Wir verwenden keine Google-Signale und keine Werbepersonalisierung. Es werden keine Werbeprofile erstellt, und die Daten werden nicht mit Werbediensten von Google verknüpft. Die Datenfreigabe an Google für eigene Zwecke (z.B. Benchmarking, Produktverbesserung) haben wir deaktiviert.

*Übermittlung in Drittländer:* Google kann Daten auch in die USA übermitteln. Google LLC ist unter dem EU-US Data Privacy Framework zertifiziert, für das die Europäische Kommission ein angemessenes Datenschutzniveau festgestellt hat. Zusätzlich besteht ein Auftragsverarbeitungsvertrag gemäß Art. 28 DSGVO mit Google.

*Widerruf:* Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen, indem Sie im Seitenende (Footer) auf „Cookie-Einstellungen“ klicken und „Ablehnen“ wählen. Danach werden keine weiteren Daten mehr gesendet. Die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung bleibt unberührt. Bereits gesetzte Cookies können Sie zusätzlich in Ihrem Browser löschen.

Weitere Informationen finden Sie in der Datenschutzerklärung von Google: [https://policies.google.com/privacy](https://policies.google.com/privacy)`,
      },
      {
        heading: '8. Datensicherheit',
        text: `Wir setzen angemessene technische und organisatorische Maßnahmen ein, um Ihre Daten zu schützen:

- Firebase Authentication für sichere Authentifizierung
- Firestore Zugriffsregeln, die sicherstellen, dass Benutzer nur auf ihre eigenen Daten zugreifen können
- Verschlüsselte Übertragung (HTTPS/TLS)`,
      },
      {
        heading: '9. Firebase (Google) als Auftragsverarbeiter',
        text: `Wir nutzen Firebase (ein Dienst von Google Ireland Limited) für:
- Authentifizierung (Firebase Authentication)
- Datenspeicherung (Cloud Firestore)
- Bereitstellung der Website und der Server-Funktionen (Firebase Hosting, Cloud Functions), z.B. für den Kalender-Export
- Nutzungsstatistik (Google Analytics, nur mit Ihrer Einwilligung, siehe Abschnitt 7)
- Push-Benachrichtigungen (Firebase Cloud Messaging, nur wenn Sie sie einschalten, siehe unten)

Die Datenverarbeitung durch Firebase erfolgt auf Grundlage eines Auftragsverarbeitungsvertrags gemäß Art. 28 DSGVO. Google verarbeitet Daten ausschließlich nach unserer Weisung und nicht für eigene Zwecke.

*Server-Protokolle:* Bei jedem Aufruf der Website und ihrer Server-Funktionen (z.B. beim Abruf einer Kalenderdatei oder des Kalender-Abos) werden technisch bedingt Zugriffsdaten protokolliert: Ihre IP-Adresse, Datum und Uhrzeit, die aufgerufene Adresse sowie die Angaben Ihres Browsers bzw. Ihrer Kalender-App (User-Agent). Diese Protokolle werden von Google als Auftragsverarbeiter erstellt und gespeichert. Wir nutzen sie ausschließlich, um den Betrieb und die Sicherheit der Website zu gewährleisten und Fehler oder Missbrauch zu erkennen, und führen sie nicht mit anderen Daten zusammen. Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren und funktionsfähigen Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Die Protokolle werden nur so lange gespeichert, wie es für Betrieb und Sicherheit erforderlich ist, und danach automatisch gelöscht.

*Push-Benachrichtigungen (freiwillig):* In Ihrem Profil können Sie für ein Gerät Push-Benachrichtigungen einschalten: zu Ihren Events (genehmigt, abgelehnt, Rückfrage des Teams), zu neuen Privatnachrichten, wenn Sie im Lagerfeuer oder im ${CANDLE_ROOM_NAME} erwähnt werden und zu neuen Nachrichten im ${CANDLE_ROOM_NAME} Ihrer eigenen Events (für das Team auch: neue Einreichungen und Antworten). Jedes dieser Themen können Sie im Profil einzeln ausschalten. Erst nach Ihrem Klick fragt Ihr Browser um Erlaubnis. Dafür nutzen wir Firebase Cloud Messaging (Google). Gespeichert werden eine zufällige Geräte-Kennung (Token), die Art des Geräts (z.B. Android, iPhone, Computer) sowie wann das Gerät eingerichtet und zuletzt genutzt wurde. Die Kennung wird über Google und den Push-Dienst Ihres Browsers bzw. Betriebssystems (z.B. Apple, Mozilla, Google) zugestellt; die Benachrichtigung enthält nur den Titel des Events und bei Nachrichten und Erwähnungen den Anzeigenamen der schreibenden Person, nie den Inhalt einer Nachricht. Damit bei vielen Nachrichten nicht jedes Mal ein Hinweis kommt, speichern wir kurz den Zeitpunkt der letzten Push-Benachrichtigung pro Unterhaltung bzw. Event zusammen mit Ihrer Konto-Kennung. Sie können Push jederzeit im Profil oder in den Einstellungen Ihres Browsers ausschalten; beim Ausschalten, beim Abmelden und beim Löschen des Kontos wird die Kennung gelöscht, nicht mehr gültige Kennungen löschen wir automatisch. Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).

Weitere Informationen finden Sie in der Datenschutzerklärung von Google: https://policies.google.com/privacy`,
      },
      {
        heading: '10. Bildspeicherung (Firebase Cloud Storage)',
        text: `Wenn Sie ein Bild zu einem Event hochladen, wird dieses in Firebase Cloud Storage gespeichert. Firebase Cloud Storage ist ein Dienst von Google Ireland Limited und speichert die Daten auf Google-Servern.

*Was bedeutet das für Sie?*
- Das hochgeladene Bild wird auf Servern innerhalb der EU/des EWR gespeichert und ist über eine öffentliche URL abrufbar (damit das Bild auf der Event-Seite angezeigt werden kann)
- Die Verarbeitung erfolgt im Rahmen der Datenverarbeitung mit Google (Firebase), der gleichen Infrastruktur, die wir auch für die übrigen App-Daten nutzen
- Die URLs der Bilder sind öffentlich und können von jedem eingesehen werden

*Löschen von Bildern:*
- Wenn Sie ein Event bearbeiten und das Bild entfernen oder ersetzen, wird das alte Bild automatisch aus dem Speicher gelöscht
- Wenn Sie ein Event löschen, wird auch das zugehörige Bild entfernt

Wir empfehlen Ihnen, nur Bilder hochzuladen, die Sie auch andernorts öffentlich teilen würden, und keine sensiblen personenbezogenen Daten (z.B. Gesichter unkenntlich machen) in den Bildern zu zeigen.`,
      },
      {
        heading: '11. Verzeichnis (freiwillig)',
        text: `Auf der Seite „Verzeichnis“ können sich Nutzer:innen freiwillig eintragen, um mit ihren Angeboten gefunden zu werden, auch wenn sie keine Events veranstalten.

*Was wird veröffentlicht?*
- Nur wenn Sie in Ihrem Profil ausdrücklich zustimmen („Ich möchte im Verzeichnis gelistet werden“), erscheinen Ihr Name, Ihr Profilfoto, Ihre Kurzbeschreibung, die von Ihnen gewählten Kategorien und optional Ihre Region im Verzeichnis
- Wenn Sie in Ihrem Profil einen „Feuerplatz“ (den Ort, an dem Sie am meisten zuhause sind) festlegen und ausdrücklich „Feuerplatz für andere sichtbar“ einschalten (Standard: aus), erscheint der Name dieses Ortes (zum Beispiel „Dornbirn“) auf Ihrem öffentlichen Profil und im Verzeichnis. Die Koordinaten des Ortes werden nicht veröffentlicht; ohne Einschalten sehen nur Sie Ihren Feuerplatz, und Sie können ihn jederzeit ändern oder entfernen
- Kontaktdaten und weitere Details sind nicht im Verzeichnis, sondern nur auf Ihrem öffentlichen Profil sichtbar
- Die Einträge sind öffentlich und können von jedem eingesehen und durchsucht werden

*Rechtsgrundlage:* Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Ohne Ihre Zustimmung werden Sie nicht gelistet.

*Widerruf und Löschung:*
- Sie können die Eintragung jederzeit in Ihrem Profil wieder ausschalten; Sie verschwinden dann sofort aus dem Verzeichnis
- Beim Löschen Ihres Kontos wird auch Ihr Verzeichniseintrag entfernt

*Moderation:* Das Tribe-Team kann einzelne Einträge aus dem Verzeichnis ausblenden, etwa bei unpassenden oder rechtswidrigen Inhalten. Ihr Profil bleibt davon unberührt.`,
      },
      {
        heading: '12. Teilen Ihrer Events an anderen Orten, z. B. Social Media (freiwillig)',
        anchor: 'social-media',
        channelList: true,
        text: (ctx) => {
          const multi = ctx.channels.length >= MIN_CHANNELS_FOR_LIST;
          return `${
            multi
              ? 'Wir betreiben für unsere Regionen eigene Instagram-Kanäle, auf denen wir Veranstaltungen der jeweiligen Region bewerben. Instagram ist ein Dienst von Meta Platforms Ireland Limited.'
              : `Wir betreiben den Instagram-Kanal ${singleChannel(ctx.channels)}, auf dem wir Veranstaltungen bewerben. Instagram ist ein Dienst von Meta Platforms Ireland Limited.`
          }

Wenn Sie beim Event das Häkchen „Mein Event darf an anderen Orten geteilt werden“ setzen, dürfen wir Ihr Event an anderen Orten teilen, nämlich auf unseren Social-Media-Kanälen (derzeit Instagram), auf Webseiten von Partnern, in Telegram- und WhatsApp-Gruppen von Partnern sowie in Newslettern oder Printmedien.

Derzeit ist technisch nur Instagram angebunden (Meta Platforms Ireland Limited, die für ihren Dienst eigene Verantwortliche ist). Weitere Orte, etwa Partner-Webseiten, Telegram- und WhatsApp-Gruppen, Newsletter oder Print, können später dazukommen. Solange ein Ort nicht angebunden ist, wird dort nichts geteilt. Neue Orte nehmen wir in die [Liste der aktuellen Partner und Kanäle](/datenschutz#partner) unten auf, bevor sie Daten erhalten.

*Was wird veröffentlicht?*
- Nur wenn Sie beim Erstellen oder Bearbeiten eines Events ausdrücklich zustimmen, wird Ihr Event geteilt, derzeit auf ${multi ? 'dem Instagram-Kanal der Region Ihres Events' : 'unserem Instagram-Kanal'} (als Beitrag und in wöchentlichen Übersichten je Bezirk)
- Geteilt werden die Angaben zum Event (Titel, Datum, Uhrzeit, Ort, Beschreibung, Bild, Name der Veranstalterin bzw. des Veranstalters und ein Link zur Event-Seite)
- Wenn Sie in Ihrem Profil einen Instagram-Namen angegeben haben, markieren wir Ihr Instagram-Profil im Bild des Beitrags, laden es als Co-Autor (Collab) zum Beitrag ein und erwähnen es in der Beschreibung („@name“). Die Einladung müssen Sie in Instagram selbst annehmen; kann sie nicht gesendet werden, wird der Beitrag ohne Einladung veröffentlicht
- Sie können in Ihrem Profil festlegen, ob die Zustimmung für neue Events standardmäßig gesetzt sein soll; sie ist standardmäßig ausgeschaltet. Pro Event können Sie diese Einstellung ändern

*Rechtsgrundlage:* Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Ohne Ihre Zustimmung wird Ihr Event nicht an anderen Orten geteilt, derzeit also nicht auf Instagram, und Ihr Profil weder markiert noch eingeladen noch erwähnt.

*Widerruf und Löschung:*
- Sie können Ihre Zustimmung jederzeit mit Wirkung für die Zukunft widerrufen: für ein einzelnes Event, indem Sie beim Bearbeiten des Events das Häkchen „Mein Event darf an anderen Orten geteilt werden“ entfernen, oder indem Sie das Event löschen. Ab dann wird das Event nicht mehr neu geteilt, also auch nicht mehr in späteren Übersichten. Die Voreinstellung für neue Events können Sie in Ihrem Profil ausschalten
- Bereits veröffentlichte Beiträge werden dadurch nicht automatisch entfernt. Möchten Sie, dass ein solcher Beitrag entfernt oder Ihr Event an einem anderen Ort nicht mehr gezeigt wird, senden Sie uns eine E-Mail an admin@thetribe.at; wir löschen den Beitrag bzw. entfernen das Event in angemessener Frist und bitten Partner, dies ebenfalls zu tun
- Die Rechtmäßigkeit der bis zum Widerruf erfolgten Verarbeitung bleibt unberührt

## Weitergabe von Veranstaltungsdaten an Kooperationspartner

Sofern Sie als Veranstalter:in Events auf unserer Plattform veröffentlichen und dabei personenbezogene Daten angeben (z. B. Ihren Namen, Kontaktdaten für Rückfragen oder Fotos abgebildeter Personen), zeigen wir diese Angaben nach der Freigabe auf unserer Plattform öffentlich an. Das geschieht im Rahmen der Vertragserfüllung (Art. 6 Abs. 1 lit. b DSGVO) sowie auf Grundlage unseres berechtigten Interesses an einer reichweitenstarken Bewerbung der Veranstaltungen (Art. 6 Abs. 1 lit. f DSGVO); öffentliche Event-Seiten können dabei auch von Suchmaschinen gefunden und angezeigt werden (siehe Abschnitte 2 und 13).

An angebundene Kooperationspartner übermitteln wir Ihre Event-Daten dagegen nur, wenn Sie beim jeweiligen Event dem Teilen zugestimmt haben. Rechtsgrundlage dafür ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit widerrufen können (siehe „Widerruf und Löschung“ oben). Übermittelt werden nur die Angaben, die für die Veröffentlichung beim jeweiligen Partner nötig sind; welche das sind, steht in der Liste unten.

Empfänger können folgende Kategorien von Stellen sein: unsere eigenen Social-Media-Kanäle, regionale und überregionale Veranstaltungskalender, Tourismusorganisationen, Medienportale sowie Webseiten, Telegram- und WhatsApp-Gruppen, Newsletter und Printmedien von Partnern. Die Inhalte sind dort öffentlich sichtbar. Für die Verarbeitung durch die Partner sind diese selbst verantwortlich. Für die Verarbeitung durch Instagram gilt die Datenschutzerklärung von Meta. Meta Platforms Ireland Limited ist für die Verarbeitung auf Instagram ein eigener Verantwortlicher.

## Aktuelle Partner und Kanäle {#partner}

Derzeit erhalten nur folgende Stellen Event-Daten, und zwar nur von Events, bei denen Sie dem Teilen zugestimmt haben:
- *Instagram (Meta Platforms Ireland Limited):* ${multi ? 'die Instagram-Kanäle unserer Regionen (Liste „Unsere Instagram-Kanäle“ unten), jeweils der Kanal der Region Ihres Events' : `unser Instagram-Kanal ${singleChannel(ctx.channels)}`}. Geteilt werden Titel, Datum, Uhrzeit, Ort, Beschreibung, Bild, Name der Veranstalterin bzw. des Veranstalters und ein Link zur Event-Seite; wenn Sie in Ihrem Profil einen Instagram-Namen angegeben haben, auch dieser (Markierung, Einladung als Co-Autor, Erwähnung)

Weitere Kooperationspartner (zum Beispiel Veranstaltungskalender, Tourismusorganisationen, Medienportale, Partner-Webseiten, Telegram- und WhatsApp-Gruppen, Newsletter oder Print) sind derzeit nicht angebunden. Bevor ein neuer Partner Event-Daten erhält, nehmen wir ihn hier mit Namen, Art der Veröffentlichung und den übermittelten Angaben auf und passen das Datum dieser Erklärung an.`;
        },
      },
      {
        heading: '13. Kalender-Export und Kalender-Abo (nur mit Login)',
        text: `Angemeldete Nutzer:innen können einzelne Events als Kalenderdatei (.ics) herunterladen oder den Veranstaltungskalender (auf Wunsch nach Ort und Kategorie gefiltert) in ihrer Kalender-App abonnieren, z.B. in Apple Kalender, Outlook oder Google Kalender. Diese Funktion steht nur mit Login zur Verfügung.

*Persönlicher Kalender-Link:*
- Kalender-Apps können sich nicht bei uns anmelden. Deshalb erzeugen wir beim ersten Aufruf der Funktion einen zufälligen, persönlichen Schlüssel, der mit Ihrem Konto gespeichert wird (Cloud Firestore) und Teil Ihrer Kalender-Links ist. Nur mit einem gültigen Schlüssel liefern wir die Kalenderdaten aus
- Jede Person, die Ihren Link kennt, kann damit die darin enthaltenen öffentlichen Event-Daten abrufen. Behandeln Sie den Link deshalb wie ein Passwort und geben Sie ihn nicht weiter
- Unter „im eigenen Kalender speichern“ können Sie jederzeit einen neuen Link erzeugen; der alte Link funktioniert danach nicht mehr. Bereits zwischengespeicherte Kalenderdaten können über den alten Link noch etwa eine Stunde lang abrufbar sein
- Beim Löschen Ihres Kontos wird der Schlüssel gelöscht, Ihre Kalender-Links funktionieren danach nicht mehr

*Was enthält die Kalenderdatei bzw. das Abo?*
- Nur freigegebene, öffentliche Events: Titel, Datum, Uhrzeit, Ort, Beschreibung, Name der Veranstalterin bzw. des Veranstalters, die Kontaktangaben zum Event und einen Link zur Event-Seite
- Keine E-Mail-Adressen von Benutzerkonten und keine Angaben über Sie als Abonnent:in

*Abruf durch Kalender-Apps:*
- Wenn Sie den Kalender abonnieren, ruft Ihre Kalender-App bzw. Ihr Kalenderdienst den Link regelmäßig selbstständig ab, bei Online-Kalendern wie Google Kalender von den Servern des jeweiligen Anbieters aus. Dabei entstehen die in Abschnitt 9 beschriebenen Server-Protokolle
- Heruntergeladene oder abonnierte Termine werden in Ihrer Kalender-App gespeichert. Kopien bleiben dort, bis Sie sie löschen bzw. bis zur nächsten Aktualisierung des Abos; darauf haben wir keinen Einfluss
- Wenn Sie den Link „Google Kalender“ verwenden, wird das Abo bei Google (Google Ireland Limited) eingerichtet und von Google verarbeitet. Dafür gilt die Datenschutzerklärung von Google: [https://policies.google.com/privacy](https://policies.google.com/privacy)

*Rechtsgrundlage:* Die Erzeugung und Speicherung des Schlüssels und die Bereitstellung der Kalenderdaten erfolgen, weil Sie diese Funktion nutzen (Art. 6 Abs. 1 lit. b DSGVO). Die Veröffentlichung der Event-Angaben, einschließlich Veranstalter-Name und Kontaktangaben, in Kalenderdateien und im Abo beruht auf unserem berechtigten Interesse, die freigegebenen Events möglichst gut auffindbar zu machen, sowie dem Interesse der Veranstalter:innen an der Bewerbung ihrer Events (Art. 6 Abs. 1 lit. f DSGVO).`,
      },
      {
        heading: `14. Community-Chat „Lagerfeuer“ und „${CANDLE_ROOM_NAME}“`,
        text: `Angemeldete Nutzer:innen mit bestätigter E-Mail-Adresse können im Chat „Lagerfeuer“ mit anderen Mitgliedern schreiben. Wenn der Chat für alle freigeschaltet ist, können auch Besucher:innen ohne Login (und angemeldete Nutzer:innen, deren E-Mail-Adresse noch nicht bestätigt ist) die Nachrichten mitlesen, aber nicht schreiben. Sobald mehrere Regionen geöffnet sind, gibt es ein eigenes Lagerfeuer pro Region; voreingestellt ist das Lagerfeuer der Region, die Sie bei „Wo bist du?“ gewählt haben (ohne diese Wahl: die Region Ihres Feuerplatzes im Profil). Diese Zuordnung geschieht in Ihrem Browser, es wird dafür nichts zusätzlich gespeichert. Sie können sich auch an das Lagerfeuer einer anderen geöffneten Region setzen.

*Welche Daten verarbeiten wir?*
- Ihre Nachricht (Text und Emojis), der Zeitpunkt des Sendens, Ihr Anzeigename und Ihr Profilfoto (so wie in Ihrem Profil hinterlegt; ohne Foto wird der Anfangsbuchstabe Ihres Namens angezeigt) sowie eine interne Konto-Kennung
- Zeitpunkt Ihrer letzten Nachricht (technisch notwendig, um Spam durch zu schnelles Senden zu verhindern)
- Wenn Sie auf eine Nachricht mit einem Emoji reagieren: welches Emoji, zusammen mit Ihrer Konto-Kennung. Die Reaktion ist für alle sichtbar, die die Nachricht sehen, Sie können sie jederzeit zurücknehmen, und sie wird mit der Nachricht gelöscht
- Solange Sie den Chat geöffnet haben, speichern wir kurzzeitig Ihren Anzeigenamen, Ihr Profilfoto und den Zeitpunkt Ihrer letzten Aktivität, damit andere Mitglieder sehen, wer gerade im Chat ist und wie viele Personen es sind. Der Eintrag wird beim Verlassen des Chats gelöscht, spätestens nach einem Tag automatisch. Die Anzeige sehen nur angemeldete Mitglieder mit bestätigter E-Mail-Adresse, nicht die Besucher:innen, die nur mitlesen
- Bei Meldungen: der gemeldete Nachrichtentext samt Name der verfassenden Person, die meldende Konto-Kennung und der Zeitpunkt der Meldung
- Bei Sperren: die Dauer der Sperre und der Grund, den die Moderation vermerkt hat

*Wer sieht Ihre Nachrichten?*
- Alle angemeldeten Mitglieder mit bestätigter E-Mail-Adresse sowie die Administrator:innen, und zwar in jedem Lagerfeuer, auch dem einer anderen Region
- *Wenn der Chat für alle freigeschaltet ist, ist der Verlauf öffentlich:* Dann kann jede Person, die die Chat-Seite aufruft, Ihre Nachrichten mit Anzeigename, Profilfoto und Zeitpunkt lesen, auch ohne Login. Nachrichten, die geschrieben wurden, bevor das Mitlesen ohne Login eingeführt wurde, bleiben nur für Mitglieder sichtbar. Die Chat-Seite ist für Suchmaschinen als „nicht aufnehmen“ (noindex) gekennzeichnet. Wer nur mitliest, sieht nicht, wer gerade im Chat ist, und kann keine Profilkarten öffnen, nicht reagieren und nichts melden
- Schreiben Sie deshalb nur, was öffentlich sichtbar sein darf. Verschicken Sie keine sensiblen Daten, insbesondere keine Gesundheitsdaten (Art. 9 DSGVO), und keine personenbezogenen Daten anderer
- Mitglieder können Nachrichten melden. Gemeldete Nachrichten und die Konto-Kennung der meldenden Person sehen nur die Administrator:innen. Bei einer neuen Meldung erhalten die Administrator:innen eine E-Mail

*Moderation:*
- Administrator:innen können Nachrichten löschen und Mitglieder für einen Zeitraum stumm schalten oder dauerhaft vom Chat ausschließen, etwa bei Beleidigungen, Spam, Hetze oder anderen Verstößen gegen die Chat-Regeln. Regions-Moderator:innen können im Lagerfeuer ihrer Region Nachrichten löschen. Die Chat-Regeln werden beim ersten Betreten des Chats angezeigt; ob Sie sie bestätigt haben, speichern wir nur lokal in Ihrem Browser (Local Storage)

*Speicherdauer:*
- Chat-Nachrichten werden automatisch nach 10 Tagen gelöscht
- Sie können Ihre eigenen Nachrichten jederzeit selbst löschen
- Beim Löschen Ihres Kontos werden Ihre Chat-Nachrichten und Ihre Reaktionen gelöscht
- Meldungen werden spätestens nach 30 Tagen gelöscht. Ein Eintrag über eine Sperre bleibt, solange die Sperre gilt

*Chat-Räume zu einzelnen Events („${CANDLE_ROOM_NAME}“):*
- Auf der Seite eines freigegebenen Events kann es einen kleinen Chat-Raum geben, in dem sich Teilnehmende austauschen, etwa für Mitfahrgelegenheiten. Schreiben können nur angemeldete Mitglieder mit bestätigter E-Mail-Adresse; es gelten dieselben Daten, Chat-Regeln, Sperren, Löschfristen (10 Tage) und Löschung beim Löschen Ihres Kontos wie oben beschrieben
- *Wie im Lagerfeuer ist der Verlauf öffentlich:* Wenn die Funktion für alle freigeschaltet ist, kann jede Person, die die Event-Seite aufruft, die Nachrichten mit Anzeigename und Profilfoto lesen, auch ohne Login. Schreiben Sie dort deshalb nur, was öffentlich sichtbar sein darf
- Zusätzlich speichern wir für jeden Raum den Zeitpunkt der letzten Nachricht, damit im Kalender eine Kerze auf neue Nachrichten hinweisen kann. Welche Nachrichten Sie schon gesehen haben, merkt sich nur Ihr Browser (Local Storage)

*E-Mail an Veranstalter:innen bei neuen Nachrichten im ${CANDLE_ROOM_NAME}:*
- Schreibt jemand im ${CANDLE_ROOM_NAME} eines Events, erhält die Person, die das Event erstellt hat, eine E-Mail an die Adresse ihres Kontos. Sie enthält den Titel des Events, den Anzeigenamen der schreibenden Person, einen kurzen Textauszug der Nachricht (etwa die ersten 140 Zeichen) und einen Link zum ${CANDLE_ROOM_NAME}. Wer im ${CANDLE_ROOM_NAME} schreibt, sollte also wissen, dass der Anfang der Nachricht auch per E-Mail an die Veranstalterin bzw. den Veranstalter geht
- Die Veranstalterin bzw. der Veranstalter erhält höchstens eine solche E-Mail pro Tag, egal für wie viele Events. Für eigene Nachrichten, für Nachrichten gesperrter Mitglieder und für Nachrichten von Personen, die sie bzw. er im Postfach blockiert hat, wird keine E-Mail verschickt
- Dafür speichern wir den Tag und den Zeitpunkt der letzten E-Mail zusammen mit der Konto-Kennung der Veranstalterin bzw. des Veranstalters. Dieser Eintrag wird nach zwei Tagen automatisch gelöscht
- Die Benachrichtigung ist standardmäßig eingeschaltet. Sie können sie in Ihrem Profil unter „Benachrichtigungen“ („${CANDLE_ROOM_NAME} deiner Veranstaltungen“) jederzeit ausschalten; jede E-Mail enthält dazu einen Link zu diesen Einstellungen
- Rechtsgrundlage ist die Bereitstellung der Plattform, die Sie als Veranstalter:in nutzen (Art. 6 Abs. 1 lit. b DSGVO), sowie unser berechtigtes Interesse und das Interesse der Teilnehmenden, dass Fragen zu einem Event die Veranstalterin bzw. den Veranstalter auch erreichen (Art. 6 Abs. 1 lit. f DSGVO). Die E-Mails werden über Mailgun versendet (siehe Abschnitt 4)

*Erwähnungen (@Name):*
- In Lagerfeuer und ${CANDLE_ROOM_NAME} können Mitglieder andere mit @Name erwähnen, nicht jedoch in Privatnachrichten. Erwähnt werden können nur Personen, die in ihrem Profil „Andere dürfen mich erwähnen“ eingeschaltet haben (Standard: aus; Einwilligung, jederzeit im Profil widerrufbar)
- Ist die Option eingeschaltet, speichern wir in Ihrem öffentlichen Profil zusätzlich Ihren Namen in vereinfachter Schreibweise (Kleinbuchstaben, ohne Akzente), damit Sie bei der Namenssuche nach dem @ gefunden werden. Beim Ausschalten wird dieser Eintrag gelöscht
- Wird eine Person erwähnt, steht ihre Konto-Kennung zusammen mit dem Namen in der Nachricht. Zusätzlich legen wir für sie eine Benachrichtigung an: Art des Raums, Titel des Events, Name der verfassenden Person, ein kurzer Textauszug der Nachricht und der Zeitpunkt. Sie erscheint in der Glocke im Kopfbereich der Seite für die erwähnte Person. Es werden keine E-Mails verschickt; wer Push-Benachrichtigungen eingeschaltet hat, erhält zusätzlich einen kurzen Hinweis mit dem Namen der verfassenden Person, ohne Textauszug (siehe Abschnitt 9)
- Die Benachrichtigung wird nach 10 Tagen automatisch gelöscht (wie die Nachricht), spätestens beim Löschen Ihres Kontos. Sie können sie auch selbst löschen

*Rechtsgrundlage:* Die Bereitstellung des Chats und die Anzeige Ihrer Nachrichten erfolgen, weil Sie die Funktion nutzen (Art. 6 Abs. 1 lit. b DSGVO). Moderation, Spam-Schutz und die Bearbeitung von Meldungen beruhen auf unserem berechtigten Interesse, den Chat sicher und frei von Missbrauch zu halten (Art. 6 Abs. 1 lit. f DSGVO).

*Verarbeitung:* Die Daten werden in Google Cloud Firestore (Firebase) gespeichert (siehe Abschnitt 9). Wir geben keine Chat-Inhalte an Dritte weiter und nutzen sie nicht für Werbung oder Statistik.

*Ihre Rechte:* Sie können jederzeit Auskunft über Ihre Chat-Daten verlangen und der Verarbeitung widersprechen (siehe Abschnitt 6). Möchten Sie, dass eine Nachricht von Ihnen vorzeitig entfernt wird, löschen Sie sie selbst im Chat oder schreiben Sie uns an admin@thetribe.at.`,
      },
      {
        heading: '15. Privatnachrichten (Postfach, nur mit Login)',
        text: `Angemeldete Nutzer:innen mit bestätigter E-Mail-Adresse können anderen Mitgliedern Privatnachrichten schreiben. Die Funktion steht nur mit Login zur Verfügung.

*Welche Daten verarbeiten wir?*
- Den Text Ihrer Nachrichten (inkl. Emojis), den Zeitpunkt, die Konto-Kennungen der beiden Beteiligten, einen kurzen Ausschnitt der letzten Nachricht für die Übersicht sowie den Zeitpunkt, bis zu dem eine Person die Unterhaltung gelesen hat (für die Anzeige „ungelesen“)
- Ihre Einstellung, ob Sie Privatnachrichten annehmen, und Ihre Liste blockierter Mitglieder. Diese Liste ist nur für Sie sichtbar
- Zur Begrenzung von Spam: Zeitpunkt und Anzahl der von Ihnen begonnenen Unterhaltungen pro Tag
- Wenn Sie auf eine Nachricht mit einem Emoji reagieren: welches Emoji, zusammen mit Ihrer Konto-Kennung. Sichtbar nur für die beiden Beteiligten; die Reaktion wird mit der Nachricht gelöscht

*Wer kann die Nachrichten lesen?*
- Nur die beiden Beteiligten. **Die Administrator:innen können Privatnachrichten nicht lesen.**
- In der Support-Ansicht (siehe Abschnitt 3) sehen Super-Admins nur, mit wem Sie wann zuletzt geschrieben haben und ob etwas ungelesen ist, keine Nachrichtentexte
- Melden eine Person eine Unterhaltung, werden die letzten Nachrichten dieser Unterhaltung (bis zu sechs) als Kopie an die Administrator:innen übermittelt, damit diese über Maßnahmen entscheiden können. Nur diese Kopie ist für sie lesbar. Bei einer Meldung erhalten die Administrator:innen eine E-Mail, die keine Nachrichtentexte enthält
- Bitte schicken Sie keine sensiblen Daten, insbesondere keine Gesundheitsdaten (Art. 9 DSGVO). Die Nachrichten werden zwar nur für die Beteiligten freigegeben, sind aber nicht Ende-zu-Ende-verschlüsselt: Der Betreiber (Google Cloud Firestore) speichert sie in lesbarer Form auf den Servern

*Ihre Kontrolle:*
- Sie können Privatnachrichten in Ihrem Postfach ausschalten, Mitglieder blockieren (die blockierte Person erfährt das nicht und kann Ihnen nicht mehr schreiben) und eigene Nachrichten jederzeit löschen. Gelöscht ist sie dann bei beiden Beteiligten
- Das Team kann Mitgliedern Hinweise, zum Beispiel auf neue Funktionen, als Privatnachricht ins Postfach schicken. Sie kommen vom persönlichen Konto einer Administratorin bzw. eines Administrators, Antworten gehen nur an diese Person. Wer „keine Privatnachrichten“ eingestellt hat, erhält solche Hinweise nicht; eine E-Mail verschicken wir dazu nicht

*Speicherdauer:*
- Privatnachrichten werden automatisch nach 90 Tagen gelöscht
- Beim Löschen Ihres Kontos werden Ihre Nachrichten, Ihre Reaktionen, Ihre Einstellung und Ihre Blockierliste gelöscht. Nachrichten der anderen Person bleiben für diese bis zur automatischen Löschung bestehen; Ihr Name wird dann durch „Gelöschtes Mitglied“ ersetzt
- Meldungen werden spätestens nach 30 Tagen gelöscht

*Rechtsgrundlage:* Die Zustellung und Anzeige der Nachrichten erfolgt, weil Sie die Funktion nutzen (Art. 6 Abs. 1 lit. b DSGVO). Spam-Schutz, Moderation und die Bearbeitung von Meldungen beruhen auf unserem berechtigten Interesse, die Funktion sicher und frei von Missbrauch zu halten (Art. 6 Abs. 1 lit. f DSGVO). Ein vom Chat verhängter Ausschluss gilt auch für Privatnachrichten.

*E-Mail-Benachrichtigung über neue Privatnachrichten:*
- Erhalten Sie eine neue Privatnachricht, schicken wir Ihnen eine E-Mail an die Adresse Ihres Kontos. Sie enthält den Anzeigenamen der schreibenden Person, einen kurzen Textauszug der Nachricht (etwa die ersten 140 Zeichen) und einen direkten Link zur Unterhaltung. Der Textauszug liegt damit auch in Ihrem E-Mail-Postfach und wird von Ihrem E-Mail-Anbieter gespeichert; wer Ihnen schreibt, sollte das wissen
- Pro Unterhaltung erhalten Sie höchstens eine E-Mail pro Stunde. Dafür speichern wir den Zeitpunkt der letzten E-Mail zusammen mit der Kennung der Unterhaltung; dieser Eintrag wird nach einem Tag automatisch gelöscht
- Keine E-Mail gibt es, wenn Sie die Person blockiert haben (oder sie Sie), wenn Sie keine Privatnachrichten annehmen oder wenn die schreibende Person gesperrt ist
- Die Benachrichtigung ist standardmäßig eingeschaltet. Sie können sie in Ihrem Profil unter „Benachrichtigungen“ („Neue Privatnachricht“) jederzeit ausschalten; jede E-Mail enthält dazu einen Link zu diesen Einstellungen
- Haben Sie Push-Benachrichtigungen eingeschaltet, erhalten Sie zusätzlich einen kurzen Hinweis mit dem Anzeigenamen der schreibenden Person, ohne Textauszug, höchstens einen pro Unterhaltung in fünf Minuten (siehe Abschnitt 9). Dafür gelten dieselben Ausnahmen wie für die E-Mail
- Rechtsgrundlage ist die Bereitstellung der Funktion, die Sie nutzen (Art. 6 Abs. 1 lit. b DSGVO), sowie unser berechtigtes Interesse, dass Nachrichten ihre Empfänger:innen auch erreichen (Art. 6 Abs. 1 lit. f DSGVO). Die E-Mails werden über Mailgun versendet (siehe Abschnitt 4); die Administrator:innen erhalten dabei keinen Einblick in Ihre Nachrichten

*Verarbeitung:* Die Daten werden in Google Cloud Firestore (Firebase) gespeichert (siehe Abschnitt 9). Wir geben sie nicht an Dritte weiter und nutzen sie nicht für Werbung oder Statistik. Für die E-Mail-Benachrichtigung wird ein Textauszug über Mailgun versendet (siehe oben und Abschnitt 4).

*Ihre Rechte:* Siehe Abschnitt 6. Auskunft über Ihre Privatnachrichten erhalten Sie auf Anfrage an admin@thetribe.at.`,
      },
      {
        heading: '16. Online-Status (freiwillig)',
        text: `In Ihrem Profil können Sie die Option „Meinen Online-Status anzeigen“ einschalten. Sie ist **standardmäßig ausgeschaltet**; ohne Ihre Zustimmung wird nichts gespeichert oder angezeigt.

*Was passiert, wenn Sie die Option einschalten?*
- Solange Sie angemeldet sind und die Website geöffnet und sichtbar ist, speichern wir etwa einmal pro Minute einen Zeitstempel („zuletzt aktiv“) mit Ihrer Konto-Kennung
- Andere angemeldete Mitglieder mit bestätigter E-Mail-Adresse sehen neben Ihrem Foto, zum Beispiel im Verzeichnis, auf Ihrem Profil und im Postfach, einen grünen Punkt, wenn Sie gerade aktiv sind (Zeitstempel jünger als zwei Minuten), sonst einen roten Punkt. Besucher:innen ohne Anmeldung sehen keinen Status
- Mit der Einstellung wird außerdem gespeichert, dass Sie sie eingeschaltet haben. Diese Angabe ist Teil Ihres öffentlichen Profils, die Zeitstempel selbst sehen nur angemeldete Mitglieder

*Wenn Sie die Option ausgeschaltet lassen:* Es gibt keinen Punkt bei Ihrem Foto. Beachten Sie: Im Chat „Lagerfeuer“ (Abschnitt 14) sehen angemeldete Mitglieder unabhängig von dieser Option, wer den Chat gerade geöffnet hat.

*Speicherdauer:* Der Zeitstempel wird gelöscht, sobald Sie die Seite verlassen, sich abmelden oder die Option ausschalten, spätestens nach einem Tag automatisch. Beim Löschen Ihres Kontos wird er ebenfalls gelöscht.

*Rechtsgrundlage:* Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit mit Wirkung für die Zukunft widerrufen können, indem Sie die Option im Profil ausschalten.`,
      },
      {
        heading: '17. Ort, Umkreis und Standort (freiwillig)',
        text: `Damit wir Ihnen Veranstaltungen in Ihrer Nähe zeigen können, geben Sie einen Ort oder eine Region ein und wählen einen Umkreis. Alternativ können Sie auf „Meinen Standort verwenden“ klicken. Erst dann fragt Ihr Browser, ob er Ihren Standort mitteilen darf; ohne diesen Klick und ohne Ihre Erlaubnis wird kein Standort abgefragt.

- Die Suche nach Orten und Regionen läuft vollständig in Ihrem Browser mit einer in die App eingebauten Ortsliste. Ihre Eingabe wird dafür nicht an uns oder an andere Dienste gesendet
- Ein geteilter Standort wird nur einmal und nur in Ihrem Browser verwendet, um den nächstgelegenen Ort der Liste (und damit Ihre Region) zu finden. Der genaue Standort wird nicht an uns oder an andere Dienste übermittelt und nirgends gespeichert
- Gespeichert wird nur die Auswahl selbst: der Name des Ortes, dessen ungefähre Lage (auf den Ort gerundet), der Umkreis und die zugehörige Region. Ohne Konto bleibt das in Ihrem Browser (lokaler Speicher). Mit Konto wird die Auswahl zusätzlich in Ihrem Profil gespeichert, damit sie auf allen Ihren Geräten gilt. Sie können sie jederzeit im Menü oder in Ihrem Profil ändern; beim Löschen Ihres Kontos wird sie mit gelöscht
- Rechtsgrundlage ist unser berechtigtes Interesse, Ihnen passende Veranstaltungen anzuzeigen (Art. 6 Abs. 1 lit. f DSGVO), für den geteilten Standort Ihre Einwilligung im Browser (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit in den Einstellungen Ihres Browsers widerrufen können
- Ihr Browser bzw. Ihr Gerät ermittelt den Standort selbst und nutzt dafür je nach Gerät die Ortungsdienste des Herstellers (z.B. Google oder Apple); dafür gelten deren Datenschutzbestimmungen
- *Karte:* Im Fenster „Wo bist du?“ (Klick auf den Ort in der Kopf- oder Fußzeile) zeigen wir eine Karte mit Kartendaten von OpenStreetMap. Sobald sich das Fenster öffnet, lädt Ihr Browser die Karte (Kartenausschnitte, Kartenstil, Schriftzeichen und Symbole) direkt vom Kartendienst [VersaTiles](https://versatiles.org) (tiles.versatiles.org), betrieben von Michael Kreil, c/o Cultivation Space, Gottschedstraße 4, 13357 Berlin, Deutschland. Dabei erhält VersaTiles, wie bei jedem Abruf einer Website, Ihre IP-Adresse, die Angaben Ihres Browsers (User-Agent), die Adresse unserer Website (Referrer) und welche Kartenausschnitte geladen werden. Laut VersaTiles wird die vollständige IP-Adresse nur zum Beantworten der Anfrage und zur Begrenzung übermäßiger Abrufe verwendet und nicht gespeichert; protokolliert werden nur fehlgeschlagene Abrufe mit gekürzter IP-Adresse, diese Protokolle werden nach 28 Tagen gelöscht. Die Nutzungsstatistik von VersaTiles enthält keine IP-Adresse. VersaTiles setzt keine Cookies und verfolgt Sie nicht über mehrere Abrufe hinweg. Wo Sie auf die Karte tippen, wird nicht an VersaTiles gesendet: Das Antippen wählt in Ihrem Browser den nächstgelegenen Ort der eingebauten Ortsliste. Rechtsgrundlage ist unser berechtigtes Interesse, die Ortswahl mit einer Karte zu erleichtern (Art. 6 Abs. 1 lit. f DSGVO). Weitere Informationen: [Datenschutzerklärung von VersaTiles](https://versatiles.org/privacy/)
- Die Ortsliste und die Grenzen liegen in der App selbst. Die Kartendaten wurden vereinfacht und damit verändert. Quellen: Orte und Postleitzahlen: [GeoNames](https://www.geonames.org), Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); Österreich © BEV – Bundesamt für Eich- und Vermessungswesen, laut Angabe von geoBoundaries unter der Lizenz [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/); Schweiz © swisstopo (swissBOUNDARIES3D, [Nutzungsbedingungen](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste)); Liechtenstein: Natural Earth (gemeinfrei)`,
      },
      {
        heading: '18. Abzeichen für Vereinsmitglieder',
        text: `Wenn Sie Mitglied des Vereins Tribe Vorarlberg sind und uns Ihre Einwilligung gegeben haben, zeigen wir an Ihrem Profilbild ein kleines Abzeichen (derzeit eine Blume) mit dem Hinweis „Vereinsmitglied: unterstützt den Tribe“.

*Was wird veröffentlicht?*
- Nur die Angabe, dass Sie Vereinsmitglied sind. Das Abzeichen ist öffentlich sichtbar, auch für Besucher:innen ohne Anmeldung, überall dort, wo Ihr Profilbild erscheint, zum Beispiel im Verzeichnis, auf Ihrem öffentlichen Profil, bei Ihren Events, im Chat und im Postfach
- Im Verzeichnis erscheinen Vereinsmitglieder etwas häufiger weiter oben; die Reihenfolge bleibt zufällig
- Weitere Angaben zu Ihrer Mitgliedschaft (zum Beispiel Beitrittsdatum oder Mitgliedsbeitrag) werden nicht veröffentlicht

*Wer setzt das Abzeichen?* Die Administrator:innen des Vereins, und zwar erst, nachdem Sie ausdrücklich zugestimmt haben (zum Beispiel per E-Mail an admin@thetribe.at oder schriftlich beim Verein) und anhand der Mitgliederliste des Vereins. Ohne Ihre Zustimmung wird kein Abzeichen gesetzt. Sie selbst können es in Ihrem Profil nicht setzen oder ändern.

*Zweck und Rechtsgrundlage:* Wir möchten sichtbar machen und anerkennen, wer den Verein mit einer Mitgliedschaft unterstützt. Rechtsgrundlage ist Ihre ausdrückliche Einwilligung (Art. 6 Abs. 1 lit. a DSGVO und, soweit die Mitgliedschaft in unserem Verein Rückschlüsse auf Ihre weltanschauliche Überzeugung zulässt, Art. 9 Abs. 2 lit. a DSGVO). Die Einwilligung ist freiwillig; Ihre Mitgliedschaft und die Nutzung der Website sind davon unabhängig.

*Widerruf und Entfernung:*
- Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft per E-Mail an admin@thetribe.at widerrufen; wir entfernen das Abzeichen dann umgehend. Die Rechtmäßigkeit der bisherigen Anzeige bleibt davon unberührt
- Endet Ihre Mitgliedschaft, entfernen wir das Abzeichen ebenfalls
- Beim Löschen Ihres Kontos wird die Angabe zusammen mit Ihrem öffentlichen Profil gelöscht`,
      },
      {
        heading: '19. Anmeldung zu Events',
        text: `Bei Events können Sie sich über den Button „Zum Event anmelden“ bzw. „Über Tribe anmelden“ anmelden, mit oder ohne Konto.

- Wir verarbeiten Ihren Namen und die von Ihnen angegebene E-Mail-Adresse oder Telefonnummer, das Event (und gegebenenfalls den gewählten Termin), den Zeitpunkt sowie, wenn Sie angemeldet sind, eine interne Konto-Kennung
- Name und Kontaktangabe schicken wir per E-Mail an die Veranstalterin bzw. den Veranstalter des Events, damit sie sich bei Ihnen melden können. Bei einer E-Mail-Adresse erhalten Sie einmal pro Event eine Bestätigung per E-Mail. Mit Konto wird das Event zusätzlich in Ihren Favoriten gespeichert
- Es gibt keine öffentliche Teilnehmerliste. Die gespeicherte Anmeldung können nur die Veranstalter:innen des Events und die Administrator:innen einsehen; sie wird gelöscht, sobald das Event vorbei ist. Die E-Mail an die Veranstalter:innen liegt danach in deren Postfach, darauf haben wir keinen Einfluss
- Für Bestätigungen speichern wir bis zum Ende des Events zusätzlich einen nicht lesbaren Prüfwert (Hash) Ihrer E-Mail-Adresse, damit Sie nicht mehrfach dieselbe Bestätigung erhalten
- Ohne Konto merkt sich Ihr Browser Name, E-Mail-Adresse und Event bis zum Schließen des Tabs (Sitzungsspeicher), damit Sie danach ohne erneute Eingabe ein Konto anlegen können
- Rechtsgrundlage ist die Durchführung Ihrer Anfrage (Art. 6 Abs. 1 lit. b DSGVO). Die Daten werden in Google Cloud Firestore (Firebase) gespeichert (siehe Abschnitt 9), der E-Mail-Versand läuft über Mailgun (siehe Abschnitt 4)`,
      },
      {
        anchor: 'vereinsmitglieder',
        heading: '20. Vereinsmitglieder',
        text: `Dieser Abschnitt gilt, wenn Sie beim Verein Tribe Vorarlberg Mitglied werden oder es sind.

*Verantwortlicher:* Verein Tribe Vorarlberg, Kontakt siehe Abschnitt 1.

*Welche Daten?* Name, E-Mail-Adresse, gewählter Monatsbeitrag, Zahlungsstatus und Beitrittsdatum. Wenn Sie schon ein Konto haben, übernehmen wir Name und E-Mail-Adresse daraus, damit Sie sie nicht noch einmal eingeben müssen.

*Wofür?* Für die Mitgliederverwaltung, die Abwicklung des Beitrags und die Einladung zu Vereinsveranstaltungen.

*Rechtsgrundlage:* Ihre Mitgliedschaft (Art. 6 Abs. 1 lit. b DSGVO). Für freiwillige Extras wie einen Newsletter Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit widerrufen können. Für die Buchhaltung gesetzliche Pflichten (Art. 6 Abs. 1 lit. c DSGVO).

*Wer erhält die Daten?* Den Beitrag wickelt Mollie ab (siehe Abschnitt 4). Sonst geben wir Ihre Daten nicht weiter, außer das Gesetz verlangt es.

*Wie lange?* Solange Ihre Mitgliedschaft besteht. Danach löschen wir die Daten, außer Buchhaltungsunterlagen: Diese müssen wir nach der Bundesabgabenordnung in der Regel sieben Jahre aufbewahren.

*Ihre Rechte:* Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch (siehe Abschnitt 6). Schreiben Sie dazu an admin@thetribe.at. Sie können sich außerdem bei der österreichischen Datenschutzbehörde beschweren (www.dsb.gv.at).

*Abzeichen:* Dass Sie Mitglied sind, ist nicht automatisch öffentlich. Das Abzeichen am Profilbild gibt es nur mit Ihrer gesonderten Einwilligung (siehe Abschnitt 18).`,
      },
      {
        anchor: 'erfahrungsberichte',
        heading: '21. Erfahrungsberichte „Tribe verbindet.“ (freiwillig)',
        text: `Angemeldete Nutzer:innen können über den Feedback-Knopf („Erfahrung teilen“) freiwillig erzählen, wie sie von der Plattform profitiert haben.

*Welche Daten?* Ob Sie als Veranstalter:in oder Teilnehmer:in teilen, die ausgewählten Antworten, Ihr freier Text, ob Sie anonym oder mit Vornamen teilen, bei „mit Vorname“ der Vorname und die Adresse Ihres Profilfotos, die Region, Ihre Konto-Kennung, der Zeitpunkt sowie Ihre Entscheidungen zur Veröffentlichung. Damit dieselbe Person nicht in kurzer Zeit sehr viele Berichte schickt, speichern wir außerdem, wann Sie zuletzt einen Bericht geschickt haben und wie viele am selben Tag.

*Ihre persönliche Karte:* Aus Ihrem Bericht erstellen wir auf unserem Server ein Bild („Tribe verbindet.“) mit Ihrem Text bzw. Ihren Antworten, bei „mit Vorname“ mit Vornamen und Profilfoto, bei „anonym“ mit dem Tribe-Logo statt Foto und ohne Namen. Dafür lädt unser Server Ihr Profilfoto von Firebase Storage bzw. von Google (bei Anmeldung mit Google). Das Bild wird in Firebase Cloud Storage gespeichert (siehe Abschnitt 10); wer den Link kennt, kann es abrufen. Sie können es herunterladen oder selbst über die Teilen-Funktion Ihres Geräts weitergeben; dafür gelten dann die Bedingungen der jeweiligen App (z. B. Instagram, WhatsApp). Wir posten Ihre Karte nicht automatisch.

*Wer sieht den Bericht?* Zunächst nur Sie selbst, die Administrator:innen und die Regions-Moderator:innen Ihrer Region. Sie prüfen den Bericht und können ihn freigeben, ablehnen oder den Text kürzen. Öffentlich wird ein Bericht nur, wenn Sie der Veröffentlichung zugestimmt haben **und** das Team ihn freigegeben hat, und nur dort, wo Sie zugestimmt haben:
- „auf der Tribe-Plattform“: Ihr Text bzw. Ihre Antworten, bei „mit Vorname“ zusammen mit Vornamen und Profilfoto, bei „anonym“ ohne Namen und Foto. Derzeit erscheint der Bericht im Laufband über dem Kalender auf der Startseite, dort ohne Profilfoto; dafür legen wir eine öffentlich lesbare Kopie nur mit Rolle, Antworten, Text, Vorname (nur bei „mit Vorname“), Region und Freigabezeitpunkt an, ohne Ihre Konto-Kennung
- „auf dem regionalen Tribe-Instagram-Account“: Ihre Karte bzw. Ihr Text, ebenso mit oder ohne Vornamen und Foto. Für Instagram gelten die Hinweise in Abschnitt 12 (Meta, Datenübermittlung in die USA)

*Rechtsgrundlage:* Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Das Teilen und beide Zustimmungen sind freiwillig; ohne Zustimmung wird nichts veröffentlicht.

*Widerruf und Löschung:* Sie können Ihre Zustimmung jederzeit mit Wirkung für die Zukunft widerrufen und Ihre Berichte löschen, in Ihrem Profil unter „Meine Erfahrungen“. Beim Löschen eines Berichts wird auch Ihre Karte gelöscht, beim Löschen Ihres Kontos alle Berichte und Karten. Auf der Plattform (z. B. im Laufband) verschwindet der Bericht dann automatisch. Bereits erschienene Beiträge auf Instagram entfernen wir nach Ihrem Widerruf; Kopien, die Sie selbst oder andere geteilt haben, können wir nicht zurückholen.

*Ihre Rechte:* Siehe Abschnitt 6. Fragen an admin@thetribe.at.`,
      },
      {
        anchor: 'magic-import',
        heading: '22. Magic Import beim Eintragen eines Events',
        text: `Angemeldete Nutzer:innen können beim Anlegen eines neuen Events einen Link, einen kopierten Text oder Fotos (z. B. einen Flyer oder Screenshot) in den „Magic Import“ geben. Daraus befüllen wir das Formular. Wir setzen dafür keine künstliche Intelligenz und keinen externen KI-Dienst ein; die Angaben werden nach festen Regeln ausgelesen.

*Links:* Unser Server (Google Cloud Functions in Frankfurt, siehe Abschnitt 9) ruft die angegebene Seite einmal ab und liest daraus Titel, Datum, Ort, Preis, Beschreibung und das Vorschaubild der Seite. Der Betreiber der Seite sieht dabei einen Abruf von unserem Server, nicht von Ihrem Gerät. Auch das Vorschaubild der Seite lädt unser Server, damit wir es Ihnen als Titelbild anbieten können; übernommen wird es nur auf Ihren Klick („Als Titelbild verwenden“).

*Texte:* Ein eingefügter Text wird nur in Ihrem Browser ausgewertet und nicht an uns geschickt.

*Fotos:* Fotos werden nur in Ihrem Browser gelesen (Texterkennung). Dabei werden sie verkleinert und Standort- und Kameradaten (EXIF) entfernt. Die Fotos werden nicht an uns oder andere geschickt, außer Sie übernehmen eines ausdrücklich als Titelbild oder in die Beschreibung; dann wird es wie jedes andere hochgeladene Bild gespeichert (siehe Abschnitt 10).

*Was wird gespeichert?* Nichts aus dem Import selbst: Links, Texte, Fotos und das Ergebnis werden nicht gespeichert und nicht protokolliert. Gespeichert wird erst das Event, wenn Sie es selbst speichern oder einreichen. Damit der Dienst nicht missbraucht wird, zählen wir pro Konto, wie oft der Import in der letzten Stunde genutzt wurde; Fehlerprotokolle enthalten nur die Art des Fehlers, keine Inhalte.

*Rechtsgrundlage:* Die Bereitstellung der von Ihnen angeforderten Funktion (Art. 6 Abs. 1 lit. b DSGVO) und unser berechtigtes Interesse am Schutz vor Missbrauch (Art. 6 Abs. 1 lit. f DSGVO). Die Nutzung ist freiwillig; das Formular funktioniert auch ohne Magic Import.

*Ihre Rechte:* Siehe Abschnitt 6. Fragen an admin@thetribe.at.`,
      },
      {
        heading: '23. Änderungen dieser Datenschutzerklärung',
        text: `Wir behalten uns vor, diese Datenschutzerklärung bei Änderungen der App oder der Rechtslage anzupassen. Die jeweils aktuelle Version finden Sie immer auf dieser Seite.

Die Regeln für die Nutzung der Website finden Sie in unseren [Nutzungsbedingungen](/nutzungsbedingungen).`,
      },
    ],
  },
  nutzungsbedingungen: {
    title: 'Nutzungsbedingungen',
    description:
      'Nutzungsbedingungen von tribe Vorarlberg: wie unser gemeinnütziger Verein die Plattform betreibt, wofür wir keine Verantwortung übernehmen und welche Regeln für alle gelten.',
    lastUpdated: TERMS_LAST_UPDATED,
    sections: [
      {
        heading: '1. Worum es geht',
        text: `Diese Nutzungsbedingungen gelten für die Nutzung dieser Website und aller ihrer Funktionen (zum Beispiel Veranstaltungskalender, Verzeichnis, Profile, Chat, Privatnachrichten und Anmeldung zu Events), mit oder ohne Konto.

Wenn du ein Konto erstellst, stimmst du diesen Nutzungsbedingungen und unserer [Datenschutzerklärung](/datenschutz) zu. Für die Nutzung ohne Konto gelten sie sinngemäß.

Betreiber ist der Verein Tribe Vorarlberg (Angaben im [Impressum](/impressum)). Wenn hier „wir“ steht, ist der Verein gemeint; „du“ bist du als Nutzer:in.`,
      },
      {
        heading: '2. Ein Verein, kein Geschäft',
        text: `Tribe ist ein ehrenamtliches Projekt des gemeinnützigen Vereins Tribe Vorarlberg. Wir möchten Menschen, Veranstaltungen und Angebote rund um eine ganzheitliche, bewusste Lebensweise sichtbar machen und miteinander verbinden.

- Die Nutzung der Website ist für dich kostenlos. Durch die Nutzung oder die Registrierung entsteht kein entgeltlicher Vertrag mit uns
- Wir sind nicht Veranstalter, Anbieter, Vermittler oder Vertragspartner der gezeigten Veranstaltungen und Angebote, sofern nicht ausdrücklich etwas anderes angegeben ist. Verträge (zum Beispiel über die Teilnahme an einem Event) kommen ausschließlich zwischen dir und den jeweiligen Anbieter:innen zustande
- Freiwillige Spenden und Vereinsmitgliedschaften unterstützen den Verein. Sie begründen keinen Anspruch auf bestimmte Leistungen, Funktionen oder Veröffentlichungen`,
      },
      {
        heading: '3. Keine Verpflichtung zum Betrieb',
        text: `Wir betreiben die Website ehrenamtlich und nach unseren Möglichkeiten. Daraus ergibt sich keine Verpflichtung, sie in einer bestimmten Form oder überhaupt zu betreiben.

- Es besteht kein Anspruch darauf, dass die Website oder einzelne Funktionen jederzeit erreichbar, fehlerfrei oder vollständig sind
- Wir dürfen Funktionen jederzeit ändern, einschränken, einstellen oder neu hinzufügen und die Website ganz oder teilweise vorübergehend oder dauerhaft einstellen
- Es besteht kein Anspruch auf die Veröffentlichung von Events, Profilen, Einträgen im Verzeichnis oder Beiträgen in unseren Kanälen und an anderen Orten, an denen wir Events teilen (zum Beispiel auf Instagram). Ob und wie lange wir etwas veröffentlichen, entscheiden wir nach eigenem Ermessen
- Bitte bewahre wichtige Inhalte (Texte, Bilder) selbst auf. Wir schulden keine Datensicherung für dich`,
      },
      {
        heading: '4. Inhalte von anderen und keine Empfehlung',
        text: `Die meisten Inhalte auf dieser Website stammen nicht von uns, sondern von Veranstalter:innen und anderen Nutzer:innen: Events, Beschreibungen, Bilder, Preise, Profile, Links, Chat-Beiträge und Nachrichten.

- *Keine Empfehlung:* Dass ein Mensch, ein Event oder ein Angebot auf der Website gezeigt wird, ist keine Empfehlung, Gutheißung, Bewertung oder Qualitätsaussage von uns. Das gilt auch für Hervorhebungen, die Reihenfolge der Anzeige, Abzeichen (zum Beispiel für Vereinsmitglieder) und Beiträge in unseren Kanälen
- *Keine Prüfung:* Wir prüfen fremde Inhalte nicht laufend und sind dazu auch nicht verpflichtet. Auch wenn wir Events vor der Veröffentlichung ansehen, übernehmen wir keine Gewähr für ihre Richtigkeit, Vollständigkeit, Aktualität, Qualität oder Rechtmäßigkeit
- *Verantwortung der Anbieter:innen:* Für ihre Inhalte, Angebote und Veranstaltungen (Durchführung, Absage, Preise, Sicherheit, Qualifikation) sind ausschließlich die jeweiligen Anbieter:innen verantwortlich
- *Links:* Für Inhalte, Angebote, Preise und Datenschutz auf verlinkten Websites anderer sind ausschließlich deren Betreiber verantwortlich. Wir machen uns diese Inhalte nicht zu eigen
- *Teilnahme auf eigene Verantwortung:* Die Teilnahme an Veranstaltungen und die Inanspruchnahme von Angeboten erfolgen auf deine eigene Verantwortung. Angebote auf dieser Website ersetzen keine ärztliche, psychotherapeutische oder sonstige fachliche Beratung oder Behandlung. Bitte prüfe selbst, ob ein Angebot für dich passt

Wenn dir ein rechtswidriger oder problematischer Inhalt auffällt, schreib uns bitte an [admin@thetribe.at](mailto:admin@thetribe.at) oder nutze die Melde-Funktion. Wir sehen ihn uns an und entfernen ihn gegebenenfalls.`,
      },
      {
        heading: '5. Deine Inhalte und deine Verantwortung',
        text: `Du bist für alles verantwortlich, was du auf der Website veröffentlichst oder verschickst (Events, Texte, Bilder, Links, Profilangaben, Chat-Beiträge und Nachrichten).

- Deine Angaben müssen wahr und dürfen nicht irreführend sein. Halte deine Events aktuell und sage abgesagte Termine ab
- Du darfst nur Inhalte hochladen, an denen du die nötigen Rechte hast (zum Beispiel Urheberrechte an Texten und Fotos). Wer auf Fotos erkennbar ist, muss mit der Veröffentlichung einverstanden sein
- Deine Inhalte dürfen nicht gegen Gesetze oder Rechte anderer verstoßen
- Wenn andere wegen deiner Inhalte Ansprüche gegen uns erheben, weil du gegen diese Bedingungen oder gegen Gesetze verstoßen hast, unterstützt du uns bei der Klärung und hältst uns, soweit gesetzlich zulässig, schad- und klaglos

*Rechte an deinen Inhalten:* Die Rechte an deinen Inhalten bleiben bei dir. Welche Nutzungsrechte du uns einräumst und wann wir deine Events an anderen Orten teilen, steht in Abschnitt 6.

Die Nutzung von Inhalten dieser Website durch andere (zum Beispiel Kopieren für kommerzielle Zwecke oder automatisiertes Auslesen) ist im [Impressum](/impressum) unter „Nutzung der Inhalte und Datenbank“ geregelt.`,
      },
      {
        heading: '6. Einräumung von Nutzungsrechten und Verbreitung über Partnernetzwerke',
        anchor: 'nutzungsrechte',
        text: `(1) Zweck der Plattform ist die größtmögliche Reichweite und Auffindbarkeit der eingestellten Veranstaltungen. Mit dem Einstellen von Veranstaltungsinhalten (insbesondere Texte, Veranstaltungstitel, Ort, Datum sowie hochgeladene Bilder und Grafiken) räumst du uns das nicht ausschließliche, räumlich unbeschränkte, unentgeltliche und auf die Dauer der Veröffentlichung der Veranstaltung beschränkte Recht ein, diese Inhalte zu speichern, auf der Plattform (auch in Kalenderdateien und im Kalender-Abo) öffentlich zugänglich zu machen, zu vervielfältigen und für die Darstellung auf unterschiedlichen Endgeräten technisch anzupassen (zum Beispiel Bildgröße, Zuschnitt, Kürzung für Vorschauen). Öffentliche Event-Seiten können dabei auch von Suchmaschinen gefunden und angezeigt werden. Bereits verschickte E-Mails und heruntergeladene Kalenderdateien können wir nach dem Ende der Veröffentlichung nicht in jedem Fall zurückholen.

(2) Um die Sichtbarkeit der Veranstaltungen zu erhöhen, sind wir berechtigt, die eingestellten Veranstaltungsdaten sowie die dazugehörigen Bilder an angebundene Kanäle und Kooperationspartner (insbesondere unsere eigenen Social-Media-Kanäle, regionale Veranstaltungskalender, Tourismusverbände und Medienpartner), auch über Schnittstellen (z. B. APIs, RSS-Feeds), zur dortigen Veröffentlichung weiterzuleiten und diesen Partnern hierfür entsprechende einfache Sublizenzen zu erteilen. Das gilt nur für Veranstaltungen, bei denen du dem Teilen zugestimmt hast (Häkchen „Mein Event darf an anderen Orten geteilt werden“). Ohne diese Zustimmung zeigen wir deine Veranstaltung nur auf der Plattform selbst (Abs. 1).

(3) Welche Kanäle und Kooperationspartner derzeit tatsächlich angebunden sind, steht in der [Liste der aktuellen Partner und Kanäle](/datenschutz#partner) in unserer Datenschutzerklärung. Neue Partner nehmen wir dort auf, bevor sie Daten erhalten. Du kannst das Teilen einer Veranstaltung jederzeit beenden, indem du beim Bearbeiten das Häkchen „Mein Event darf an anderen Orten geteilt werden“ entfernst oder die Veranstaltung auf der Plattform löschst; ab dann teilen wir sie nicht mehr neu. Bereits veröffentlichte Beiträge werden dadurch nicht automatisch entfernt: Schreib uns dafür an [admin@thetribe.at](mailto:admin@thetribe.at), dann entfernen wir unsere Beiträge in angemessener Frist und bitten die Partner, dies ebenfalls zu tun.

(4) Du garantierst, dass du über sämtliche erforderlichen Rechte (insbesondere Urheber-, Leistungsschutz- und Persönlichkeitsrechte abgebildeter Personen) an den eingestellten Inhalten verfügst, um uns die Rechte gemäß Abs. 1 und 2 wirksam einzuräumen, und hältst uns diesbezüglich, soweit gesetzlich zulässig, schad- und klaglos.`,
      },
      {
        heading: '7. Respektvolles Miteinander',
        text: `Tribe lebt von einem wertschätzenden Miteinander. Bitte

- begegne anderen respektvoll, auch bei unterschiedlichen Meinungen und Wegen
- verzichte auf Beleidigungen, Bedrohungen, Belästigung, Hetze, Diskriminierung und das Bloßstellen anderer
- verschicke keine Werbung, Kettenbriefe oder Spam, insbesondere nicht über Chat und Privatnachrichten, und nutze Kontaktdaten anderer nicht für Werbung
- veröffentliche nur Events und Angebote, die zum Thema der Plattform passen, und keine Inhalte, die gefährlich, pornografisch, gewaltverherrlichend oder sonst rechtswidrig sind
- verbreite keine Heilversprechen oder Aussagen, die Menschen von notwendiger ärztlicher Behandlung abhalten könnten
- gib dich nicht als jemand anderes aus, lege keine Konten für andere ohne deren Einverständnis an und gib deine Zugangsdaten nicht weiter
- störe die Website nicht technisch und versuche nicht, Schutzmechanismen zu umgehen

Für den Chat gelten zusätzlich die Chat-Regeln, die beim ersten Betreten angezeigt werden.`,
      },
      {
        heading: '8. Moderation, Sperre und Ausschluss',
        text: `Damit Tribe ein guter Ort bleibt, dürfen wir nach eigenem Ermessen

- Inhalte (Events, Profile, Einträge, Bilder, Nachrichten) ablehnen, ändern lassen, ausblenden oder löschen
- Nutzer:innen vorübergehend oder dauerhaft von einzelnen Funktionen (zum Beispiel dem Chat) oder von der ganzen Website ausschließen und ihr Konto sperren oder löschen

Das gilt insbesondere bei Verstößen gegen diese Nutzungsbedingungen, kann aber auch aus anderen Gründen geschehen. Wir sind nicht verpflichtet, unsere Entscheidung zu begründen oder vorher anzukündigen. Ein Anspruch auf Nutzung, auf Wiederherstellung oder auf Veröffentlichung besteht nicht.

Du kannst dein Konto jederzeit selbst in deinem Profil löschen. Was dabei mit deinen Daten passiert, steht in der [Datenschutzerklärung](/datenschutz).`,
      },
      {
        heading: '9. Haftung',
        text: `Wir stellen die Website unentgeltlich und ehrenamtlich zur Verfügung. Deshalb ist unsere Haftung so weit beschränkt, wie es das Gesetz erlaubt:

- Wir haften nur für Schäden, die wir vorsätzlich oder grob fahrlässig verursacht haben
- Für Inhalte, Angebote und Veranstaltungen anderer (siehe Abschnitt 4) sowie für verlinkte Websites haften wir nicht. Erfahren wir von einem rechtswidrigen Inhalt, entfernen wir ihn oder sperren den Zugang dazu
- Für Schäden durch Unterbrechungen, Fehler, Datenverlust oder die Einstellung der Website haften wir nur bei Vorsatz oder grober Fahrlässigkeit

Diese Einschränkungen gelten nicht für Schäden aus der Verletzung von Leben, Körper oder Gesundheit und nicht, soweit zwingende gesetzliche Bestimmungen (insbesondere des Konsumentenschutzgesetzes) eine weitergehende Haftung vorsehen. Sie gelten auch zugunsten der Mitglieder, Organe und ehrenamtlichen Helfer:innen des Vereins.`,
      },
      {
        heading: '10. Datenschutz',
        text: `Wie wir mit deinen personenbezogenen Daten umgehen, erklären wir in unserer [Datenschutzerklärung](/datenschutz). Bei der Registrierung speichern wir zusätzlich, wann du welcher Fassung dieser Nutzungsbedingungen zugestimmt hast.`,
      },
      {
        heading: '11. Änderungen dieser Nutzungsbedingungen',
        text: `Wir können diese Nutzungsbedingungen ändern, zum Beispiel wenn sich die Website, ihre Funktionen oder die Rechtslage ändern. Die jeweils aktuelle Fassung steht immer auf dieser Seite, mit dem Datum oben.

Über wesentliche Änderungen informieren wir registrierte Nutzer:innen rechtzeitig vorher, zum Beispiel per E-Mail oder auf der Website, und bitten wenn nötig erneut um Zustimmung. Wenn du mit einer Änderung nicht einverstanden bist, kannst du dein Konto jederzeit löschen.`,
      },
      {
        heading: '12. Anwendbares Recht und Schlussbestimmungen',
        text: `Es gilt österreichisches Recht unter Ausschluss der Verweisungsnormen des internationalen Privatrechts. Wenn du Verbraucher:in bist, bleiben die zwingenden Verbraucherschutzbestimmungen des Staates, in dem du deinen gewöhnlichen Aufenthalt hast, unberührt.

Sollte eine Bestimmung dieser Nutzungsbedingungen unwirksam sein, bleiben die übrigen Bestimmungen gültig.

Fragen zu diesen Nutzungsbedingungen beantworten wir gerne unter [admin@thetribe.at](mailto:admin@thetribe.at).`,
      },
    ],
  },
  // Art. 14 GDPR information for organizers whose public events we found
  // (event import, docs/event-import.md). Linked from the outreach mail and
  // the preview page /vorschau/:token. Keep in line with art14Lines() in
  // functions/src/importOutreachMail.ts.
  'datenschutz-import': {
    title: 'Datenschutz: Anfrage an Veranstalter:innen',
    description:
      'Datenschutzinformation nach Art. 14 DSGVO für Veranstalter:innen, deren öffentlich angekündigte Veranstaltungen tribe gefunden hat.',
    lastUpdated: 'November 2026',
    sections: [
      {
        heading: '1. Worum es geht',
        text: `Wir sammeln Veranstaltungen rund um eine bewusste, ganzheitliche Lebensweise. Dazu sehen wir uns öffentlich angekündigte Veranstaltungen auf Websites von Veranstalter:innen an. Bevor wir etwas davon zeigen, fragen wir die Veranstalter:in einmal per E-Mail, ob sie einverstanden ist. Ohne Zustimmung veröffentlichen wir nichts.`,
      },
      {
        heading: '2. Verantwortlicher',
        text: `**Tribe Vorarlberg - Verein zur Förderung einer ganzheitlichen Lebensweise und Gesundheitsförderung**

ZVR-Zahl: 1865711062
Vordere Achmühlerstraße 17C
A-6850 Dornbirn
Vorarlberg / Österreich

E-Mail: [admin@thetribe.at](mailto:admin@thetribe.at)`,
      },
      {
        heading: '3. Welche Daten, woher',
        text: `- Name der Organisation und Website
- Eine allgemeine Kontaktadresse (z.B. info@ oder kontakt@) aus dem Impressum bzw. den Kontaktangaben der Website, keine persönliche Adresse
- Rechtsform (Unternehmen, Verein, Einzelperson), damit wir Namen von Privatpersonen nicht anzeigen
- Angaben zu den Veranstaltungen: Titel, Datum, Uhrzeit, Ort, Preis, Beschreibung, Link und die Adresse des Bildes auf der Website

Quelle ist jeweils die öffentlich zugängliche Website der Veranstalter:in. Bilder speichern wir vor einer Zustimmung nicht: Die private Vorschau lädt sie direkt von der Website der Veranstalter:in in deren Browser. Wir protokollieren, wann die Vorschau aufgerufen wurde und welche Bildadressen sie gezeigt hat, ohne IP-Adresse.`,
      },
      {
        heading: '4. Zweck und Rechtsgrundlage',
        text: `Wir fragen einmal an, ob wir die Veranstaltungen in unserem Kalender zeigen dürfen. Rechtsgrundlage für die Anfrage ist unser berechtigtes Interesse, Veranstaltungen sichtbar zu machen (Art. 6 Abs. 1 lit. f DSGVO). Die Veröffentlichung selbst erfolgt nur mit Zustimmung (Art. 6 Abs. 1 lit. a DSGVO).`,
      },
      {
        heading: '5. Empfänger',
        text: `Google Ireland Limited (Firebase: Datenbank und Hosting) und Mailgun (E-Mail-Versand, EU-Region) als Auftragsverarbeiter, wie in unserer [Datenschutzerklärung](/datenschutz) beschrieben.`,
      },
      {
        heading: '6. Speicherdauer',
        text: `- Keine Antwort: Wir senden nur diese eine E-Mail, ohne Erinnerung. Nach 90 Tagen löschen wir die Kontaktadresse und alle Angaben zu den Veranstaltungen. Übrig bleibt nur der Vermerk, dass wir angefragt haben (Name der Organisation, Website), damit wir nicht noch einmal schreiben.
- Ablehnung: Wir löschen die Angaben sofort und behalten nur einen nicht lesbaren Prüfwert (Hash) der E-Mail-Adresse und der Domain, damit wir nie wieder anfragen.
- Zustimmung: Die Veranstaltung ist sichtbar, solange sie online ist oder bis zum Widerruf.`,
      },
      {
        heading: '7. Deine Rechte',
        text: `Du hast das Recht auf Auskunft, Berichtigung, Löschung und Einschränkung der Verarbeitung sowie das Recht, der Verarbeitung zu widersprechen (Art. 15 bis 18 und 21 DSGVO). Eine Zustimmung kannst du jederzeit widerrufen. Schreib dafür formlos an [admin@thetribe.at](mailto:admin@thetribe.at).

Du kannst dich bei der Aufsichtsbehörde beschweren: Österreichische Datenschutzbehörde, Barichgasse 40-42, 1030 Wien, [www.dsb.gv.at](https://www.dsb.gv.at).`,
      },
    ],
  },
  impressum: {
    title: 'Impressum',
    description:
      'Impressum und Anbieterkennzeichnung von tribe Vorarlberg – Verein zur Förderung einer ganzheitlichen Lebensweise.',
    lastUpdated: 'Dezember 2026',
    sections: [
      {
        heading: 'Verein',
        text: `**Tribe Vorarlberg - Verein zur Förderung einer ganzheitlichen Lebensweise und Gesundheitsförderung**

ZVR-Zahl: 1865711062
Vordere Achmühlerstraße 17C
A-6850 Dornbirn
Vorarlberg / Österreich`,
      },
      {
        heading: 'Projekt',
        text: `Dieser Online Veranstaltungskalender ist ein Projekt des gemeinnützigen Vereins "Tribe Vorarlberg" welcher mit diesem Projekt seinen Zweck eine ganzheitliche, bewusste und gesundheitsfördernde Lebensweise zu fördern und zu pflegen, sowie die Unterstützung von Menschen in ihrer persönlichen, körperlichen, geistigen, sozialen, spirituellen und kulturellen Entwicklung nachkommt.`,
        peopleHeading: 'Verantwortliche',
        people: RESPONSIBLE_PEOPLE,
      },
      {
        heading: 'Onlinepräsenzen',
        channelList: true,
        text: (ctx) => {
          // One channel (today): the line as before. Several: the collapsed
          // "Region: @name" list below the section (scales to many regions).
          const handle = singleChannel(ctx.channels);
          const url =
            handle === DEFAULT_INSTAGRAM_HANDLE
              ? 'https://www.instagram.com/tribevorarlberg'
              : instagramProfileUrl(handle);
          const instagramLines =
            ctx.channels.length >= MIN_CHANNELS_FOR_LIST
              ? '- Instagram: je Region ein eigener Kanal (Liste „Unsere Instagram-Kanäle“ unten)'
              : `- Instagram: [${url}](${url})`;
          return `Dieses Impressum gilt auch für folgende Onlinepräsenzen:

- Facebook: [https://www.facebook.com/tribevorarlberg](https://www.facebook.com/tribevorarlberg)
${instagramLines}

E-Mail: [admin@thetribe.at](mailto:admin@thetribe.at)`;
        },
      },
      {
        heading: 'Kartendaten / Quellen',
        text: `Die Ortsliste für die Ortswahl stammt von [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Die Grenzen für die Regionswahl wurden vereinfacht und damit verändert. Österreich: © BEV – Bundesamt für Eich- und Vermessungswesen, laut Angabe von geoBoundaries unter der Lizenz [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). Schweiz: © swisstopo ([Nutzungsbedingungen](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste)). Liechtenstein: Natural Earth (gemeinfrei). Karte im Fenster „Wo bist du?“: Kartendaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/); Landbedeckung: ESA WorldCover 2021 ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); Kartendienst und Kartenstil: [VersaTiles](https://versatiles.org).`,
      },
      {
        heading: 'Streitschlichtung',
        text: `Die Europäische Kommission stellt eine Plattform zur Online-Streitbeilegung (OS) bereit: [https://consumer-redress.ec.europa.eu/index_de](https://consumer-redress.ec.europa.eu/index_de). Unsere E-Mail-Adresse finden Sie oben im Impressum.

Wir sind nicht bereit oder verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.`,
      },
      {
        heading: 'Haftungsausschluss',
        text: `Für die Nutzung der Website gelten außerdem unsere [Nutzungsbedingungen](/nutzungsbedingungen).

### 1. Inhalte und Veranstaltungen

Dein Tribe dient als Plattform zur Veröffentlichung und Auffindbarkeit von Veranstaltungen, Angeboten und Informationen Dritter. Die auf der Website veröffentlichten Inhalte, insbesondere Texte, Bilder, Termine, Preise, Beschreibungen und sonstige Angaben, werden teilweise von externen Veranstalter:innen und Nutzer:innen bereitgestellt.

Für die Aktualität, Richtigkeit, Vollständigkeit oder Rechtmäßigkeit der bereitgestellten Informationen übernimmt Dein Tribe keine Gewähr. Haftungsansprüche, die sich aus der Nutzung oder Nichtnutzung der auf Tribe veröffentlichten Informationen ergeben, sind ausgeschlossen, soweit gesetzlich zulässig und sofern kein vorsätzliches oder grob fahrlässiges Verhalten von Tribe vorliegt.

Dein Tribe ist nicht Veranstalter, Anbieter oder Vertragspartner der auf der Plattform präsentierten Veranstaltungen und Angebote, sofern dies nicht ausdrücklich anders angegeben ist. Für die Durchführung, Ausgestaltung, Verfügbarkeit, Qualität und rechtliche Zulässigkeit der jeweiligen Veranstaltungen und Angebote sind ausschließlich die jeweiligen Anbieter:innen verantwortlich.

### 2. Externe Links und Angebote

Auf Tribe können externe Personen und Veranstalter:innen Links zu ihren eigenen Websites, Angeboten, Buchungs- und Verkaufsseiten sowie zu anderen externen Online-Angeboten hinterlegen. Diese Links können teilweise automatisiert mit den veröffentlichten Veranstaltungen oder Profilen verknüpft werden.

Dein Tribe hat keinen Einfluss auf die Inhalte, Verfügbarkeit, Preise, Geschäftsbedingungen oder Datenschutzpraktiken dieser externen Websites und Angebote und übernimmt hierfür keine Verantwortung. Für sämtliche Inhalte und Angebote auf verlinkten externen Seiten ist ausschließlich deren jeweilige Betreiber verantwortlich.

Für Schäden, die aus der Nutzung oder Nichtnutzung externer Websites oder der dort angebotenen Informationen, Produkte oder Dienstleistungen entstehen, haftet Dein Tribe nicht, soweit gesetzlich zulässig.

Sollte Dein Tribe von rechtswidrigen oder problematischen Inhalten Kenntnis erlangen, werden diese im Rahmen der technischen und rechtlichen Möglichkeiten geprüft und gegebenenfalls entfernt bzw. die entsprechende Verlinkung deaktiviert.

### 3. Von Nutzer:innen bereitgestellte Inhalte

Personen und Veranstalter:innen, die Inhalte auf Tribe hochladen oder veröffentlichen, sind selbst dafür verantwortlich, dass ihre Texte, Bilder, Videos, Logos, Veranstaltungsinformationen und sonstigen Inhalte frei von Rechten Dritter sind und keine gesetzlichen Bestimmungen verletzen.

Mit der Übermittlung von Inhalten bestätigen die jeweiligen Nutzer:innen, dass sie über die erforderlichen Rechte zur Veröffentlichung verfügen und Dein Tribe diese Inhalte im Rahmen der Plattform veröffentlichen, bearbeiten, technisch verarbeiten und darstellen darf.

Dein Tribe übernimmt keine Verantwortung für die von Nutzer:innen bereitgestellten Inhalte und ist nicht verpflichtet, diese vor ihrer Veröffentlichung auf ihre Rechtmäßigkeit, Richtigkeit oder Vollständigkeit zu überprüfen.

Dein Tribe behält sich vor, Inhalte, die gegen gesetzliche Bestimmungen, Rechte Dritter oder die Grundsätze der Plattform verstoßen, ohne vorherige Ankündigung zu entfernen.

### 4. Urheberrecht

Die auf Tribe veröffentlichten Inhalte können sowohl von Tribe selbst als auch von externen Nutzer:innen und Veranstalter:innen stammen.

Die Urheber- und Nutzungsrechte an von Tribe selbst erstellten Texten, Bildern, Grafiken und sonstigen Inhalten verbleiben bei Tribe bzw. den jeweiligen Rechteinhaber:innen. Eine Verwendung, Vervielfältigung oder Weitergabe dieser Inhalte bedarf der entsprechenden Zustimmung, sofern keine gesetzliche Ausnahme besteht.

Die Rechte an von Nutzer:innen bereitgestellten Inhalten verbleiben bei den jeweiligen Urheber:innen bzw. Rechteinhaber:innen. Die Verantwortung dafür, dass diese Inhalte auf Tribe veröffentlicht werden dürfen, liegt bei der jeweiligen einstellenden Person.

Sollte trotz sorgfältiger Prüfung ein Inhalt ohne entsprechende Berechtigung veröffentlicht worden sein, bitten wir um einen entsprechenden Hinweis. Nach Kenntniserlangung wird Dein Tribe den betreffenden Inhalt prüfen und, sofern erforderlich, entfernen oder die weitere Veröffentlichung unterbinden.

### 5. Nutzung der Inhalte und Datenbank

Die Inhalte von Tribe dürfen ausschließlich für private, nicht-kommerzielle Zwecke genutzt werden, etwa um sich über Veranstaltungen zu informieren, einzelne Termine im eigenen Kalender zu speichern oder Veranstaltungen im persönlichen Umfeld weiterzuempfehlen.

Ohne vorherige ausdrückliche schriftliche Zustimmung von Tribe ist es nicht gestattet,

- Inhalte, insbesondere die Veranstaltungsdaten, Texte, Bilder und Veranstalterinformationen, ganz oder in wesentlichen Teilen zu kommerziellen Zwecken zu vervielfältigen, zu verbreiten, öffentlich zugänglich zu machen, zu verkaufen oder auf andere Weise weiterzuverwenden;
- die auf Tribe veröffentlichten Daten systematisch oder automatisiert auszulesen, zu kopieren oder zu sammeln (z. B. durch Web-Scraping, Crawler, Bots, das Abrufen von Datenschnittstellen oder das Auswerten von Kalender-Feeds und Kalenderdateien);
- Inhalte von Tribe in andere Plattformen, Datenbanken, Verzeichnisse, Kalender, Apps oder Dienste zu übernehmen oder dort automatisiert zu spiegeln;
- Inhalte von Tribe zum Training, zur Weiterentwicklung oder zum Betrieb von KI-Systemen oder anderen automatisierten Verfahren der Datenanalyse zu verwenden;
- Schutzmechanismen, Zugangs- oder Nutzungsbeschränkungen von Tribe zu umgehen.

Diese Einschränkungen gelten unabhängig davon, ob die Inhalte frei zugänglich sind. Die Zusammenstellung und Aufbereitung der Veranstaltungsdaten auf Tribe kann als Datenbank bzw. Datenbankwerk nach dem österreichischen Urheberrechtsgesetz (§§ 40f und 76c ff. UrhG) geschützt sein. Die allgemeine Auffindbarkeit über Suchmaschinen im üblichen Umfang bleibt davon unberührt. Gesetzlich zwingend erlaubte Nutzungen (z. B. Vervielfältigungen zum privaten Gebrauch) bleiben ebenfalls unberührt.

Hinweis: Die Rechte an den von Veranstalter:innen bereitgestellten Inhalten verbleiben bei diesen. Auch aus diesem Grund kann Dein Tribe Dritten keine Weiterverwendungsrechte an solchen Inhalten einräumen. Eine Weiterverwendung von Veranstaltungsdaten bedarf daher gegebenenfalls zusätzlich der Zustimmung der jeweiligen Rechteinhaber:innen. Personenbezogene Angaben von Veranstalter:innen und Nutzer:innen dürfen nicht für Werbe- oder Adressierungszwecke gesammelt oder weiterverarbeitet werden.

Bei Verstößen behält sich Dein Tribe vor, Zugriffe zu sperren und zivil- und urheberrechtliche Schritte einzuleiten, insbesondere auf Unterlassung, Beseitigung, Auskunft, Schadenersatz und Herausgabe des Gewinns. Anfragen zu einer Nutzung der Inhalte richten Sie bitte an [admin@thetribe.at](mailto:admin@thetribe.at).

### 6. Änderungen des Online-Angebots

Dein Tribe behält sich ausdrücklich vor, Teile der Website oder das gesamte Online-Angebot jederzeit ohne gesonderte Ankündigung zu verändern, zu ergänzen, zu löschen oder die Veröffentlichung zeitweise oder dauerhaft einzustellen.

Für die Verfügbarkeit einzelner Inhalte, Veranstaltungen, Profile oder Funktionen kann keine Gewähr übernommen werden.

### 7. Haftung

Dein Tribe haftet nicht für Schäden materieller oder ideeller Art, die aus der Nutzung oder Nichtnutzung der auf der Plattform veröffentlichten Informationen, Veranstaltungen, Angebote oder extern verlinkten Websites entstehen, soweit gesetzlich zulässig und sofern kein vorsätzliches oder grob fahrlässiges Verhalten von Tribe vorliegt.

Zwingende gesetzliche Haftungsbestimmungen bleiben unberührt.

### 8. Rechtswirksamkeit dieses Haftungsausschlusses

Sollten einzelne Bestimmungen dieses Haftungsausschlusses der geltenden Rechtslage nicht, nicht mehr oder nicht vollständig entsprechen, bleibt die Gültigkeit der übrigen Bestimmungen davon unberührt. An die Stelle der unwirksamen oder nicht anwendbaren Bestimmung tritt eine Regelung, die dem wirtschaftlichen und rechtlichen Zweck der ursprünglichen Bestimmung möglichst nahekommt.`,
      },
    ],
  },
};

function renderInline(text, keyPrefix) {
  const parts = [];
  const regex = /(\[[^\]]+\]\([^)]+?\))|(\*\*[^*]+\*\*)|(\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  let i = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const linkMatch = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(token);
      const linkText = linkMatch[1];
      const url = linkMatch[2];
      // Own pages (`/nutzungsbedingungen`, ...) stay in the tab, via the router.
      if (url.startsWith('/')) {
        parts.push(
          <Link key={`${keyPrefix}-link-${i++}`} to={url} className="legal-link">
            {linkText}
          </Link>
        );
        lastIndex = regex.lastIndex;
        continue;
      }
      const isMailto = url.startsWith('mailto:');
      const linkProps = { key: `${keyPrefix}-link-${i++}`, href: url, className: 'legal-link' };
      if (!isMailto) {
        linkProps.target = '_blank';
        linkProps.rel = 'noopener noreferrer';
      }
      parts.push(<a {...linkProps}>{linkText}</a>);
    } else if (token.startsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-bb-${i++}`}>{token.slice(2, -2)}</strong>);
    } else {
      parts.push(<strong key={`${keyPrefix}-b-${i++}`}>{token.slice(1, -1)}</strong>);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }
  return parts;
}

function LegalText({ text }) {
  const lines = text.split('\n');
  const blocks = [];
  let current = null;

  const flush = () => {
    if (current) {
      blocks.push(current);
      current = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flush();
      continue;
    }

    if (line.startsWith('#### ')) {
      flush();
      blocks.push({ type: 'h5', text: line.substring(5) });
      continue;
    }

    if (line.startsWith('### ')) {
      flush();
      blocks.push({ type: 'h4', text: line.substring(4) });
      continue;
    }

    if (line.startsWith('## ')) {
      flush();
      // `## Heading {#anchor}`: a deep-link target inside a section
      // (e.g. /datenschutz#partner).
      const anchored = /^(.*?)\s*\{#([\w-]+)\}$/.exec(line.substring(3));
      blocks.push(
        anchored
          ? { type: 'h3', text: anchored[1], id: anchored[2] }
          : { type: 'h3', text: line.substring(3) }
      );
      continue;
    }

    if (line.startsWith('- ')) {
      const item = line.substring(2);
      if (current?.type !== 'list') {
        flush();
        current = { type: 'list', items: [item] };
      } else {
        current.items.push(item);
      }
    } else {
      if (current?.type !== 'paragraph') {
        flush();
        current = { type: 'paragraph', lines: [line] };
      } else {
        current.lines.push(line);
      }
    }
  }
  flush();

  return (
    <>
      {blocks.map((block, blockIdx) => {
        if (block.type === 'h3') {
          return (
            <h3 key={blockIdx} id={block.id} className="legal-subheading">
              {renderInline(block.text, `h3-${blockIdx}`)}
            </h3>
          );
        }
        if (block.type === 'h4') {
          return (
            <h4 key={blockIdx} className="legal-subsubheading">
              {renderInline(block.text, `h4-${blockIdx}`)}
            </h4>
          );
        }
        if (block.type === 'h5') {
          return (
            <h5 key={blockIdx} className="legal-subsubsubheading">
              {renderInline(block.text, `h5-${blockIdx}`)}
            </h5>
          );
        }
        if (block.type === 'list') {
          return (
            <ul key={blockIdx} className="legal-list">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>{renderInline(item, `l-${blockIdx}-${itemIdx}`)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={blockIdx} className="legal-paragraph">
            {block.lines.map((line, lineIdx) => (
              <span key={lineIdx}>
                {renderInline(line, `p-${blockIdx}-${lineIdx}`)}
                {lineIdx < block.lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}

function PeopleList({ heading, people }) {
  return (
    <>
      <h3 className="legal-subheading">{heading}</h3>
      <ul className="legal-people">
        {people.map((p) => (
          <li key={p.name} className="legal-person">
            <img
              className="legal-person-photo"
              src={p.photo}
              alt={p.name}
              loading="lazy"
              width="200"
              height="200"
            />
            <div className="legal-person-info">
              <p className="legal-person-role">{p.role}</p>
              <p className="legal-person-name">{p.name}</p>
              {p.contacts.map((c) => (
                <a
                  key={c.href}
                  className="legal-link"
                  href={c.href}
                  {...(c.href.startsWith('http')
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
                >
                  {c.label}
                </a>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function InstagramChannelList({ channels }) {
  return (
    <details className="legal-details" data-testid="legal-instagram-channels">
      <summary>Unsere Instagram-Kanäle ({channels.length})</summary>
      <ul className="legal-list">
        {channels.map((c) => (
          <li key={c.regionId}>
            {c.regionName}:{' '}
            <a
              className="legal-link"
              href={instagramProfileUrl(c.handle)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {c.handle}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function LegalPage({ page }) {
  const data = content[page];
  // Channels of the active regions (Vorarlberg: code default when no handle is stored).
  const { regions, allRegions, pageSlug } = useRegion();
  const homePath = homePathFor({ pageSlug, regions: allRegions });
  const channels = instagramChannels(regions);
  const { hash } = useLocation();

  // Deep links such as /datenschutz#social-media: the router does not scroll to
  // the anchor by itself once the content is rendered from data.
  useEffect(() => {
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView?.();
  }, [hash, page]);

  if (!data) {
    return (
      <div className="page-container">
        <div className="legal-page">
          <p>Die gesuchte Seite wurde nicht gefunden.</p>
          <Link to={homePath} className="btn btn-secondary">
            Zurück zur Startseite
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <SeoMeta title={data.title} description={data.description} path={`/${page}`} />
      <div className="legal-page fade-enter">
        <p className="legal-updated">Stand: {data.lastUpdated}</p>
        <h1 className="legal-title">{data.title}</h1>
        <div className="legal-content">
          {data.sections.map((section, index) => (
            <section key={index}>
              <h2 id={section.anchor}>{section.heading}</h2>
              <LegalText
                text={
                  typeof section.text === 'function' ? section.text({ channels }) : section.text
                }
              />
              {section.people && (
                <PeopleList heading={section.peopleHeading} people={section.people} />
              )}
              {section.channelList && channels.length >= MIN_CHANNELS_FOR_LIST && (
                <InstagramChannelList channels={channels} />
              )}
            </section>
          ))}
        </div>
        <div className="legal-footer">
          <Link to={homePath} className="btn btn-secondary">
            Zurück zur Startseite
          </Link>
        </div>
      </div>
    </div>
  );
}
