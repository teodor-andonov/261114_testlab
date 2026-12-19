import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,replace,spliceSource,handlesFor,addDeclaration} from '../src/model.ts';
import {lineSource} from '../src/seeds.ts';
const result=(source:string,name:string)=>parse(source).entries.get(name)!.value;
test('rewiring affects only the chosen relationship and preserves comments',()=>{
  const m=parse(lineSource);
  const span=m.entries.get('span')!, brace=m.entries.get('brace')!.value;
  const changed=spliceSource(lineSource,[replace(span.args[1],'D')]);
  assert.match(changed,/line\(A, \/\* shared end \*\/ D\)/);
  assert.deepEqual(result(changed,'B'),result(lineSource,'B'));
  assert.deepEqual(result(changed,'brace'),brace);
  assert.notDeepEqual(result(changed,'span'),span.value);
  const re=parse(changed),b=re.entries.get('B')!, move=handlesFor(re,b)[0];
  const moved=spliceSource(changed,move.edits([0,3,2],[1,0,0]));
  assert.notDeepEqual(result(moved,'brace'),brace);
  assert.deepEqual(result(moved,'span'),result(changed,'span'));
});
test('construction defines available handles and bounded inputs',()=>{
  const m=parse(lineSource);
  const h=(name:string)=>handlesFor(m,m.entries.get(name)!);
  assert.deepEqual(h('span').map(x=>x.mode),['point','point']);
  assert.deepEqual(h('ray').map(x=>x.mode),['point','vector','length']);
  assert.equal(h('seam').length,0);
  const rotated=spliceSource(lineSource,h('ray')[1].edits([0,0,0],[0,1,0]));
  assert.notDeepEqual(result(rotated,'ray'),result(lineSource,'ray'));
  const stretched=spliceSource(lineSource,h('ray')[2].edits([4,9,9],[0,1,0]));
  assert.notDeepEqual(result(stretched,'ray'),result(lineSource,'ray'));
  const moved=spliceSource(lineSource,h('wall')[0].edits([0,2,-1],[1,0,0]));
  assert.notDeepEqual(result(moved,'seam'),result(lineSource,'seam'));
});
test('named references and commands use the same portable model',()=>{
  const m=parse(lineSource);
  const {name,edit}=addDeclaration(m,'line',['A','C']);
  assert.equal(result(spliceSource(lineSource,[edit]),name) && name,'line');
  assert.deepEqual(result('const b=point(1,0,0); const a=b;','a'),{kind:'point',p:[1,0,0]});
});
test('non-model syntax, wrong input types and cycles are errors',()=>{
  assert.throws(()=>parse('const a=window.alert(1);'),/literal or a reference/);
  assert.throws(()=>parse("import x from 'x';"),/const declaration/);
  assert.throws(()=>parse('const a=b; const b=a;'),/Circular/);
  assert.throws(()=>parse('const a=point(1,0,0);const b=line(a,1);'),/needs point/);
  assert.throws(()=>parse('const a ='),/Expression expected/);
});
