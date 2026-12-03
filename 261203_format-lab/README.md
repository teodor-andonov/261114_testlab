# Format Lab

Browser-only comparison of JSON, YAML 1.2 and TOON over one JSON-compatible runtime object. Uses real parsers/serializers (native JSON, yaml, @toon-format/toon) and gpt-tokenizer's o200k_base encoding. No service or AI API; dependencies are bundled at build time. 

## Demo cases
- Penbook: Markdown-rich research note and nested/freeform composition board.
- Archbook: view descriptor, adjustable 10–500 panel records, and manual multi-value tags.

Demos are synthetic, shaped after the standalone projects, not guaranteed importable production files. Apply source edits to synchronize formats; copy/download each source or open an existing local file. Compact JSON toggle controls the baseline. The preview is a simplified data visualization, not a full document or CAD renderer.

Metrics: tokens, UTF-8 bytes, lines and savings relative to selected JSON. Benchmark measures 7 warmed encode/parse runs, reporting medians and deep semantic equality. Does not measure agent accuracy, full agent tokens, or human comprehension. Use the independent editing exercises in the app for those tests. Formatting, comments and source-level identity are not part of semantic equality; YAML aliases/non-JSON values are intentionally rejected.

Run: npm install; npm test; npm run dev; npm run build (build/index.html). Testlab owns the PWA shell. No changes to shared infrastructure.
