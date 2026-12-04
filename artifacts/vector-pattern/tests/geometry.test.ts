import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bounds, cropObjects, evaluate, expandObjects, paperPath, pathData, primitiveObject, svgDocument, transformObjects } from '../src/lib/geometry.ts';
import { commit, defaultEffect, emptyDocument, fromUnit, redo, toUnit, undo, type VectorObject, type Node } from '../src/lib/model.ts';
import { findObj, mapObj, promoteGroupChildren, reidentify, retainHiddenSubtrees, rootSelection, transformObject } from '../src/lib/editor.ts';

const close = (a: number, b: number, tolerance = 1e-6) => assert.ok(Math.abs(a-b) <= tolerance, `${a} != ${b}`);
const node = (x: number,y: number, ix=0,iy=0,ox=0,oy=0): Node => ({ point:{x,y},handleIn:{x:ix,y:iy},handleOut:{x:ox,y:oy} });
const path = (nodes: Node[],closed=false): VectorObject => ({id:'source',name:'Source',visible:true,nodes,closed});
const ellipse = (x=10,y=10,width=10,height=10) => primitiveObject({kind:'ellipse',x,y,width,height,sides:6,inner:.5,radius:0});
const rectangle = (x:number,y:number,width:number,height:number) => primitiveObject({kind:'rectangle',x,y,width,height,sides:4,inner:.5,radius:0});
const circle = {x:0,y:0,diameter:20,mode:'open' as const,includeBoundary:false,visible:true};
const rectangleCrop = {x:0,y:0,shape:'rectangle' as const,diameter:20,width:20,height:10,square:false,mode:'open' as const,includeBoundary:false,visible:true};
const assertInside = (objects:VectorObject[]) => objects.forEach(o => {
  const p=paperPath(o);
  for(let i=0;i<=100;i++) assert.ok(p.getPointAt(p.length*i/100).length <= 10.003);
});
const assertInsideRectangle = (objects:VectorObject[], width:number, height:number) => objects.forEach(o => {
  const p=paperPath(o);
  for(let i=0;i<=100;i++){
    const point=p.getPointAt(p.length*i/100);
    assert.ok(Math.abs(point.x)<=width/2+1e-6&&Math.abs(point.y)<=height/2+1e-6,`${point.x},${point.y} outside rectangle crop`);
  }
});

test('unit toggles preserve physical geometry, including 96 SVG pixels/inch', () => {
  for(const u of ['mm','in','px'] as const) for(const mm of [.001,1,25.4,500]) close(fromUnit(toUnit(mm,u),u),mm);
  close(toUnit(25.4,'px'),96);
  const doc=emptyDocument(); doc.objects=[ellipse()];
  for(const u of ['mm','in','px'] as const){
    close(fromUnit(toUnit(doc.crop.width!,u),u),30);
    close(fromUnit(toUnit(doc.crop.height!,u),u),30);
  }
  const before=JSON.stringify(doc.objects);
  for(const unit of ['mm','in','px'] as const) {doc.unit=unit; svgDocument(doc);assert.equal(JSON.stringify(doc.objects),before);}
});
test('cumulative copies include original exactly once and follow scale, rotate, move order', () => {
  const o=path([node(1,0),node(2,0)]);
  o.effect={...defaultEffect(),copies:2,scaleX:200,scaleY:100,angle:90,moveX:3,customPivot:{x:0,y:0}};
  const p=evaluate([o]); assert.equal(p.length,3);
  close(p[0]!.nodes[0]!.point.x,1);
  close(p[1]!.nodes[0]!.point.x,3);close(p[1]!.nodes[0]!.point.y,2);
  close(p[2]!.nodes[0]!.point.x,1);close(p[2]!.nodes[0]!.point.y,6);
});
test('all nine pivots, custom pivots, reflections, hidden effects and source visibility', () => {
  for(let origin=0;origin<9;origin++){
    const o=rectangle(0,0,10,20);o.effect={...defaultEffect(),copies:1,angle:0,scaleX:200,scaleY:200,origin};
    const b=bounds([evaluate([o])[1]!]);
    close(b.x,-(origin%3)*5);close(b.y,-Math.floor(origin/3)*10);
  }
  const o=path([node(2,3),node(4,5)]);
  o.effect={...defaultEffect(),copies:1,angle:0,reflectX:true,reflectY:true,customPivot:{x:1,y:1}};
  const p=evaluate([o])[1]!.nodes[0]!.point;close(p.x,0);close(p.y,-1);
  o.effect.visible=false;assert.equal(evaluate([o]).length,1);
  o.visible=false;assert.equal(evaluate([o]).length,0);
});
test('expanded shape/group geometry equals live evaluation, with independent ids and no effects', () => {
  const group:VectorObject={id:'g',name:'Group',visible:true,nodes:[],closed:false,children:[ellipse(),rectangle(0,0,4,8)],effect:{...defaultEffect(),copies:4,moveX:1,angle:22}};
  const before=JSON.stringify(group);
  const live=evaluate([group]);const expanded=expandObjects([group]);const flat=evaluate(expanded);
  assert.equal(flat.length,10);assert.equal(expanded.length,5);assert.equal(new Set(expanded.map(o=>o.id)).size,5);
  live.forEach((o,i)=>assert.equal(pathData(o),pathData(flat[i]!)));
  assert.equal(JSON.stringify(group),before);assert.ok(expanded.every(o=>!o.effect));
});
test('nested effects and transformed handles remain curves', () => {
  const o=ellipse();o.effect={...defaultEffect(),copies:1};
  const g:VectorObject={id:'g',name:'G',visible:true,nodes:[],closed:false,children:[o],effect:{...defaultEffect(),copies:2}};
  assert.equal(evaluate([g]).length,6);
  const transformed=transformObjects([o],{scaleX:2,scaleY:.5,angle:30,translateX:7});
  assert.ok(transformed[0]!.nodes.some(n=>Math.hypot(n.handleOut.x,n.handleOut.y)>0));
});
test('invalid and explosive effects fail explicitly before freezing', () => {
  for(const copies of [-1,1.5,201,Infinity]){
    const o=ellipse();o.effect={...defaultEffect(),copies};assert.throws(()=>evaluate([o]),/Copies/);
  }
  const o=ellipse();o.effect={...defaultEffect(),scaleX:1000,copies:200};assert.throws(()=>evaluate([o]),/limit/);
});
test('history keeps atomic edits, clears redo on new edit, and clones inputs', () => {
  const initial=emptyDocument();let h={past:[],present:initial,future:[]} as Parameters<typeof commit>[0];
  const next=structuredClone(initial);next.objects=[ellipse()];
  next.crop={...next.crop,shape:'rectangle',width:24,height:12,square:false};
  h=commit(h,next);next.objects=[];assert.equal(h.present.objects.length,1);
  assert.equal(h.present.crop.shape,'rectangle');assert.equal(h.present.crop.width,24);assert.equal(h.present.crop.height,12);
  assert.equal(h.past.length,1);h=undo(h);assert.equal(h.present.objects.length,0);
  assert.equal(h.present.crop.shape,'circle');
  h=redo(h);assert.equal(h.present.objects.length,1);h=undo(h);
  h=commit(h,{...h.present,width:60});assert.equal(h.future.length,0);
});
test('open crop trims crossing lines to centerlines with no chords/arcs', () => {
  const out=cropObjects([path([node(-20,0),node(20,0)])],circle);
  assert.equal(out.length,1);assert.equal(out[0]!.closed,false);assert.equal(out[0]!.nodes.length,2);
  close(out[0]!.nodes[0]!.point.x,-10);close(out[0]!.nodes[1]!.point.x,10);
  assert.equal(pathData(out[0]!).includes('C'),false);assertInside(out);
});
test('open rectangle crop trims centerlines at straight edges without connecting fragments', () => {
  const out=cropObjects([path([node(-20,0),node(20,0)])],rectangleCrop);
  assert.equal(out.length,1);assert.equal(out[0]!.closed,false);assert.equal(out[0]!.nodes.length,2);
  close(out[0]!.nodes[0]!.point.x,-10);close(out[0]!.nodes[1]!.point.x,10);
  assert.equal(pathData(out[0]!).includes('C'),false);assertInsideRectangle(out,20,10);
  assert.equal(cropObjects([path([node(0,-20),node(0,20)])],rectangleCrop).length,1);
  assert.equal(cropObjects([path([node(-20,8),node(20,8)])],rectangleCrop).length,0);
});
test('open rectangle crop retains contained closed paths and removes outside paths', () => {
  const inShape=rectangle(-2,-2,4,4),outside=rectangle(20,20,4,4);
  const out=cropObjects([inShape,outside],rectangleCrop);
  assert.equal(out.length,1);assert.equal(pathData(out[0]!),pathData(inShape));
});
test('square lock keeps a rectangular boundary square even if stored height differs', () => {
  const square={...rectangleCrop,width:20,height:10,square:true,includeBoundary:true};
  const boundary=cropObjects([],square);
  const b=bounds(boundary);close(b.x,-10);close(b.y,-10);close(b.width,20);close(b.height,20);
});
test('inside closed paths stay closed; outside/enclosing outlines disappear in open mode', () => {
  const inner=ellipse(-2,-2,4,4),outer=ellipse(-20,-20,40,40);
  const out=cropObjects([inner,outer,path([node(30,30),node(40,40)])],circle);
  assert.equal(out.length,1);assert.equal(out[0]!.closed,true);assert.equal(pathData(out[0]!),pathData(inner));
});
test('tangent lines and boundary-coincident contours do not create spurious cuts', () => {
  assert.equal(cropObjects([path([node(-20,10),node(20,10)])],circle).length,0);
  const boundary=ellipse(-10,-10,20,20);
  const out=cropObjects([boundary],{...circle,includeBoundary:true});
  assert.equal(out.length,1);assert.equal(out[0]!.closed,true);
});
test('Bézier crossings preserve cubic handles and sample inside boundary', () => {
  const o=path([node(-20,0,0,0,10,-12),node(20,0,-10,12)]);
  const out=cropObjects([o],circle);assert.ok(out.length>0);
  assert.ok(out.some(p=>pathData(p).includes('C')));assertInside(out);
  for(const p of out) assert.equal(p.closed,false);
});
test('multiple crossings produce separate runs with no artificial joins', () => {
  const o=path([node(-20,-5),node(20,-5),node(-20,5),node(20,5)]);
  const out=cropObjects([o],circle);assert.equal(out.length,3);assertInside(out);
  assert.ok(out.every(o=>o.nodes.length===2&&!o.closed));
});
test('closed source seam is joined as one interior run', () => {
  const out=cropObjects([rectangle(-5,-5,20,10)],circle);
  assert.equal(out.length,1);assert.equal(out[0]!.closed,false);assertInside(out);
});
test('closed crop adds real boundary curves, handles enclosing/outside/inside contours', () => {
  const closed={...circle,mode:'closed' as const};
  const out=cropObjects([rectangle(-5,-15,20,30)],closed);
  assert.ok(out.length>0);assert.ok(out.every(o=>o.closed));assert.ok(out.some(o=>pathData(o).includes('C')));assertInside(out);
  assert.equal(cropObjects([rectangle(30,30,2,2)],closed).length,0);
  const enclosed=cropObjects([rectangle(-30,-30,60,60)],{...closed,includeBoundary:true});
  assert.equal(enclosed.length,1);assertInside(enclosed);
  const inner=ellipse(-2,-2,4,4);assert.equal(cropObjects([inner],closed).length,1);
});
test('closed rectangle crop clips closed contours and includes its straight boundary once', () => {
  const closed={...rectangleCrop,mode:'closed' as const};
  const overlapping=rectangle(-15,-5,30,10);
  const clipped=cropObjects([overlapping],closed);
  assert.equal(clipped.length,1);assert.ok(clipped[0]!.closed);
  const b=bounds(clipped);close(b.x,-10);close(b.y,-5);close(b.width,20);close(b.height,10);
  assertInsideRectangle(clipped,20,10);
  const withBoundary=cropObjects([overlapping],{...closed,includeBoundary:true});
  assert.equal(withBoundary.length,1,'an intersection matching the rectangle boundary is not duplicated');
  const inner=cropObjects([rectangle(-2,-2,4,4)],{...closed,includeBoundary:true});
  assert.equal(inner.length,2,'a separate rectangle boundary is included when requested');
  const svg=svgDocument({...emptyDocument(),objects:inner});
  assert.equal((svg.match(/<path /g)??[]).length,2);
  assertInsideRectangle(inner,20,10);
});
test('closed rectangle crop rejects open sources atomically', () => {
  const source=path([node(-20,0),node(20,0)]),before=JSON.stringify(source);
  assert.throws(()=>cropObjects([source],{...rectangleCrop,mode:'closed'}),/open source/);
  assert.equal(JSON.stringify(source),before);
});
test('unsupported open/self-intersecting closed topology reports without changing source', () => {
  const o=path([node(-20,0),node(20,0)]);const original=JSON.stringify(o);
  assert.throws(()=>cropObjects([o],{...circle,mode:'closed'}),/open source/);
  assert.equal(JSON.stringify(o),original);
  assert.throws(()=>cropObjects([path([node(-5,-5),node(5,5),node(-5,5),node(5,-5)],true)],{...circle,mode:'closed'}),/self-intersect/);
});
test('crop evaluates unexpanded effects and includes boundary exactly once', () => {
  const o=ellipse(-4,-14,8,28);o.effect={...defaultEffect(),copies:5,angle:30};
  const live=cropObjects([o],{...circle,includeBoundary:true}), expanded=cropObjects(expandObjects([o]),{...circle,includeBoundary:true});
  assert.equal(live.length,expanded.length);live.forEach((o,i)=>assert.equal(pathData(o),pathData(expanded[i]!)));
});
test('SVG physical scale, explicit viewBox, pure strokes, no raster/clip/outline or mutations', () => {
  const doc=emptyDocument();doc.width=25.4;doc.height=25.4;doc.objects=[ellipse()];
  doc.objects[0]!.effect={...defaultEffect(),copies:2};
  const saved=JSON.stringify(doc);
  for(const [unit,size] of [['mm','25.4'],['in','1'],['px','96']] as const){
    const svg=svgDocument({...doc,unit});
    assert.ok(svg.includes(`width="${size}${unit}"`));assert.ok(svg.includes(`viewBox="0 0 ${size} ${size}"`));
    assert.equal((svg.match(/<path /g)??[]).length,3);assert.ok(svg.includes('fill="none"'));
    assert.equal(/clipPath|<image|<mask|<circle|transform=/.test(svg),false);
  }
  assert.equal(JSON.stringify(doc),saved);
});
test('all primitives support valid rounding without exceeding finite geometry', () => {
  for(const kind of ['rectangle','ellipse','triangle','polygon','star'] as const){
    const o=primitiveObject({kind,x:0,y:0,width:10,height:10,sides:7,inner:.3,radius:100});
    assert.ok(o.closed);assert.ok(o.nodes.length>=3);assert.ok(o.nodes.every(n=>Number.isFinite(n.point.x)));
  }
});
test('tree selection avoids transforming selected descendants twice', () => {
  const a=ellipse(),b=rectangle(1,2,3,4);
  const g:VectorObject={id:'group',name:'Group',visible:true,nodes:[],closed:false,children:[a,b]};
  assert.deepEqual(rootSelection([g],['group',a.id]),['group']);
  const replaced=mapObj([g],a.id,()=>[b]);assert.equal(replaced[0]!.children![0]!.id,b.id);
  assert.equal(g.children![0]!.id,a.id);
  const c=reidentify(g);assert.notEqual(c.id,g.id);assert.notEqual(c.children![0]!.id,a.id);
  assert.equal(findObj([g],a.id),a);
});
test('nonuniform resizing of rounded shapes preserves affine Bézier coordinates', () => {
  const o=primitiveObject({kind:'rectangle',x:2,y:3,width:10,height:8,sides:4,inner:.5,radius:2});
  const t={scaleX:2,scaleY:.5,pivot:{x:2,y:3}};
  const ui=transformObject(o,t),expected=transformObjects([o],t)[0]!;
  assert.equal(pathData(ui),pathData(expected));assert.equal(ui.primitive,undefined);
  const moved=transformObject(o,{translateX:5,translateY:6});assert.ok(moved.primitive);
  close(moved.primitive!.x,7);close(moved.primitive!.y,9);
});
test('SVG inch and px coordinates really rescale, not just root dimensions', () => {
  const d=emptyDocument();d.objects=[path([node(25.4,0),node(50.8,25.4)])];
  const inch=svgDocument({...d,unit:'in'}),pixel=svgDocument({...d,unit:'px'});
  assert.ok(inch.includes('d="M1,0L2,1"'));assert.ok(pixel.includes('d="M96,0L192,96"'));
});
test('custom pivots remain fixed in document coordinates during source edits', () => {
  const o=ellipse();o.effect={...defaultEffect(),customPivot:{x:25,y:13.866},copies:4};
  for(const t of [{translateX:5,translateY:6},{scaleX:1.1,scaleY:1.1,pivot:{x:10,y:10}},{angle:15,pivot:{x:15,y:15}}]){
    assert.deepEqual(transformObject(o,t).effect!.customPivot,o.effect.customPivot);
    assert.deepEqual(transformObjects([o],t)[0]!.effect!.customPivot,o.effect.customPivot);
  }
});
test('crop retains hidden descendants and ancestry without exporting their paths', () => {
  const visible=rectangle(-5,-5,10,10), hidden={...ellipse(30,30,4,4),visible:false};
  const nested:VectorObject={id:'nested',name:'Nested',visible:true,nodes:[],closed:false,children:[visible,hidden]};
  const group:VectorObject={id:'group',name:'Group',visible:true,nodes:[],closed:false,children:[nested],effect:{...defaultEffect(),copies:1}};
  const original=JSON.stringify(group);
  const cropped=cropObjects([group],circle);
  const retained=retainHiddenSubtrees([group]);
  const objects=[...retained,...cropped];
  assert.equal(findObj(objects,hidden.id)!.visible,false);
  assert.deepEqual(findObj(objects,hidden.id),hidden);
  assert.equal(retained[0]!.id,group.id);
  assert.equal(retained[0]!.children![0]!.id,nested.id);
  assert.equal(findObj(retained,visible.id),undefined);
  assert.equal(evaluate(retained).length,0);
  assert.equal(evaluate(objects).length,cropped.length);
  const svg=svgDocument({...emptyDocument(),objects});
  assert.equal((svg.match(/<path /g)??[]).length,cropped.length);
  assert.equal(JSON.stringify(group),original);
});
test('ungrouping hidden groups preserves child identities and inherited exclusion from SVG', () => {
  const a=rectangle(0,0,4,4), b=ellipse(20,20,5,5);
  const g:VectorObject={id:'hidden-group',name:'Hidden group',visible:false,nodes:[],closed:false,children:[a,b],effect:{...defaultEffect(),copies:3}};
  const original=JSON.stringify(g);
  const promoted=promoteGroupChildren(g);
  assert.deepEqual(promoted.map(o=>o.id),[a.id,b.id]);
  assert.ok(promoted.every(o=>o.visible===false));
  assert.equal(evaluate([g]).length,0);assert.equal(evaluate(promoted).length,0);
  const visible=rectangle(5,5,1,1);
  const svg=svgDocument({...emptyDocument(),objects:[...promoted,visible]});
  assert.equal((svg.match(/<path /g)??[]).length,1);
  assert.equal(JSON.stringify(g),original);
});
test('ungrouping visible repeats retains hidden descendants while preserving visible copies', () => {
  const a=rectangle(0,0,4,4),hidden={...ellipse(20,20,5,5),visible:false};
  const g:VectorObject={id:'g',name:'Group',visible:true,nodes:[],closed:false,children:[a,hidden],effect:{...defaultEffect(),copies:3}};
  const before=evaluate([g]),after=promoteGroupChildren(g),evaluated=evaluate(after);
  assert.deepEqual(findObj(after,hidden.id),hidden);
  assert.equal(evaluated.length,before.length);
  before.forEach((o,i)=>assert.equal(pathData(o),pathData(evaluated[i]!)));
  const expanded=expandObjects([g]);
  assert.deepEqual(findObj(expanded,hidden.id),hidden);
  assert.equal(evaluate(expanded).length,before.length);
});
