import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePage, csvRow} from '../src/features/users/contracts.ts';
import {parseProfile, endpoint} from '../src/app/session.ts';
import {schoolDate, latest} from '../src/api/snapshot.ts';
import {metric} from '../src/features/dashboard/metrics.ts';

test('W3 preserve zero and distinguish missing',()=>{
 assert.equal(metric(0),'0'); assert.equal(metric(null),'—'); assert.equal(metric(25),'25');
});
test('W4 school date and reverse completion',async()=>{
 assert.equal(schoolDate(new Date('2026-04-04T22:00Z')),'2026-04-05');
 const next=latest(), a=next(), b=next();
 assert.equal(b(),true);assert.equal(a(),false);
});
test('W8 quote CSV fields',()=>assert.equal(csvRow(['a"b','c,d']),'"a""b","c,d"'));
test('A2 invalid profile and users',()=>{
 assert.equal(parseProfile('{'),null);
 assert.equal(parseProfile('{"role":"STUDENT"}'),null);
 const page={users:[],page:1,totalPages:0,total:0};
 assert.deepEqual(parsePage(page),page);
 assert.throws(()=>parsePage({...page,users:[{}]}));
 assert.throws(()=>parsePage({...page,total:null}));
});
test('D1 production config',()=>{
 assert.equal(endpoint(undefined,false),'/api');
 assert.throws(()=>endpoint('http://other.example/api',false));
 assert.equal(endpoint('https://school.example/api',false),'https://school.example/api');
});

test('A2 session rejects an object used as a display name and incomplete login',async()=>{
 const {parseLogin}=await import('../src/app/session.ts');
 const user={role:'ADMIN',firstName:'A',lastName:'B'};
 assert.equal(parseProfile(JSON.stringify({...user,email:{}})),null);
 assert.throws(()=>parseLogin({user}));
 assert.equal(parseLogin({user,token:'fixture'}).user.role,'ADMIN');
});
