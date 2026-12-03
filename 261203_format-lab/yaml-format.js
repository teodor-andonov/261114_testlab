import { Document, parseDocument, visit, isScalar, isSeq, isMap } from 'yaml';

// The tag is explicit so ordinary {columns, rows} objects are never reinterpreted.
const tableTag = { tag: '!table', collection: 'map', resolve: value => value };
const options = { version: '1.2', strict: true, uniqueKeys: true, customTags: [tableTag] };
const stringifyOptions = { lineWidth: 0, blockQuote: 'literal', aliasDuplicateObjects: false };
const shortScalar = n => isScalar(n) && (typeof n.value !== 'string' || (!n.value.includes('\n') && n.value.length <= 80));
const simpleCell = n => shortScalar(n) || (isSeq(n) && n.items.length <= 12 && n.items.every(shortScalar));
const cellValue = n => {
  if (isScalar(n)) return n.value;
  if (isSeq(n) && n.items.every(isScalar)) return n.items.map(x => x.value);
  throw Error('Table cells must be scalar values or scalar lists');
};
const mapKeys = n => n.items.map(p => {
  if (!isScalar(p.key) || typeof p.key.value !== 'string') throw Error('YAML mapping keys must be strings');
  return p.key.value;
});

export function parseYAML(source) {
  const doc = parseDocument(source, options);
  if (doc.errors.length || doc.warnings.length) throw Error([...doc.errors, ...doc.warnings].map(e => e.message).join('; '));
  // Validate before converting tags: aliases and non-string keys are not JSON values.
  visit(doc, {
    Alias() { throw Error('YAML aliases are not supported'); },
    Map(_, n) { mapKeys(n); }
  });
  visit(doc, {
    Map(_, n) {
      if (n.tag !== '!table') return;
      const fields = mapKeys(n);
      if (fields.length !== 2 || !fields.includes('columns') || !fields.includes('rows')) throw Error('!table requires exactly columns and rows');
      const cols = n.get('columns', true), rows = n.get('rows', true);
      if (!isSeq(cols) || !cols.items.length || !cols.items.every(x => isScalar(x) && typeof x.value === 'string')) throw Error('Table columns must be a nonempty string list');
      const keys = cols.items.map(x => x.value);
      if (new Set(keys).size !== keys.length) throw Error('Duplicate table column');
      if (!isSeq(rows)) throw Error('Table rows must be a sequence');
      const records = rows.items.map(row => {
        if (!isSeq(row) || row.items.length !== keys.length) throw Error('Table row length must match columns');
        return Object.fromEntries(keys.map((key, i) => [key, cellValue(row.items[i])]));
      });
      return doc.createNode(records);
    }
  });
  return doc.toJS({ maxAliasCount: 0 });
}

function tryTable(doc, seq) {
  if (seq.items.length < 3 || !seq.items.every(isMap)) return;
  const keys = mapKeys(seq.items[0]);
  if (keys.length < 2 || keys.length > 16) return;
  if (!seq.items.every(row => row.items.length === keys.length && keys.every(k => row.has(k) && simpleCell(row.get(k, true))))) return;
  const rows = seq.items.map(row => keys.map(k => cellValue(row.get(k, true))));
  const table = doc.createNode({ columns: keys, rows });
  table.tag = '!table';
  table.get('columns', true).flow = true;
  for (const row of table.get('rows', true).items) row.flow = true;
  return table;
}
export function stringifyYAML(value, mode = 'block') {
  const doc = new Document(value, { ...options, aliasDuplicateObjects: false });
  if (mode !== 'block') {
    visit(doc, {
      Seq(_, n) {
        if (mode === 'tabular') {
          const table = tryTable(doc, n);
          if (table) return table;
        }
        if (n.items.length <= 12 && n.items.every(shortScalar)) n.flow = true;
      },
      Map(_, n) {
        if (!n.tag && n.items.length <= 4 && n.items.every(p => shortScalar(p.key) && shortScalar(p.value))
          && n.items.reduce((sum,p) => sum + String(p.key.value).length + String(p.value.value).length + 4, 0) <= 100) n.flow = true;
      }
    });
    // Keep the document root and table envelope vertically readable.
    if (isMap(doc.contents)) doc.contents.flow = false;
  }
  return doc.toString(stringifyOptions);
}
