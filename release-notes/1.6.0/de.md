## Soma 1.6.0

Soma 1.6.0 konzentriert sich auf einen kleineren Installer, korrekte Kataloge und eine durchgängig prüfbare Release-Kette.

### Wichtigste Änderungen

- Der Windows-Installer schrumpft von etwa 424 MiB auf etwa 275 MiB, der installierte Umfang von etwa 1,16 GiB auf etwa 0,95 GiB. Die Standard-Python-Laufzeit wird nun beim ersten Notebook-Einsatz mit Fortschritt, Wiederaufnahme und SHA-256-Prüfung heruntergeladen; R und weitere Python-Versionen bleiben bedarfsgesteuert.
- Der Produktkatalog enthält 1.052 indexierte Funktionen: 578 offizielle Soma-Skills (25 vorinstalliert, 553 über 19 Installationspakete verfügbar) und 474 Soma-Cloud-Skills in 28 Forschungsbereichen. 1.048 sind in der Skill-Bibliothek sichtbar. Drei proprietäre Anthropic-Büro-Skills sind quarantänisiert, weil ihre Upstream-Lizenz die Weitergabe verbietet.
- Die Spezialistenbibliothek enthält 38 Spezialisten: 3 vorinstalliert und 35 bei Bedarf installierbar.
- Die Forschungsressourcenbibliothek enthält 248 Datenquellen, erreichbar über 37 Konnektoren.
- Generierte Skill-Kataloge, Website-Zahlen und Release-Metadaten werden gegen die Quelldaten geprüft. Tests für Berechtigungen, Sitzungsziele und Werkzeugbestand wurden repariert; der Release-Baum besteht TypeScript- und ESLint-Prüfungen.

### Upgrade

- Bestehende Projekte und Forschungsverläufe bleiben erhalten.
- Der Installer ist weiterhin unsigniert. Laden Sie ihn von der offiziellen Website und prüfen Sie vor der Installation die SHA-256.
