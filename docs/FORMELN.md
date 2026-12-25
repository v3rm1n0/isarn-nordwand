# Formeln und Annahmen

Der Rechenkern liegt in `src/physics/` und hat keine Abhängigkeit zu Oberfläche oder 3D-Szene. Alle Größen werden intern in SI-Einheiten gerechnet.

## Motor (`engine.ts`)

Die Drehmomentkurve besteht aus neun Stützpunkten s(n/n_max) zwischen 0 und 1. Dazwischen wird monoton kubisch interpoliert (Fritsch-Carlson), damit die Kurve nicht über die Punkte hinausschwingt.

    M(n) = min( M_nenn · s(n/n_max) ,  P_nenn / ω )      ω = 2π n / 60
    P(n) = M(n) · ω

Die Nennleistung wirkt als Obergrenze. Reicht das Drehmoment nicht aus, um sie zu erreichen, zeigt die Anwendung die tatsächliche Spitzenleistung. Oberhalb von n_max ist M = 0.

## Übersetzung und Reifen (`forces.ts`)

    r = Felge · 25,4 mm / 2 + Breite · Querschnitt
    n(v) = v / r · i_Gang · i_Achse · 60 / 2π
    v_Gang = 2π n_max / 60 · r / (i_Gang · i_Achse)

Gerechnet wird mit dem unbelasteten Radius, ohne Einfederung und ohne Wachstum bei hohem Tempo.

## Fahrwiderstände

    F_Luft   = ½ ρ · c_w · A · v²                     ρ = 1,204 kg/m³ (20 °C, 1013 hPa)
    F_Abtrieb = ½ ρ · c_A · A · v²
    f(v)     = f_0 · (1 + v / 160,9 km/h)             nach Gillespie
    F_Roll   = f(v) · (m g + F_Abtrieb)

Der Heckflügel erhöht c_w um bis zu 0,05 und c_A um bis zu 0,45, linear zur Stellung. Beide Werte sind Annahmen. Steigung und Wind sind null.

## Zugkraft und Haftung

    F_Rad  = M(n) · i_Gang · i_Achse · η / r          η: Allrad 0,89, Heck 0,92, Front 0,93
    F_Zug  = min( F_Rad , F_Haft )

Haftgrenze mit dynamischer Achslast, Schwerpunkthöhe h = 0,43 m, Radstand L = 2,72 m:

    Allrad:  F_Haft = μ (m g + F_Abtrieb)
    Heck:    F_Haft = (μ N_h − k R) / (1 − k)         k = μ h / L
    Front:   F_Haft = (μ N_v + k R) / (1 + k)

N_h und N_v sind die statischen Achslasten (58 % / 42 %) plus Abtriebsanteil (60 % / 40 %), R der gesamte Fahrwiderstand. Die Formeln folgen aus N = N_stat ± m a h / L mit m a = F − R. Beim Allrad wird eine ideale Momentenverteilung angenommen.

## Höchstgeschwindigkeit (`simulate.ts`)

- **Theoretisch:** Höchstdrehzahl im längsten Gang, ohne Widerstände.
- **Realistisch:** erste Geschwindigkeit, bei der die beste Zugkraft unter den Fahrwiderstand fällt. Suche in 600 Schritten, danach 50 Bisektionsschritte. Gibt es keinen Schnittpunkt, begrenzt die Übersetzung.

Leistungsbedarf am Motor: `P = (F_Luft + F_Roll) · v / η`

## Beschleunigung

    dv/dt = (F_Zug − F_Luft − F_Roll) / m_eff
    m_eff = m + (4 J_Rad + J_Motor · i²) / r²         J_Rad = 1,2 kg m², J_Motor = 0,12 kg m²

Integration mit Runge-Kutta 4. Ordnung und 5 ms Schrittweite. Die Zeitpunkte 100, 200 und 300 km/h werden innerhalb des Schritts linear interpoliert.

- **Anfahren:** Die Kupplung hält den Motor bei 45 % von n_max, bis die Raddrehzahl aufholt.
- **Schalten:** sobald der nächste Gang mehr Zugkraft liefert, spätestens bei 99,5 % von n_max. Während der Schaltzeit ist die Zugkraft null.
- **Bremsen:** alle vier Räder an der Haftgrenze, a = −(μ (m g + F_Abtrieb) + F_Luft + F_Roll) / m.

## Nicht modelliert

Reifenschlupf, Reifentemperatur, Ladedruckaufbau, Kurvenfahrt, Wankbewegung, Motorbremse. Die Reifenbreite wirkt nur über den Radius, nicht auf die Haftung.
