import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NAM_MAX_BYTES, NamAudioSession, dbGain, readNAM } from '../src/nam-audio.mjs';
const text = JSON.stringify({ version: '0.5.4', architecture: 'Test', config: {}, weights: [0], sample_rate: 48000 });

test('NAM selection validates structure and finite data without claiming runtime support', async () => {
  assert.equal(readNAM(text).sampleRate,48000);
  const fixture=readNAM(await readFile(new URL('./fixtures/nam-a2-synthetic.json',import.meta.url),'utf8'));
  assert.equal(fixture.architecture,'SlimmableContainer');
  for(const invalid of ['x','null','[]','{"architecture":"X","config":null}', '{"architecture":"X","config":{},"weights":[1e999]}']) assert.throws(()=>readNAM(invalid));
  let nested={};for(let i=0;i<66;i++)nested={nested};assert.throws(()=>readNAM(JSON.stringify({architecture:'X',config:nested})));
  assert.throws(()=>readNAM(' '.repeat(NAM_MAX_BYTES+1)));
});
test('audio gains are bounded independently of device parameter ranges',()=>{
  assert.equal(dbGain(0,-24,24),1);assert.ok(Math.abs(dbGain(-18,-60,0)-.125892541)<1e-8);
  for(const value of [1,-61,NaN])assert.throws(()=>dbGain(value,-60,0));
});
function fakes({ rejectModel=false, mediaDevices }={}){
 const contexts=[], nodes=[];
 const graph=()=>({gain:{value:1,setTargetAtTime(){}},connect(next){return next;},disconnect(){}});
 const createContext=options=>{const c={sampleRate:options.sampleRate,state:'running',currentTime:0,destination:{},async resume(){},async close(){this.state='closed';},createGain:graph,createMediaStreamSource:graph};contexts.push(c);return c;};
 const loadEngine=async()=>({NamEngine:{async attach(){return{async createNode(){const node={...graph(),async loadModel(){if(rejectModel)throw new Error('Modelo rejeitado pelo motor');return{expectedSampleRate:48000};},async dispose(){}};nodes.push(node);return node;}};}}});
 return{session:new NamAudioSession({createContext,loadEngine,mediaDevices}),contexts,nodes};
}
test('model failure closes context without opening a microphone or passing audio through',async()=>{
 let permissionRequests=0;const f=fakes({rejectModel:true,mediaDevices:{getUserMedia(){permissionRequests++;}}});
 await assert.rejects(f.session.start({modelText:text,kind:'live'}),/Modelo rejeitado/);
 assert.equal(permissionRequests,0);assert.equal(f.contexts[0].state,'closed');assert.equal(f.session.snapshot.status,'stopped');
});
test('canceling a pending input permission releases a stream that arrives late',async()=>{
 let permissionReady, deliverStream,stops=0;const ready=new Promise(resolve=>permissionReady=resolve);
 const pending=new Promise(resolve=>deliverStream=resolve);
 const f=fakes({mediaDevices:{getUserMedia(){permissionReady();return pending;}}});
 const starting=f.session.start({modelText:text,kind:'live'});const rejected=assert.rejects(starting,/cancelada/);
 await ready;await f.session.stop();deliverStream({getTracks:()=>[{stop(){stops++;}}]});await rejected;await Promise.resolve();
 assert.equal(stops,1);assert.equal(f.contexts[0].state,'closed');assert.equal(f.session.snapshot.status,'stopped');
});
