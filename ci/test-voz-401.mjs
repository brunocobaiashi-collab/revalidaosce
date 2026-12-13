import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const html = readFileSync(process.argv[2] || 'simulador/index.html','utf8');
const src = html.slice(html.indexOf('function speakEL('),html.indexOf('// v1.6.76: VOLUME'));
async function test(replies, expected, refresh=true) {
  const {window:w}=new JSDOM('<label><input id="tts-chk"> Voz</label><p id="tts-aviso" hidden></p>',{runScripts:'outside-only'});
  const calls=[]; const providerFailure = replies.some(r => r.status===401) && expected.endsWith("browser");
  Object.assign(w,{SUPA_URL:'https://example.org',SUPA_KEY:'test',currentSession:null,sessionToken:null,
    EL_C:'c',EL_A_M:'m',EL_A_F:'f',fetch:async()=>{calls.push('post');return replies.shift()},
    tryRefreshAuth:async()=>{calls.push('refresh');return refresh},
    showAuthExpired:()=>calls.push('expired'),speakWS:()=>calls.push('browser'),playBlob:()=>calls.push('audio')});
  w.eval(src);
  await w.speakEL('Olá','actor','f');
  assert.equal(w.document.getElementById("tts-aviso").hidden, !providerFailure);
  w.close();
  assert.equal(calls.join(' '),expected);
}
const denied=error=>Response.json({error},{status:401});
const quota=()=>denied('ElevenLabs: {"detail":{"status":"quota_exceeded"}}');
const auth=()=>denied('Sessão inválida.');
await test([quota(),quota()],'post browser');
await test([auth(),quota()],'post refresh post browser');
await test([auth(),auth()],'post refresh post expired');
await test([denied('session_invalidated')],'post refresh expired',false);
await test([auth(),new Response('audio')],'post refresh post audio');
await test([new Response('audio')],'post audio');
await test([new Response('',{status:503})],'post browser');
await test([new Response('invalid',{status:401}),auth()],'post refresh post expired');
console.log('8 cenários de voz e autenticação aprovados');
