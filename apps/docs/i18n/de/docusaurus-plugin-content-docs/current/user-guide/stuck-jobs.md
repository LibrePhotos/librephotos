---
title: "Wenn ein Job hängen bleibt"
description: "Wann LibrePhotos einen Job als fehlgeschlagen markiert, wie du einen Job anhältst und wie du ihn aus der Liste entfernst."
---

LibrePhotos prüft jede Stunde, welche Jobs einen Tag lang keinen Fortschritt gemacht haben, und markiert sie als fehlgeschlagen, mit dem Fehler „Job made no progress for 24 hours“ (Der Job hat 24 Stunden lang keinen Fortschritt gemacht). Der Job behält die Fehler, die er schon aufgezeichnet hatte. Ein Job, der tagelang läuft, aber weiter Fortschritte macht, wie der erste Scan einer großen Bibliothek, wird in Ruhe gelassen. Die Schwelle ist die Variable `STUCK_JOB_HOURS` (siehe [Umgebungsvariablen](../installation/environment-variables.md#stuck-jobs)).

<Since version="1.5.0" /> Auch ein Job, mit dem ein laufender Worker noch beschäftigt ist, wird in Ruhe gelassen, egal wie lange er ohne Fortschritt bleibt: **Ähnliche Gesichter finden** meldet keinen, während er die Gesichter einer großen Bibliothek gruppiert.

<Since version="1.7.0" /> Das gilt auch für einen Job, dessen Arbeit noch in der Warteschlange wartet, zum Beispiel hinter dem Scan einer großen Bibliothek eines anderen Benutzers: Er startet, wenn er an der Reihe ist.

<Since version="1.7.0" /> Ein Job führt jetzt immer genau die Fotos aus, die er beim Start gezählt hat, und erreicht mit dem letzten von ihnen 100 %. Fotos, die die Arbeit erst brauchen, nachdem er gestartet ist, warten auf den nächsten Lauf.

<Since version="1.7.0" /> Einige Jobs betreffen den ganzen Server und nicht die Bibliothek eines Benutzers: **Ortsnamen nachschlagen**, **Dateiinhalte prüfen**, **Modelle herunterladen** und die Upgrade-Aufgaben (etwa **Fotodetails aus Vorschaubildern entfernen**). Davon läuft jeweils nur einer zugleich, egal welcher Admin ihn startet. Ein zweiter Start antwortet, dass der Job schon läuft. Ein Scan startet nicht, solange ein Verschieben oder Umbenennen deiner Fotos läuft, ebenso wie ein Verschieben auf einen Scan wartet. Ein Verschieben oder Umbenennen weniger Fotos auf einmal erscheint deshalb in der Jobliste als kurzer Job **Fotos verschieben** oder **Fotos umbenennen**. Ein Job, der in der Warteschlange wartet, bis er an der Reihe ist, zählt als laufend, egal wie lange er wartet, damit derselbe Job in der Zwischenzeit nicht zweimal gestartet wird.

<Since version="1.5.0" /> Wenn LibrePhotos neu startet, während Jobs laufen (ein Update, eine geänderte Compose-Datei, ein Neustart des Computers, ein Worker, der wegen zu hohen Speicherverbrauchs beendet wurde), läuft die Arbeit, die das alte Backend schon aus der Warteschlange genommen hatte, etwa 10 Minuten nach dem Neustart noch einmal. Ein Scan, der so unterbrochen wurde, erreicht trotzdem 100 % und startet seine Folgejobs.

Wenn ein Job noch läuft und du ihn anhalten willst, benutze die Schaltfläche **Abbrechen** in seiner Zeile der **Worker-Protokolle** oder auf seiner Detailseite, oder die unter dem Fortschrittsbalken im Kontomenü. Ein Dialog fragt zuerst nach. **Weiterlaufen lassen** lässt den Job in Ruhe. Das Abbrechen markiert den Job als abgebrochen und beendet und entfernt alle seine Schritte, die noch in der Warteschlange warten. Jobs prüfen beim Arbeiten, ob abgebrochen wurde, und halten an ihrem nächsten Kontrollpunkt an. Es kann also einige Sekunden dauern, bis ein laufender Job tatsächlich anhält. Fotos, die ein Scan schon aus der Warteschlange genommen hat, werden übersprungen. Ein Modell-Download oder ein Download ausgewählter Fotos läuft weiterhin bis zum Ende. **Ähnliche Gesichter finden** ist die eine Ausnahme, während er die Gesichtsgruppen neu aufbaut: Er beendet den Neuaufbau, damit du nicht ohne Gruppen dastehst, startet aber danach nicht **Weitere Fotos dieser Personen finden**. Das Abbrechen gibt die Warteschlange sofort für einen neuen Job frei. Du musst den Eintrag danach also nicht entfernen. Der nächste Scan holt nach, was ein abgebrochener oder fehlgeschlagener Scan, ein Tagging, eine Geolokalisierung oder ein Gesichtsscan übrig gelassen hat.

Die Schaltfläche **Entfernen** (oder **Eintrag entfernen** im **⋮**-Menü einer Zeile) löscht nur den Protokolleintrag aus der Datenbank: Sie hält einen laufenden Job **nicht** an. Benutze sie für einen Job, der wirklich abgestürzt ist (nichts kommt voran, und die Protokolle zeigen einen unsauberen Fehler), damit die Warteschlange wieder neue Jobs annimmt.

Wenn du einen beendeten Job entfernst, werden sein Eintrag und sein Ergebnis gelöscht. In deiner Bibliothek ändert sich nichts. Zwei Läufe sind anders, weil ein späterer Lauf von ihnen ausgeht:

- Der neueste Scan des ganzen Fotoordners, der jede Datei erreicht hat, ist der Bezugspunkt für den nächsten normalen Scan, der nur die Dateien neu liest, die sich seitdem geändert haben (siehe [Fotos scannen](job-system.md#scan-photos)). Ohne ihn liest der nächste normale Scan jede Datei deiner Bibliothek noch einmal, wie es ein vollständiger Scan tut. Deshalb sind **Entfernen** und **Eintrag entfernen** bei ihm ausgegraut, und wenn du darauf zeigst, steht dort „Dieser Scan ist die Referenz für den nächsten inkrementellen Scan“. LibrePhotos lehnt es auch auf jedem anderen Weg ab, ihn zu entfernen, auch für einen Admin. Er kann entfernt werden, sobald ein neuerer Scan der ganzen Bibliothek beendet ist. Ein abgebrochener Scan, ein Scan einiger ausgewählter Dateien oder ein Nextcloud-Scan ersetzt ihn nicht. Dieser Scan bleibt auch bei der automatischen Bereinigung alter Jobs erhalten.
- Der neueste vollständige Lauf von **Geodaten hinzufügen**: Der nächste schlägt die Fotos nach, die seit seinem Start hinzugekommen sind. Entfernst du ihn, schlägt der nächste Lauf die Orte jedes Fotos nach, das seit dem Lauf davor hinzugekommen ist, oder aller deiner Fotos, wenn keiner übrig ist. Der Bestätigungsdialog warnt davor.

<Since version="1.6.0" /> Um eine lange Liste auf einmal zu leeren, öffne **Kontomenü > Meine Jobs** und klicke auf **Abgeschlossene Jobs entfernen**. Ein Dialog sagt, wie viele Jobs wegfallen. Es entfernt die Einträge deiner beendeten Jobs, egal ob sie abgeschlossen, fehlgeschlagen oder abgebrochen wurden. Es behält einen Job, der noch läuft oder in der Warteschlange ist, den Scan, an dem der nächste normale Scan gemessen wird, und jeden Lauf von **Geodaten hinzufügen**, der alle seine Fotos durchlaufen hat. In deiner Bibliothek ändert sich also nichts, und die nächsten Scans funktionieren wie bisher. Die Schaltfläche ist mit Begründung ausgegraut, wenn nichts zu entfernen ist. Sie ist nicht in der Tabelle **Worker-Protokolle** der Administration, die die Jobs aller Benutzer auflistet. Entferne diese einzeln.

## Frühere Versionen {#earlier-versions}

Was in älteren Versionen anders war, die neueste zuerst.

**Bis 1.6.0**

- Ein Job, der mehr als einen Tag in der Warteschlange wartete, wurde als fehlgeschlagen markiert und tat nichts, wenn er an der Reihe war.
- Ein Job konnte unter 100 % stehen bleiben, wenn ein anderer Job in der Zwischenzeit einige seiner Fotos erledigt hatte (er zählte dann einen Tag lang als laufend und hielt den nächsten Start auf), oder 100 % erreichen und seine Folgejobs starten, bevor alle seine Fotos fertig waren. Arbeit, die nach einem Neustart noch einmal lief, wurde doppelt gezählt.
- Zwei Admins konnten denselben serverweiten Job nebeneinander laufen lassen, und ein Scan konnte mitten in einem Verschieben starten.

**Bis 1.5.1**

- **Meine Jobs** konnte nur einen Job pro Klick entfernen.

**Bis 1.4.0**

- Ein Job, an dem ein Worker noch arbeitete, konnte als fehlgeschlagen markiert werden und stand auch dann noch als fehlgeschlagen da, nachdem er geklappt hatte.
- Nach einem Neustart blieb die Arbeit, die das alte Backend aus der Warteschlange genommen hatte, monatelang dort: Der Scan blieb knapp vor 100 % stehen, wurde einen Tag später als fehlgeschlagen markiert und startete seine Folgejobs nie.

**Bis 1.3.0**

- Jeder Job wurde 24 Stunden nach seinem Start als fehlgeschlagen markiert, auch wenn er noch arbeitete.
- Ein abgebrochener Scan importierte die Fotos weiter, die er eingereiht hatte, und die Erkennung von Duplikaten und Stapeln, das Gesichtstraining, die Such-Embeddings, die Reparatur der Dateivarianten und die Ereignisalben liefen bis zum Ende.
- Der Bezugs-Scan konnte entfernt werden, und der nächste Scan las dann die ganze Bibliothek noch einmal. Der Bestätigungsdialog konnte nicht erkennen, welcher Scan der Bezugspunkt war, und warnte auch bei **Gesichter scannen**, das die Fotos wählt, bei denen noch nicht nach Gesichtern gesucht wurde, egal was vorher lief.
- **Abbrechen** und **Entfernen** handelten beim ersten Klick, ohne zu fragen.
