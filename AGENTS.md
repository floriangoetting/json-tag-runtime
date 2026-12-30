Die JSON-Tag-Runtime ist ein eigenständiges Projekt für Websites, Web-Apps und
Backends ohne Client-GTM und die Quelle für die Core-, Browser- und Node-Builds. Das
JSON-Tag-Template für den Client-GTM wird bewusst getrennt entwickelt: keinen Code
teilen und keine Dateien zwischen den Repositories synchronisieren.

Änderungen an der Versandlogik gehören unter `src/` und nicht direkt in generierte
Dateien unter `dist/`.

Vor dem Abschluss von Änderungen immer ausführen:

```bash
npm run check
```

Consumer installieren das npm-Paket `json-tag-runtime`. Ohne npm können die ESM-Builds
für Browser und Node.js in beliebige Consumer-Pfade exportiert werden:

```bash
npm run export:esm -- /path/to/browser.js /path/to/node.js
```

In Consumer-Repositories sind diese beiden Dateien reine Build-Artefakte und
dürfen nicht unabhängig weiterentwickelt werden. Runtime und Consumer behalten
getrennte Git-Historien.

Ein Tag `v<version>` veröffentlicht das Paket über `.github/workflows/publish.yml` auf npm und
legt das GitHub-Release mit dem Text aus `CHANGELOG.md` an.
Kein npm-Publish, Push, Tag oder Release ohne ausdrückliche Freigabe ausführen.
