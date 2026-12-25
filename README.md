# Isarn Nordwand

3D-Konfigurator und Längsdynamik-Simulator für ein fiktives Hypercar. Läuft vollständig lokal im Browser, ohne externe Dienste.

**Live:** https://v3rm1n.dev/isarn-nordwand/

## Starten

Voraussetzung: Node.js ab Version 22.12 und ein Browser mit WebGL 2.

```bash
npm install
npm run dev        # Entwicklungsserver, Adresse steht in der Ausgabe
```

```bash
npm test           # automatisierte Tests
npm run build      # Typprüfung und Produktions-Build nach dist/
npm run preview    # Produktions-Build lokal ansehen
```

## Funktionen

**Gestalten:** Lackfarbe frei wählbar, Oberfläche Glanz, Metallic, Matt oder Sichtcarbon, Carbon für Dach und Haube, vier Felgendesigns, Farben für Felgen und Bremssättel, Fahrzeughöhe, Heckflügel, Beleuchtung, Tag- und Nachtansicht.

**Auslegen:** alle Motor-, Getriebe-, Karosserie- und Reifenwerte einstellbar, Drehmomentkurve per Ziehen im Diagramm. Sechs Diagramme mit Ablesewerten und Tabellenansicht, dazu Geschwindigkeit pro Gang und Leistungsbedarf.

**Fahren:** Echtzeitfahrt mit derselben Integration wie die Berechnung. Pfeil hoch oder W gibt Gas, Pfeil runter oder S bremst; auf dem Smartphone gibt es Pedale. Die Balken des Drehzahlmessers zeigen die Drehmomentkurve des eingestellten Motors.

**Garage:** Konfigurationen speichern, laden, löschen, als JSON exportieren und importieren. Der letzte Stand wird automatisch gesichert.

## Technik

Vite, TypeScript, Three.js, Vitest. Schrift: Archivo (lokal eingebunden). Oberfläche, Diagramme und Tacho sind ohne weitere Bibliotheken geschrieben.

| Ordner | Inhalt |
| --- | --- |
| `src/physics` | Rechenkern, reine Funktionen |
| `src/state` | Konfiguration, Prüfung von Eingaben, Speicherung |
| `src/three` | Fahrzeugmodell, Materialien, Showroom |
| `src/ui` | Bedienelemente, Diagramme, Tacho, Ansichten |
| `tests` | Tests für Physik und Konfiguration |

Das Fahrzeug ist komplett im Code beschrieben. Die Karosserie ist eine implizite Fläche (`bodyField.ts`), die beim Start vernetzt wird. Radhäuser, Glas, Fugen und Lufteinlässe schneidet der Shader pixelgenau (`shellMaterial.ts`).

Gerendert wird nur, wenn sich etwas ändert. Bei zu niedriger Bildrate sinkt die Auflösung schrittweise.

Formeln und Annahmen: [docs/FORMELN.md](docs/FORMELN.md)

## Tests

31 automatisierte Tests, unter anderem Kräftegleichgewicht bei Höchstgeschwindigkeit, Vergleich mit analytischen Lösungen, Unabhängigkeit von der Schrittweite, Verhalten an allen Bereichsgrenzen und Umgang mit defekten Dateien.

Die Bedienung wurde zusätzlich per Skript in Chromium geprüft (Desktop und Smartphone-Größe, NVIDIA RTX 3060). Dieses Skript ist nicht Teil des Projekts.

## Bekannte Einschränkungen

- Die Scheiben sind dunkel getönt, es gibt keinen modellierten Innenraum. Türen und Hauben lassen sich nicht öffnen.
- Die Reifengröße ist am Modell nur zwischen 318 und 378 mm Radius sichtbar, weil sonst das Radhaus nicht passt. Die Breite ändert das Modell nur leicht. Die Berechnung nutzt immer den echten Wert.
- Räder drehen bei hohem Tempo sichtbar langsamer als in Wirklichkeit, weil sie sonst flimmern. Eine Unschärfescheibe ergänzt den Eindruck.
- Die Fahrzeughöhe ist rein optisch und beeinflusst die Berechnung nicht.
- Firefox, Safari und echte Smartphones wurden nicht getestet.
- Vereinfachungen der Physik stehen in der Formeldokumentation.
