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
  ['repetido',true,true,pago,0], ['tag indisponível',true,true,pago,0],
  ['tag que lança',true,true,pago,0], ['tag sem retorno',true,true,pago,1]
]){
  const eventos=[];
  let aceite=antes;
  const window={supabase:{createClient:()=>({})},location:{search:'?order_ref=abc123'},RoConsent:antes===null?undefined:{aceito:()=>aceite,quandoAceitar:fn=>{if(aceite) fn()}},
    gtag:nome==='tag indisponível'?undefined:
      nome==='tag que lança'?()=>{throw new Error('tag')}:
      (...args)=>{eventos.push(args); if(nome!=='tag sem retorno') args[2]?.event_callback?.();}};
  const esperas=[];
  const urls=[];
  await vm.runInNewContext(scripts,{
    window,URLSearchParams,setTimeout:(fn,ms)=>{esperas.push(ms);fn();},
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
    assert.equal(eventos[0][2].currency,'BRL');
    assert.equal(typeof eventos[0][2].event_callback,'function');
    // a espera pelo envio é limitada: nunca passa de 1 s antes do redirecionamento
    assert.ok(esperas.includes(1000),nome);
  }
  if(nome!=='repetido') assert.equal(window.location.href,'destino',nome);
}
console.log('11 cenários aprovados');
