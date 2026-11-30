import assert from "node:assert/strict";
import test from "node:test";
import { capsuleRayExit, ClothContactField, type ClothPoint } from "../src/cloth.ts";

const p = (x: number, y = 0, z = 0) => ({x,y,z});
const direction = p(1);

test("capsule rays handle caps, parallel axes, tangency and collapsed segments", () => {
  assert.equal(capsuleRayExit(p(0),direction,p(0,-2),p(0,2),1),1);
  assert.equal(capsuleRayExit(p(2),direction,p(0,-2),p(0,2),1),0);
  assert.equal(capsuleRayExit(p(-2),direction,p(0,-2),p(0,2),1),3);
  assert.equal(capsuleRayExit(p(0,3),direction,p(0,-2),p(0,2),1),0);
  assert.equal(capsuleRayExit(p(0),p(0,1),p(0,-2),p(0,2),1),3);
  assert.equal(capsuleRayExit(p(0),direction,p(0),p(0),1),1);
  assert.equal(capsuleRayExit(p(-2,1),direction,p(0),p(0),1),2);
});

function distance(point: ClothPoint, a: ClothPoint, b: ClothPoint) {
  const x=b.x-a.x, y=b.y-a.y, z=b.z-a.z;
  const t=Math.max(0,Math.min(1,((point.x-a.x)*x+(point.y-a.y)*y+(point.z-a.z)*z)/(x*x+y*y+z*z || 1)));
  return Math.hypot(point.x-a.x-t*x,point.y-a.y-t*y,point.z-a.z-t*z);
}

test("the furthest exit clears overlapping colliders without a displacement cap", () => {
  const origin=p(0), a=p(.4,-2), b=p(.4,2), c=p(1.2,-2), d=p(1.2,2);
  const push=Math.max(capsuleRayExit(origin,direction,a,b,1),capsuleRayExit(origin,direction,c,d,1));
  assert.equal(push,2.2);
  assert.ok(distance(p(push),a,b)>=1-1e-12);
  assert.ok(distance(p(push),c,d)>=1-1e-12);
});

test("capsule exits land on the boundary for rotated and bent segments", () => {
  for (let i=0; i<500; i++) {
    const angle=i*2.3999632297, radius=.2+(i%17)*.04;
    const a=p(Math.sin(i),Math.cos(i*2),Math.sin(i*.7));
    const b=p(a.x+.4*Math.cos(i),a.y+1.2,a.z+.6*Math.sin(i));
    const origin=p((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5);
    const ray=p(Math.cos(angle),0,Math.sin(angle));
    const push=capsuleRayExit(origin,ray,a,b,radius);
    const out=p(origin.x+ray.x*push,origin.y,origin.z+ray.z*push);
    assert.ok(Math.abs(distance(out,a,b)-radius)<1e-8,`sample ${i}`);
  }
});

function field() {
  return new ClothContactField({
    sectors: 4, capsules: [{a:0,b:1,radius:1}], damping:18, clearance:.05,
    samples: Array.from({length:4}, () => ({point:p(.6,-1),direction,flex:1})),
  });
}

test("cloth contact is immediate and release is stable at 30, 60 and 120 Hz", () => {
  const ends=[];
  for (const fps of [30,60,120]) {
    const cloth=field();
    const contact=[p(1,-2),p(1,2)], clear=[p(-3,-2),p(-3,2)];
    const storage=cloth.displacement;
    cloth.update(clear,0,true);
    assert.ok(cloth.update(contact,1/fps)[0]>=1.45-1e-6);
    for (let frame=0; frame<fps/2; frame++) cloth.update(clear,1/fps);
    ends.push(cloth.displacement[0]);
    assert.equal(cloth.displacement,storage);
    cloth.reset();
    assert.equal(cloth.update(clear,0)[0],0);
  }
  assert.ok(Math.max(...ends)-Math.min(...ends)<1e-6);
});

test("pinned rows stay fixed and malformed cloth configurations fail at creation", () => {
  const options={sectors:4,capsules:[{a:0,b:1,radius:1}],
    samples:Array.from({length:4},()=>({point:p(0),direction,flex:0}))};
  assert.ok(new ClothContactField(options).update([p(0,-2),p(0,2)],0,true).every(v=>v===0));
  assert.throws(()=>new ClothContactField({...options,sectors:3}),RangeError);
  assert.throws(()=>new ClothContactField({...options,damping:0}),RangeError);
  assert.throws(()=>new ClothContactField({...options,samples:options.samples.map(s=>({...s,direction:p(2)}))}),RangeError);
});
