import test from 'node:test';
import assert from 'node:assert/strict';
import {project,height} from '../public/stage.js';
test('orthographic projection preserves camera-space length and rotates around vertical',()=>{
 const p=project(3,4,5,-.53,.57);
 assert(Math.abs(Math.hypot(...p)-Math.hypot(3,4,5))<1e-10);
 assert.deepEqual(project(2,0,0,0,0),[2,0,0]);
 const rotated=project(2,0,0,Math.PI/2,0);assert(Math.abs(rotated[0])<1e-10);assert.equal(rotated[2],2);
});
test('matrix counts yield monotonic finite heights including an empty year',()=>{
 assert(Number.isFinite(height(0,0)));
 assert(height(12,12)>height(8,12));assert(height(8,12)>height(1,12));assert(height(1,12)>height(0,12));
 assert.equal(height(1,1),height(100,100));
});
