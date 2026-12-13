// Executa a IIFE real. Intercepta somente o transporte e a saída antes de renderizar/salvar.
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { ler, scriptsInline } from './lib/html.mjs';

const html = ler(process.argv[2] || 'simulador/index.html');
const js = scriptsInline(html).find(s => s.codigo.includes('async function _runEvalCore(')).codigo;
const start = js.indexOf('async function _runEvalCore(');
const end = js.indexOf('// ── RENDER', start);
const close = js.lastIndexOf('})()');
assert.ok(start > 0 && end > start && close > end);
const code = js.slice(0,end) + 'return {evalItems,aiOk};\n' + js.slice(end,close) +
  'window.grade = _runEvalCore; callAI = p => window.mockAI(p);\n' + js.slice(close);
const dom = new JSDOM(html, {url:'https://example.org/simulador/',runScripts:'outside-only',virtualConsole:new VirtualConsole()});
const w = dom.window;
w.fetch = async () => {throw Error('rede desativada')};
w.eval(code);
const opus = 'claude-opus-5-5', fable = 'claude-fable-5';
const item = {id:'1',text:'Anamnese',labels:['Inadequado','Parcial','Adequado'],
  scores:[0,0.625,1.25],crit_adeq:'investiga três itens',kw:[],partial:[]};
const snap = {station:{name:'Teste',id:'teste',checklist:[item]},doctorLog:[{text:'Quando começou?',t:20}]};
const good = [{id:1,level:1}];
const msg = text => ({content:[{type:'thinking'},{type:'text',text}]});
const valid = msg(JSON.stringify({results:good}));
async function check(sequence, models, score, reeval=false){
  const calls=[];
  w.mockAI = async payload => {
    calls.push(JSON.parse(JSON.stringify(payload)));
    const response = sequence.shift();
    if(response instanceof Error) throw response;
    return typeof response === 'number' ? {ok:false,status:response} : {ok:true,json:async()=>response};
  };
  const result=await w.grade(reeval,snap);
  assert.deepEqual(calls.map(p=>p.model),models);
  for(const p of calls){
    assert.equal(p.max_tokens,8000);
    assert.equal(p.purpose,'eval');
    assert.equal(p.station_id,'teste');
    assert.ok(!('temperature' in p));
    assert.ok(Array.isArray(p.system) && p.system[0].text.length>100);
    assert.ok(p.messages[0].content.includes(item.crit_adeq));
    assert.deepEqual({...p,model:opus},calls[0]);
  }
  assert.equal(result.aiOk,score!==null);
  assert.equal(result.evalItems[0].aiReviewed,score!==null);
  assert.equal(result.evalItems[0].score,score??0);
}
try {
  await check([valid],[opus],0.625);
  await check([msg('texto '+JSON.stringify(good)+' fim')],[opus],0.625,true);
  await check([msg('[{"id":"1","level":2}]')],[opus],1.25);
  await check([msg('[{"id":1,"level":2,"justification":"não cumpre o critério"}]')],[opus],0.625);
  await check([{stop_reason:'refusal',content:[]},valid],[opus,fable],0.625);
  await check([msg('{"results":['),valid],[opus,fable],0.625);
  await check([msg('[{"id":99,"level":1}]'),valid],[opus,fable],0.625);
  await check([new Error('offline'),503,valid],[opus,fable,fable],0.625);
  await check([msg(''),msg('[]'),500],[opus,fable,fable],null);
  console.log('9 cenários de correção aprovados');
} finally { w.close(); }
