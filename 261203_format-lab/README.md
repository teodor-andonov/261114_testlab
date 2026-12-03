# Format Lab

Browser-only comparison of JSON and YAML 1.2 over one JSON-compatible runtime object. Uses real parsers/serializers (native JSON and yaml) and gpt-tokenizer's o200k_base encoding. No service or AI API; dependencies are bundled at build time. 

## Demo cases
- Penbook: Markdown-rich research note and nested/freeform composition board.
- Archbook: view descriptor, adjustable 10–500 panel records, and manual multi-value tags.

Penbook and Archbook demos are synthetic. Website Builder uses an unchanged public `content/site.json` snapshot from `teodor-andonov/ta-website-builder-261012` at `e875bd8b18a297acbffec3fd35d0ae7bd01f7004` (125,799 bytes). Apply source edits to synchronize formats; copy/download each source or open an existing local file. Compact JSON toggle controls the baseline. The preview is a simplified data visualization, not a full document or CAD renderer.

Metrics: tokens, UTF-8 bytes, lines and savings relative to selected JSON. Benchmark measures 7 warmed encode/parse runs, reporting medians and deep semantic equality. Does not measure agent accuracy, full agent tokens, or human comprehension. Use the independent editing exercises in the app for those tests. Formatting, comments and source-level identity are not part of semantic equality; YAML aliases expand into independent values; cyclic, oversized, or non-JSON values are rejected.

Run: npm install; npm test; npm run dev; npm run build (build/index.html). Testlab owns the PWA shell. No changes to shared infrastructure.

## YAML styles
- Block: conventional YAML.
- Compact: native flow lists and short mappings, multiline Markdown stays literal.
- Tabular: adds explicit `!table` mappings for uniform collections (at least three records, two to sixteen shared fields; scalar or short scalar-list cells). Columns and row widths are validated and decoded into the original array of objects. This is a Format Lab application-specific YAML tag, not standard YAML object-array semantics; use Block or Compact for general interoperability. Ordinary columns/rows mappings are not interpreted as tables.

## References and editor
CodeMirror provides JSON/YAML syntax highlighting, line numbers and folding. The optional Reuse objects toggle deduplicates exactly identical collections of at least 48 serialized characters (at least two entries), emitting standard YAML anchors/aliases. This does not establish shared mutable object identities. Aliases are expanded with resource and cycle limits. Tables are not formed from collections containing anchors or aliases, to avoid losing reference targets. Use explicit application IDs for durable cross-document/model references.
