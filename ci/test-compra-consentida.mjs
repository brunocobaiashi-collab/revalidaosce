import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html = readFileSync('obrigado/index.html','utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
const pago = {id:'pedido_123', cents:15990};
for (const [nome,antes,depois,compra,esperado] of [
  ['aceite',true,true,pago,1], ['recusa',false,false,pago,0],
  ['revogação',true,false,pago,0], ['sem escolha',null,null,pago,0],
  ['sem valor',true,true,{...pago,cents:null},0],
  ['sem pedido',true,true,{...pago,id:''},0],
  ['sem confirmação',true,true,null,0],
  ['repetido',true,true,pago,0], ['tag indisponível',true,true,pago,0]
]){
  const eventos=[];
  let aceite=antes;
  const window={supabase:{createClient:()=>({})},location:{search:'?order_ref=abc123'},RoConsent:antes===null?undefined:{aceito:()=>aceite,quandoAceitar:fn=>{if(aceite) fn()}},
    gtag:nome==='tag indisponível'?undefined:(...args)=>eventos.push(args)};
  const urls=[];
  await vm.runInNewContext(scripts,{
    window,URLSearchParams,setTimeout:fn=>fn(),
    document:{getElementById:()=>({style:{},querySelector:()=>({})})},
    fetch:async url=>{
      urls.push(url); aceite=depois;
      return {json:async()=>nome==='repetido'?{ok:false}:{ok:true,magic_link:'destino',compra}};
    }
  });
  assert.ok(urls.length && urls.every(u=>u.includes('confirmar_compra=1')===!!antes),nome);
  assert.equal(eventos.length,esperado,nome);
  if(esperado){
    assert.equal(eventos[0][1],'conversion');
    assert.equal(eventos[0][2].value,159.9);
    assert.equal(eventos[0][2].transaction_id,pago.id);
  }
  if(nome!=='repetido') assert.equal(window.location.href,'destino',nome);
}
console.log('9 cenários aprovados');
