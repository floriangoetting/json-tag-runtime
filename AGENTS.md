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

Solange die Runtime noch nicht veröffentlicht ist, können die ESM-Builds für
Browser und Node.js reproduzierbar in beliebige Consumer-Pfade exportiert
werden:

```bash
npm run export:esm -- /path/to/browser.js /path/to/node.js
```

In Consumer-Repositories sind diese beiden Dateien reine Build-Artefakte und
dürfen nicht unabhängig weiterentwickelt werden. Runtime und Consumer behalten
getrennte Git-Historien.

Der Paket- und Repository-Name `json-tag-runtime` ist bis zur ersten
Veröffentlichung ein Arbeitsname. Kein npm-Publish, GitHub-Repository, Push
oder Release ohne ausdrückliche Freigabe ausführen.
