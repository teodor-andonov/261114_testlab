# Flat Backlog

One file-first project board. Projects, streams, tasks, ideas, decisions and questions share a flat JSON document. The example is fictional.

- **Open** chooses Local or GitHub. Local opens a JSON file; on desktop Chromium Save updates the file in place. Other browsers download a copy.
- **GitHub**: create a private storage repository with a README, then create a fine-grained personal access token scoped only to that repository with Contents read/write. Enter its repository URL and token in Open → GitHub. The default branch is detected unless specified. Browse folders, open existing backlog JSON files, create folders, or create an empty backlog file.
- **Save** updates the current document's provider. **Save as** chooses a provider and destination; existing GitHub files require confirmation before replacement. Each GitHub save is a commit; the file SHA guards against overwriting a changed file. Reload or Save as a new file after a conflict.
- Remember connection (enabled by default) saves the token, repository and branch in browser localStorage. The last GitHub document reopens automatically from GitHub when the app starts. Uncheck Remember connection for memory-only access. Forget saved login removes the stored credentials (an already open document retains its current session until the page closes). Tokens are sent only to api.github.com. Testlab shares an origin across apps, so other same-origin scripts can read stored tokens; use a restricted token and do not grant access to code repositories. GitHub is online-only. Git represents empty folders using .gitkeep. The shared provider supports UTF-8 text files up to 1 MiB and folders with fewer than 1,000 entries.
- **Focus** shows status lanes. **All Entries** is a list. Search, filter, group, or sort without moving data. Commands can save view settings, create new views, reload the current file, or download a copy. Save the document to persist views.
- Select a row to edit it. Notes live in its inspector. Add text, number, checkbox, array or relationship properties. Links are stored as `{"ref":"entry-id"}`; the inspector follows links in both directions.
- A document has `version: 1`, a flat `entries` array, and a `views` array. No data-model migration is needed.
- The shared provider lives in `../shared/storage/github.mjs`. Its picker accepts a document validator and initial text. Builds copy the module into the prototype output; the shared dependency is declared in prototype.json.

Run `npm test` and `npm run build` from this folder.
