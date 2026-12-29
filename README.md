# Zehntausender – Spielstände

Eine installierbare PWA zum Erfassen und Vergleichen von Ergebnissen im 1000er-Würfelspiel und in Kartenspielen. Sie funktioniert auf Smartphone und Desktop, auch offline nach dem ersten Laden.

## Funktionen

- Die Setup-Ansicht enthält Spielerverwaltung sowie Spielmodus und Spieltag. Zwei bis sechs Spieler lassen sich jederzeit durch Hinzufügen oder Entfernen anpassen.
- Drei Spielmodi: Zehntausender, Kartenspiel und Zähler. Im Zähler-Modus sichern „Spielstand sichern“ die Ergebnisse für den gewählten Tag und setzen alle Spieler anschließend auf null. Im Zähler-Modus wird eine Spielerkarte zum Erhöhen um eins angeklickt und das Minus-Symbol zum Verringern verwendet. Im Kartenspiel-Modus gibt es je Spieler ein allgemeines Punktzahlfeld.
- Eine Balkenübersicht zeigt die Punktestände des laufenden Spiels. Die Gesamtübersicht zählt nur Spiele des heutigen Tages. Im Kartenspiel-Modus zeigt die Tabelle Rundensiege und Gesamtsummen je Spieler sowie die Summenzeile.
- Die Eingabekarten folgen ab dem gewählten Startspieler der festen Reihenfolge; beim Ändern des Startspielers bleiben bereits eingetragene Werte erhalten.
- Alle Runden einer Partie werden in einer Karte zusammengefasst und beim Speichern aktualisiert. Im Zehntausender-Modus endet das Spiel automatisch, sobald ein Spieler mehr als 10.000 Punkte erreicht. Im Kartenspiel-Modus wird die Partie manuell beendet. Wer dann die höchste Gesamtsumme hat, gewinnt; bei Gleichstand teilen sich die Spieler den Sieg. Die Punktestände starten erst beim Start der nächsten Partie bei null.
- Der gewählte Modus wird pro Runde, Partie, Verlaufseintrag und CSV-Zeile gespeichert. Innerhalb einer laufenden Partie kann der Modus nicht gewechselt werden.
- Der Spieler mit dem niedrigsten Punktestand im laufenden Spiel ist als Startspieler vorgeschlagen. Für jedes Spiel kann der Startspieler manuell gewählt werden.
- Partien können einem Spieltag zugeordnet werden; der Verlauf gruppiert sie nach Tag. Der Spieltag ist beim Erfassen auswählbar und standardmäßig auf heute gesetzt. Eine Karte lässt sich samt allen erfassten Runden löschen.
- Ein Monatskalender hebt Spieltage farblich hervor und zeigt für den ausgewählten Tag nur die Summen abgeschlossener Partien.
- CSV-Export aller Spielergebnisse, nach Spieltag und Spiel sortiert, für Tabellenkalkulationen.
- Lokale Speicherung im Browser; einzelne Spiele oder alle Spielstände können mit Sicherheitsabfrage gelöscht werden. Beim Zurücksetzen bleiben Spielernamen und Reihenfolge erhalten.
- Helles Design als Standard, optionales dunkles Design mit gespeicherter Auswahl; beide orientieren sich an der blau-grauen Farbpalette der Rundenkampf-App.
- Für Smartphones optimierte Eingaben und Schaltflächen mit großen Touch-Flächen.
- Zahlen in Würfel- und Erfolgsfeldern werden beim Antippen markiert und können direkt überschrieben werden.

## Lokal starten

Im Projektordner einen statischen Webserver starten:

```sh
python3 -m http.server 8000
```

Danach `http://localhost:8000` öffnen. Die App kann unter HTTPS oder auf `localhost` installiert werden. Auf iOS in Safari „Teilen“ → „Zum Home-Bildschirm“, auf Android im Browsermenü „App installieren“ auswählen.

Wenn auf dem Homescreen noch ein älteres App-Symbol liegt, dieses entfernen, die Seite in Safari neu laden und die App erneut zum Home-Bildschirm hinzufügen.

## Datenspeicherung

Die Daten werden lokal im Browser dieses Geräts gespeichert und nicht synchronisiert oder an einen Server übertragen. Der CSV-Export erstellt eine Tabelle mit einer Zeile pro Spieler und Spiel.

In älteren Spielständen gespeicherte 1.000er werden in der Übersicht zu den 10.000ern addiert.
