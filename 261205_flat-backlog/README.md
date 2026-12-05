# Flat Backlog

One file-first project board. Projects, streams, tasks, ideas, decisions and questions are all entries in the same JSON array. The static app has no database, OAuth or network storage. The bundled example is illustrative and contains no private backlog contents.

- **Focus** shows status lanes. **All Entries** is a list. Search, filter, group, or sort without moving data. Open **Commands** to save your view settings or create another saved view, then save the JSON.
- Select a row to edit it. Notes live in its inspector. Add text, number, checkbox, array or relationship properties. Links are stored as `{"ref":"entry-id"}`; the inspector can follow links in both directions.
- In desktop Chromium, **Open JSON** reads an existing file and **Save** updates that file after you grant write access. A fresh sample uses **Save JSON** to create a file. On browsers without writable file handles, open and download a copy instead.
- Use **Commands → Reload open file** to reload a changed file. With Drive for desktop, open the synced local file and wait for Drive to finish syncing before switching editors. This is not simultaneous editing; there is no merge or conflict detection.
- A document has `version: 1`, a flat `entries` array, and a `views` array. View definitions contain filters, sort, grouping and layout, not duplicated entries.

Run `npm test` for data-model tests and `npm run build` to write the static files to `build/`.
