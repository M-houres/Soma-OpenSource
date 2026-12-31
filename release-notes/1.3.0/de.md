## Soma 1.3.0

Diese Version schließt die letzten Lücken der Nutzerreise vor dem allgemeinen Start: Punkte und Aufladung, Ankündigungen, Eingabe-Layout und Kostenkontrolle des Modell-Gateways.

### Höhepunkte

- Bei fehlenden Punkten öffnet Soma pro Konto einmal automatisch die Aufladung. Der Lauf stoppt, wartende Nachrichten pausieren, die Meldung zeigt benötigte und verfügbare Punkte, und nach der Aufladung kann erneut gesendet werden.
- Ankündigungen erscheinen einzeln, speichern ihren Schließstatus, aktualisieren sich beim erneuten Fokus und stören keine Dialoge für Anmeldung, Konto, Aktivität, Anleitung und Einlösecode.
- Testpunkte werden in Seitenleiste und Kontomenü mit Restbetrag und Ablaufdatum angezeigt.
- Das Eingabefeld wächst bei mehrzeiligen Texten. Das Startfenster passt in den nutzbaren Bildschirmbereich, und die unteren Bedienelemente bleiben bei 1366×768 und anderen üblichen Auflösungen erreichbar.
- Das Modell-Gateway schätzt Eingabe-Tokens mit einem Tokenizer und einem begrenzten Bildbudget und wendet das Ausgabelimit des verwalteten Modells vor der Punktereservierung an. Kurze Anfragen reservieren nicht mehr zu viel, während große tool-lastige Anfragen abgedeckt bleiben.
- Der Installer-Build prüft den erzeugten Prisma-Client, um Startfehler durch fehlendes `readOnly` zu verhindern. Geplante Aufgaben und Projektdialoge erhalten zusätzliche End-to-End-Regressionstests.

### Installation

- Laden Sie den Windows-Installer und `SHA256SUMS.txt` von der [offiziellen Downloadseite](https://soma.restin.top/download.html) herunter.
- Der Installer ist nicht signiert; Windows kann einen Hinweis auf einen unbekannten Herausgeber anzeigen. Prüfen Sie vor der Installation den SHA-256-Wert.
