## Soma 1.4

Soma 1.4 ist die erste öffentliche Version: kleinere und schnellere Installation, mit einer Abrechnung, die sich aus dem Ledger erklären und abgleichen lässt.

### Highlights

- Punkte und Abrechnung sind durchgängig prüfbar: Preise behalten eine nur ergänzende Versionshistorie, jede Belastung speichert die verwendete Preisversion, und Betrieb kann Guthaben, Nutzung, Aufladungen und Erstattungen in einem Bericht abgleichen.
- Die Zulassung bei niedrigem Guthaben folgt der Vertrauensschwelle von 20 Yuan. Darüber wird nur ein positives Guthaben verlangt; darunter wird vor der Ausführung eine Schätzung reserviert.
- Ausgelieferte Aufrufe werden nach tatsächlicher Nutzung abgerechnet. Übersteigt die Nutzung das Restguthaben, kann das Konto negativ werden; neue Aufrufe liefern 402, bis eine Aufladung das Guthaben wiederherstellt.
- Der Installer ist etwa 424 MiB groß, die Installation etwa 1,139 MiB. Die standardmäßige Python-Laufzeit ist im Installer enthalten, sodass eine Erstinstallation ihre Analyseumgebung ohne Netzwerk einrichten kann; R und andere Python-Versionen werden weiterhin bei Bedarf geladen.
- 16 Forschungs-Experten sind enthalten (3 vorinstalliert, 13 auf Abruf). Sie stehen nach der Erstinstallation im Experten-Menü zur Auswahl, ohne den Online-Marktplatz zu erreichen.
- Geplante Aufgaben und der Zielmodus sind absichtlich nicht Teil von 1.4. Vorhandene lokale Daten bleiben erhalten, aber beide Funktionen werden weder angezeigt noch ausgeführt.

### Installation

- Laden Sie den Windows-Installer und `SHA256SUMS.txt` von der [offiziellen Downloadseite](https://soma.restin.top/download.html) herunter.
- Dieser Build ist möglicherweise nicht signiert. Wenn Windows einen unbekannten Herausgeber anzeigt, prüfen Sie vor der Installation den SHA-256-Wert.

