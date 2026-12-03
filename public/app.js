{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl=n=>(Number(n)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const pct=n=>(n*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const num=v=>{if(typeof v==='number')return v;const s=String(v||'').trim().replace(/[R$%\s]/g,'');if(!s)return 0;const t=s.includes(',')?s.replace(/\./g,'').replace(',','.'):s;const n=parseFloat(t);return isFinite(n)?n:0};
const fmtIn=n=>n?String(+Number(n).toFixed(2)).replace('.',','):'';
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const dBR=s=>s?s.split('-').reverse().join('/'):'';
const okId=s=>/^[A-Za-z0-9]{8,64}$/.test(String(s||''));

let db=null,assets=null,canWrite=true,prods=[],peds=[],editing=null,photoFor=null,pendingPhoto=undefined;
let cfg={margem:0.20,imposto:0,embalagem:0,cpfExtra:false};
const st=$('#status');
const say=(el,t,k)=>{el.innerHTML=t?`<div class="msg ${k}">${esc(t)}</div>`:''};

/* ---------- taxas da Shopee (desde 01/10/2026) ---------- */
const BANDS=[{lo:0,hi:9,p:.20,f:'half'},{lo:9,hi:80,p:.20,f:4.5},{lo:80,hi:100,p:.14,f:16},{lo:100,hi:200,p:.14,f:20},{lo:200,hi:1e9,p:.14,f:26}];
const band=P=>BANDS.find(b=>P>=b.lo&&P<b.hi)||BANDS[4];
function conta(P,custo){
  const b=band(P);const com=P*b.p;const fixa=(b.f==='half'?P/2:b.f)+(cfg.cpfExtra?3:0);
  const rec=P-com-fixa;const imp=P*cfg.imposto;const emb=cfg.embalagem;const luc=rec-(custo||0)-emb-imp;
  return {P,b,com,fixa,rec,imp,emb,custo:custo||0,luc,mar:P>0?luc/P:0};
}
function sugerido(custo){
  const base=(custo||0)+cfg.embalagem+(cfg.cpfExtra?3:0);
  for(const b of BANDS){
    const den=1-b.p-cfg.imposto-cfg.margem-(b.f==='half'?.5:0);if(den<=0)continue;
    let P=(base+(b.f==='half'?0:b.f))/den;if(P<b.lo||P>=b.hi)continue;
    let R=Math.ceil(P-0.9+1e-9)+0.9;if(R>=b.hi)R=b.hi-0.01;if(R<P)R=P;
    return Math.round(R*100)/100;
  }
  return 0;
}

/* ---------- abas ---------- */
const tabs=[...document.querySelectorAll('nav button')];
function show(t){const nb=document.querySelector(`nav button[data-tab=${t}]`);nb&&nb.scrollIntoView({inline:'nearest',block:'nearest'});tabs.forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===t));['painel','produtos','baixa','novo','pedidos','compras','taxas'].forEach(v=>$('#v-'+v).classList.toggle('hide',v!==t));if(t==='novo'&&!$('#o-lines').children.length)addLine();if(t==='taxas')fillCfg();if(t==='baixa')setTimeout(()=>$('#s-code').focus(),50)}
tabs.forEach(b=>b.onclick=()=>b.dataset.tab==='caixa'?abrirCaixa():show(b.dataset.tab));

const sit=p=>p.estoque<=0?['Esgotado','t-out']:p.estoque<=(p.minimo??5)?['Acabando','t-low']:['Em estoque','t-ok'];
const foto=(p,cls='')=>`<button type="button" class="ph ${cls}" data-a="foto" aria-label="Foto de ${esc(p.nome)}">${okId(p.foto)?`<img src="/_blob/${esc(p.foto)}" alt="" loading="lazy">`:'+ foto'}</button>`;
const ehEntrada=x=>x&&x.tipo==='entrada';
const kitsOf=p=>(Array.isArray(p.kits)?p.kits:[]).filter(k=>k&&k.qtd>=2);
const lucroPed=o=>(o.itens||[]).reduce((a,i)=>a+i.qtd*(i.lucro??0),0);

function renderKpis(){
  const el=$('#d-kpis');if(!el)return;
  let un=0,c=0,v=0,low=[],semP=[];
  prods.forEach(p=>{const e=Math.max(0,p.estoque||0);un+=e;c+=e*(p.custo||0);v+=e*(p.preco||0);if(p.estoque<=(p.minimo??5))low.push(p);if(!(p.preco>0))semP.push(p)});
  const ok=peds.filter(o=>o.status!=='cancelado');const mes=today().slice(0,7);
  const vend=ok.reduce((a,o)=>a+(o.total||0),0),luc=ok.reduce((a,o)=>a+lucroPed(o),0);
  const okMes=ok.filter(o=>String(o.data).slice(0,7)===mes);
  const cps=(typeof compras!=='undefined'?compras:[]);const invMes=cps.filter(x=>String(x.data).slice(0,7)===mes).reduce((a,x)=>a+(x.total||0),0);
  const invAno=cps.filter(x=>String(x.data).slice(0,4)===mes.slice(0,4)).reduce((a,x)=>a+(x.total||0),0);
  const hoje=new Date().toDateString();const bx=(typeof baixas!=='undefined'?baixas:[]).filter(x=>!x.desfeita&&!ehEntrada(x)&&new Date(x.criado).toDateString()===hoje).reduce((a,x)=>a+(x.qtd||0),0);
  const k=(t,val,sub,cls='',go='')=>`<${go?'button type="button" data-go="'+go+'"':'div'} class="kpi ${cls}"><small>${t}</small><div class="big">${val}</div>${sub?`<small class="sm">${sub}</small>`:''}</${go?'button':'div'}>`;
  el.innerHTML=k('Unidades em estoque',un.toLocaleString('pt-BR'),`${prods.length} produtos`,'','produtos')
   +k('Estoque a preço de custo',brl(c),'o que você tem investido parado')
   +k('Estoque a preço de venda',brl(v),semP.length?`${semP.length} ${semP.length===1?'produto':'produtos'} sem preço`:'todos com preço')
   +k('Acabando ou esgotados',low.length,low.length?'toque para ver':'tudo em dia',low.length?'alert':'','produtos')
   +k('Vendido em pedidos',brl(vend),`${brl(okMes.reduce((a,o)=>a+(o.total||0),0))} neste mês`,'','pedidos')
   +k('Lucro dos pedidos',brl(luc),`${brl(okMes.reduce((a,o)=>a+lucroPed(o),0))} neste mês`,'good','pedidos')
   +k('Investido em compras',brl(invMes),`neste mês · ${brl(invAno)} no ano`,'','compras')
   +k('Baixas por código hoje',bx.toLocaleString('pt-BR'),bx===1?'unidade':'unidades','','baixa');
  /* precisa repor */
  low.sort((a,b)=>(a.estoque||0)/Math.max(1,a.minimo??5)-(b.estoque||0)/Math.max(1,b.minimo??5));
  $('#d-rep-n').textContent=low.length?low.length+' '+(low.length===1?'produto':'produtos'):'';
  $('#d-rep').innerHTML=low.length?low.map(p=>{const [t,cl]=sit(p);return `<div class="li">${foto(p).replace('data-a="foto"','tabindex="-1"')}<div class="gr"><div class="nm">${esc(p.nome)}</div><div class="cd">mínimo ${esc(p.minimo??5)}</div></div><div class="v"><b>${esc(p.estoque||0)}</b> un.<br><span class="tag ${cl}">${t}</span></div></div>`}).join(''):'<p class="note">Nenhum produto abaixo do mínimo. Tudo em dia.</p>';
  /* dinheiro */
  const din=prods.map(p=>[p,Math.max(0,p.estoque||0)*(p.custo||0)]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);const top=din.slice(0,8),resto=din.slice(8).reduce((a,x)=>a+x[1],0);const mx=Math.max(1,...top.map(x=>x[1]));
  $('#d-din').innerHTML=top.length?top.map(([p,val])=>`<div class="hb" title="${esc(p.nome)}: ${brl(val)}"><div class="t"><span>${esc(p.nome)}</span><span>${brl(val)} · ${pct(c?val/c:0)}</span></div><div class="tr"><i style="width:${val/mx*100}%"></i></div></div>`).join('')+(resto?`<p class="note">Outros produtos: ${brl(resto)}</p>`:''):'<p class="note">Sem estoque com custo cadastrado.</p>';
  /* sem preço */
  $('#d-sp-n').textContent=semP.length?semP.length+' '+(semP.length===1?'produto':'produtos'):'';
  $('#d-sp').innerHTML=semP.length?semP.map(p=>{const sg=sugerido(p.custo);return `<div class="li" data-id="${esc(p.id)}"><div class="gr"><div class="nm">${esc(p.nome)}</div><div class="cd">sugerido ${sg?brl(sg):'–'}</div></div><button class="b" data-sp="${esc(p.id)}">Definir preço</button></div>`}).join(''):'<p class="note">Todos os produtos têm preço de venda.</p>';
  /* movimentações */
  const mv=[...(typeof baixas!=='undefined'?baixas:[]).map(x=>({t:x.criado||0,tipo:ehEntrada(x)?'Entrada':'Baixa',cls:ehEntrada(x)?'t-ok':'t-low',txt:`${x.nome}`,v:`${ehEntrada(x)?'+':'−'}${x.qtd} un.${x.desfeita?' (desfeita)':''}`})),
   ...peds.map(o=>({t:o.criado||Date.parse(o.data)||0,tipo:o.status==='cancelado'?'Cancelado':'Pedido',cls:o.status==='cancelado'?'t-cx':'t-ok',txt:(o.itens||[]).map(i=>i.qtd+'× '+i.nome).join(', '),v:brl(o.total)})),
   ...cps.map(x=>({t:x.criado||Date.parse(x.data)||0,tipo:'Compra',cls:'t-pe',txt:fornKey(x.fornecedor),v:brl(x.total)}))].sort((a,b)=>b.t-a.t).slice(0,8);
  $('#d-mov').innerHTML=mv.length?mv.map(m=>`<div class="li"><span class="tag ${m.cls}" style="min-width:74px;text-align:center">${m.tipo}</span><div class="gr"><div style="font-size:14px">${esc(m.txt)}</div><div class="cd">${esc(new Date(m.t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}))}</div></div><div class="v">${esc(m.v)}</div></div>`).join(''):'<p class="note">Nada registrado ainda.</p>';
}

let prodsSujo=false;
function renderProds(){
  if(document.activeElement&&document.activeElement.matches&&document.activeElement.matches('#tp .est')){prodsSujo=true;return}
  prodsSujo=false;
  const q=$('#q').value.trim().toLowerCase();
  const list=prods.filter(p=>!q||(p.nome||'').toLowerCase().includes(q)||String(p.codigo||'').includes(q)).sort((a,b)=>(a.nome||'').localeCompare(b.nome||''));
  const max=Math.max(1,...prods.map(p=>p.estoque||0));
  $('#tp tbody').innerHTML=list.map(p=>{const [t,k]=sit(p);const sg=sugerido(p.custo);const c=p.preco>0?conta(p.preco,p.custo):null;
    return `<tr data-id="${esc(p.id)}">
    <td class="first"><div class="pr">${foto(p)}<div><div class="nm">${esc(p.nome)}</div><div class="cd">Cód. ${esc(p.codigo)}${p.emb?' · '+esc(p.emb):''}</div></div></div></td>
    <td class="n"><div class="stock"><button class="sb" data-a="dec" aria-label="Tirar 1">−</button><input type="number" inputmode="numeric" step="1" class="est" value="${esc(p.estoque??0)}" aria-label="Estoque de ${esc(p.nome)}"><button class="sb" data-a="inc" aria-label="Pôr 1">+</button></div><div class="meter"><i style="width:${Math.max(0,Math.min(100,(p.estoque||0)/max*100))}%"></i></div></td>
    <td><span class="tag ${k}">${t}</span></td>
    <td class="n">${brl(p.custo)}</td>
    <td class="n"><button class="price ${p.preco>0?'':'empty'}" data-a="preco">${p.preco>0?brl(p.preco):'Definir preço'}</button></td>
    <td class="n">${sg?brl(sg):'–'}${sg&&Math.abs(sg-(p.preco||0))>0.004?'<br><button class="lnk" data-a="usar">Usar este</button>':''}</td>
    <td class="n">${c?`<span class="${c.luc>=0?'pos':'neg'}">${brl(c.luc)}</span><span class="sub">margem ${pct(c.mar)}</span>`:'–'}</td>
    <td><button class="b" data-a="edit">Editar</button><br><button class="lnk" data-a="kit">+ Vender em kit</button><br><button class="lnk" data-a="entrada">+ Dar entrada</button></td></tr>`+kitsOf(p).map((kt,ix)=>{const n=kt.qtd,ck=(p.custo||0)*n,sk=sugerido(ck),ckc=kt.preco>0?conta(kt.preco,ck):null;
    return `<tr class="kitrow" data-id="${esc(p.id)}" data-k="${ix}">
    <td class="first"><div class="kn">Kit com ${esc(n)} unidades</div><div class="cd">${esc(p.nome)}</div></td>
    <td class="n"><b>${Math.floor(Math.max(0,p.estoque||0)/n)}</b> <span class="cd">kits</span></td>
    <td></td>
    <td class="n">${brl(ck)}<span class="sub">custo do kit</span></td>
    <td class="n"><button class="price ${kt.preco>0?'':'empty'}" data-a="kpreco">${kt.preco>0?brl(kt.preco):'Definir preço'}</button></td>
    <td class="n">${sk?brl(sk):'–'}${sk&&Math.abs(sk-(kt.preco||0))>0.004?'<br><button class="lnk" data-a="kusar">Usar este</button>':''}</td>
    <td class="n">${ckc?`<span class="${ckc.luc>=0?'pos':'neg'}">${brl(ckc.luc)}</span><span class="sub">margem ${pct(ckc.mar)}</span>`:'–'}</td>
    <td></td></tr>`}).join('')}).join('');
  $('#tp-empty').classList.toggle('hide',prods.length>0);
}

function renderPeds(){
  const list=[...peds].sort((a,b)=>(b.data||'').localeCompare(a.data||'')||(b.criado||0)-(a.criado||0));
  $('#to tbody').innerHTML=list.map(o=>{const l=lucroPed(o);return `<tr data-id="${esc(o.id)}">
    <td>${esc(dBR(o.data))}</td><td>${esc(o.numero||'–')}</td>
    <td>${(o.itens||[]).map(i=>esc(i.qtd+'× '+i.nome)).join('<br>')}</td>
    <td class="n">${brl(o.total)}</td>
    <td class="n"><span class="${l>=0?'pos':'neg'}">${brl(l)}</span></td>
    <td><span class="tag ${o.status==='cancelado'?'t-cx':'t-ok'}">${o.status==='cancelado'?'Cancelado':'Baixado'}</span></td>
    <td>${o.status==='cancelado'?'':'<button class="b d" data-a="cancel">Cancelar</button>'}</td></tr>`}).join('');
  $('#to-empty').classList.toggle('hide',peds.length>0);
}
function renderAll(){renderHist();renderKpis();renderProds();renderPeds();renderCompras();refreshSelects();if(dlg.open)calcForm()}

/* ---------- gravação ---------- */
function fail(t){st.className='msg e';st.textContent=t}
async function write(fn){
  if(!db||!canWrite){fail('Não dá para salvar agora: sem conexão com o armazenamento.');return false}
  try{await fn();return true}catch(e){
    if(e&&e.code==='unavailable'){await new Promise(r=>setTimeout(r,600+Math.random()*600));try{await fn();return true}catch(e2){e=e2}}
    fail('Não foi possível salvar ('+(e&&e.code||'erro')+'). Tente de novo.');return false}
}
const P=id=>db.collection('produtos').doc(id);

/* ---------- fotos ---------- */
document.addEventListener('error',e=>{if(e.target.tagName==='IMG'&&e.target.closest('.ph')){e.target.closest('.ph').textContent='+ foto'}},true);
async function upload(file){
  if(!assets){fail('Só quem pode editar este sistema consegue enviar fotos.');return null}
  try{const r=await assets.upload(file);return r.id}catch(e){
    if(e&&e.code==='store_unavailable'){try{return (await assets.upload(file)).id}catch(e2){e=e2}}
    fail(e&&e.code==='too_large'?'Foto grande demais (máximo 20 MB).':e&&e.code==='unsupported_type'?'Use uma foto JPG, PNG ou WEBP.':'Não foi possível enviar a foto ('+(e&&e.code||'erro')+').');return null}
}
$('#pick').onchange=async()=>{
  const f=$('#pick').files[0];$('#pick').value='';if(!f)return;
  if(photoFor==='__form'){const id=await upload(f);if(id){pendingPhoto=id;setFormPhoto(id)}return}
  const p=prods.find(x=>x.id===photoFor);if(!p)return;
  st.className='msg i';st.textContent='Enviando foto…';
  const id=await upload(f);if(!id)return;
  if(await write(()=>P(p.id).update({foto:id}))){st.classList.add('hide');if(okId(p.foto)&&p.foto!==id)assets.delete(p.foto).catch(()=>{})}
};
function pickPhoto(target){photoFor=target;$('#pick').click()}

/* ---------- ações na tabela ---------- */
$('#q').oninput=renderProds;
$('#tp').onclick=async ev=>{
  const b=ev.target.closest('button');if(!b)return;const id=b.closest('tr').dataset.id;const p=prods.find(x=>x.id===id);if(!p)return;
  const a=b.dataset.a;
  if(a==='inc'||a==='dec'){const n=(p.estoque||0)+(a==='inc'?1:-1);if(n<0)return;b.disabled=true;await write(()=>P(id).update({estoque:n}));b.disabled=false}
  else if(a==='foto')pickPhoto(id);
  else if(a==='usar'){b.disabled=true;await write(()=>P(id).update({preco:sugerido(p.custo)}))}
  else if(a==='preco'||a==='edit')openForm(p,a==='preco');
  else if(a==='kit')openForm(p,false,true);
  else if(a==='entrada')abrirEntrada(p);
  else if(a==='kpreco')openForm(p,false,+b.closest('tr').dataset.k);
  else if(a==='kusar'){const ix=+b.closest('tr').dataset.k;const ks=kitsOf(p).map(k=>({qtd:k.qtd,preco:k.preco||0}));ks[ix].preco=sugerido((p.custo||0)*ks[ix].qtd);b.disabled=true;await write(()=>P(id).update({kits:ks}))}
};
$('#tp').addEventListener('change',async ev=>{
  if(!ev.target.matches('.est'))return;const id=ev.target.closest('tr').dataset.id;const p=prods.find(x=>x.id===id);if(!p)return;
  const n=Math.round(Number(ev.target.value));if(!isFinite(n)||n<0){ev.target.value=p.estoque??0;return}
  if(n!==p.estoque)await write(()=>P(id).update({estoque:n}));
});
$('#tp').addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.matches('.est'))ev.target.blur()});
$('#tp').addEventListener('focusout',ev=>{if(ev.target.matches('.est'))setTimeout(()=>{if(prodsSujo)renderProds()},300)});

/* ---------- formulário de produto ---------- */
const dlg=$('#dlg');let delArm=false;
function setFormPhoto(id){$('#f-ph').innerHTML=okId(id)?`<img src="/_blob/${esc(id)}" alt="">`:'+ foto';$('#f-nophoto').classList.toggle('hide',!okId(id));$('#f-photo').textContent=okId(id)?'Trocar foto':'Escolher foto'}
function kitRow(k){const d=document.createElement('div');d.className='krow';d.innerHTML=`<div class="kg"><label>Unidades no kit<input class="k-q" type="number" min="2" step="1" value="${esc(k?.qtd||12)}"></label><label>Preço do kit (R$)<input class="k-p" inputmode="decimal" placeholder="0,00" value="${esc(fmtIn(k?.preco))}"></label><button type="button" class="sb k-x" aria-label="Remover kit" style="margin-bottom:4px">×</button></div><div class="ki"></div>`;$('#f-kits').appendChild(d);return d}
function calcKits(){const custo=num($('#f-custo').value);document.querySelectorAll('#f-kits .krow').forEach(r=>{const n=Math.round(Number(r.querySelector('.k-q').value)||0),pr=num(r.querySelector('.k-p').value),ck=custo*n,sk=n>=2?sugerido(ck):0,c=pr>0&&n>=2?conta(pr,ck):null;
  r.querySelector('.ki').innerHTML=n<2?'O kit precisa ter 2 unidades ou mais.':`Custo do kit: <b>${brl(ck)}</b> · Sugerido: <b>${brl(sk)}</b> <button type="button" class="lnk k-u" data-v="${sk}">usar</button>${c?` · Recebe ${brl(c.rec)} · Lucro <span class="${c.luc>=0?'pos':'neg'}">${brl(c.luc)} (${pct(c.mar)})</span>`:''}`})}
$('#f-addkit').onclick=()=>{kitRow(null).querySelector('.k-q').focus();calcKits()};
$('#f-kits').onclick=e=>{if(e.target.matches('.k-x')){e.target.closest('.krow').remove()}else if(e.target.matches('.k-u')){e.target.closest('.krow').querySelector('.k-p').value=fmtIn(+e.target.dataset.v);calcKits()}};
function calcForm(){
  calcKits();
  const custo=num($('#f-custo').value),preco=num($('#f-preco').value),sg=sugerido(custo);
  $('#f-sug').innerHTML=sg?`<span>Preço sugerido para ${pct(cfg.margem)} de margem: <b>${brl(sg)}</b></span>${Math.abs(sg-preco)>0.004?'<button type="button" class="lnk" id="f-usar">Usar este preço</button>':''}`:'<span>Informe o custo para ver o preço sugerido.</span>';
  const c=preco>0?conta(preco,custo):null;
  $('#r-rec').textContent=c?brl(c.rec):'–';$('#r-luc').textContent=c?brl(c.luc):'–';$('#r-mar').textContent=c?pct(c.mar):'–';
  $('#r-luc').className=$('#r-mar').className=c&&c.luc<0?'neg':'';
  $('#r-det').innerHTML=c?`<p><span>Preço de venda</span><span>${brl(c.P)}</span></p>
   <p><span>Comissão Shopee (${pct(c.b.p)})</span><span class="m">− ${brl(c.com)}</span></p>
   <p><span>Tarifa fixa${cfg.cpfExtra?' + R$ 3 CPF':''}</span><span class="m">− ${brl(c.fixa)}</span></p>
   <p class="t"><span>Quanto você recebe</span><span>${brl(c.rec)}</span></p>
   <p><span>Custo do produto</span><span class="m">− ${brl(c.custo)}</span></p>
   ${c.emb?`<p><span>Embalagem</span><span class="m">− ${brl(c.emb)}</span></p>`:''}
   ${c.imp?`<p><span>Imposto (${pct(cfg.imposto)})</span><span class="m">− ${brl(c.imp)}</span></p>`:''}
   <p class="t"><span>Lucro (${pct(c.mar)})</span><span class="${c.luc>=0?'pos':'neg'}">${brl(c.luc)}</span></p>`:'<p><span>Defina o preço de venda para ver o detalhamento.</span><span></span></p>';
}
$('#f').addEventListener('input',calcForm);
$('#f-sug').onclick=e=>{if(e.target.id==='f-usar'){$('#f-preco').value=fmtIn(sugerido(num($('#f-custo').value)));calcForm()}};
function openForm(p,focusPrice,kitFocus){
  editing=p||null;delArm=false;pendingPhoto=undefined;$('#f-del').textContent='Excluir';
  $('#f-title').textContent=p?'Editar produto':'Novo produto';
  $('#f-nome').value=p?.nome||'';$('#f-cod').value=p?.codigo||'';$('#f-cod').disabled=!!p;$('#f-emb').value=p?.emb||'';
  $('#f-custo').value=fmtIn(p?.custo);$('#f-preco').value=fmtIn(p?.preco);$('#f-est').value=p?.estoque??0;$('#f-min').value=p?.minimo??5;$('#f-ean').value=p?.ean||'';
  $('#f-del').classList.toggle('hide',!p);say($('#f-msg'),'');setFormPhoto(p?.foto);
  [$('#f-photo'),$('#f-ph')].forEach(b=>b.disabled=!assets);
  $('#f-kits').innerHTML='';kitsOf(p||{}).forEach(k=>kitRow(k));
  if(kitFocus===true)kitRow(null);
  calcForm();dlg.showModal();
  if(kitFocus===true||typeof kitFocus==='number'){const rows=[...document.querySelectorAll('#f-kits .krow')];const r=kitFocus===true?rows[rows.length-1]:rows[kitFocus];if(r){r.scrollIntoView({block:'center'});r.querySelector(kitFocus===true?'.k-q':'.k-p').focus()}}
  else (focusPrice?$('#f-preco'):$('#f-nome')).focus();
}
$('#f-photo').onclick=$('#f-ph').onclick=()=>pickPhoto('__form');
$('#f-nophoto').onclick=()=>{pendingPhoto=null;setFormPhoto(null)};
$('#add').onclick=()=>openForm(null);
$('#f-cancel').onclick=()=>dlg.close();
$('#f-del').onclick=async()=>{
  if(!delArm){delArm=true;$('#f-del').textContent='Tocar de novo para excluir';return}
  const old=editing.foto;
  if(await write(()=>P(editing.id).delete())){dlg.close();if(okId(old)&&assets)assets.delete(old).catch(()=>{})}
};
$('#f').onsubmit=async ev=>{
  ev.preventDefault();
  const nome=$('#f-nome').value.trim(),cod=$('#f-cod').value.trim().replace(/[^A-Za-z0-9_.\-]/g,'');
  if(!nome||!cod){say($('#f-msg'),'Preencha nome e código.','e');return}
  if(!editing&&prods.some(x=>x.id===cod)){say($('#f-msg'),'Já existe um produto com esse código.','e');return}
  const d={codigo:cod,nome,emb:$('#f-emb').value.trim(),custo:num($('#f-custo').value),preco:num($('#f-preco').value),estoque:Math.round(Number($('#f-est').value)||0),minimo:Math.max(0,Math.round(Number($('#f-min').value)||0)),ean:normEan($('#f-ean').value),kits:[...document.querySelectorAll('#f-kits .krow')].map(r=>({qtd:Math.round(Number(r.querySelector('.k-q').value)||0),preco:num(r.querySelector('.k-p').value)})).filter(k=>k.qtd>=2)};
  const old=editing?.foto;
  if(pendingPhoto!==undefined)d.foto=pendingPhoto||'';else if(!editing)d.foto='';
  $('#f-ok').disabled=true;
  const ok=await write(()=>editing?P(editing.id).update(d):P(cod).set(d));
  $('#f-ok').disabled=false;
  if(ok){dlg.close();if(pendingPhoto!==undefined&&okId(old)&&old!==pendingPhoto&&assets)assets.delete(old).catch(()=>{})}
};

/* ---------- novo pedido ---------- */
const opts=()=>'<option value="">Escolha o produto</option>'+[...prods].sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>`<option value="${esc(p.id)}::1">${esc(p.nome)} (${esc(p.estoque)} em estoque)</option>`+kitsOf(p).map(k=>`<option value="${esc(p.id)}::${k.qtd}">   Kit ${esc(k.qtd)} un. · ${esc(p.nome)} (${Math.floor(Math.max(0,p.estoque||0)/k.qtd)} kits)</option>`).join('')).join('');
const unPreco=(p,un)=>un>1?(kitsOf(p).find(k=>k.qtd===un)?.preco||0):(p.preco||0);
function addLine(){const d=document.createElement('div');d.className='line';d.innerHTML=`<label>Produto<select class="l-p">${opts()}</select></label><label>Qtd.<input class="l-q" type="number" min="1" step="1" value="1"></label><button class="sb" type="button" aria-label="Remover linha" style="margin-bottom:4px">×</button>`;$('#o-lines').appendChild(d);calc()}
function refreshSelects(){document.querySelectorAll('.l-p').forEach(s=>{const v=s.value;s.innerHTML=opts();s.value=v});calc()}
function items(){return[...document.querySelectorAll('#o-lines .line')].map(l=>{const [id,un]=l.querySelector('.l-p').value.split('::');return{id,un:Math.max(1,+un||1),qtd:Math.round(Number(l.querySelector('.l-q').value)||0)}}).filter(i=>i.id&&i.qtd>0)}
function calc(){let t=0,l=0;items().forEach(i=>{const p=prods.find(x=>x.id===i.id);if(!p)return;const pr=unPreco(p,i.un);t+=i.qtd*pr;if(pr>0)l+=i.qtd*conta(pr,(p.custo||0)*i.un).luc});$('#o-tot').textContent=brl(t);$('#o-luc').textContent=brl(l);$('#o-luc').className=l>=0?'pos':'neg'}
$('#o-lines').oninput=calc;$('#o-lines').onchange=calc;
$('#o-lines').onclick=e=>{if(e.target.matches('.sb')){e.target.closest('.line').remove();if(!$('#o-lines').children.length)addLine();calc()}};
$('#o-addline').onclick=addLine;
$('#o-date').value=today();
$('#o-save').onclick=async()=>{
  const its=items();const m=$('#o-msg');
  if(!its.length){say(m,'Escolha pelo menos um produto.','e');return}
  const need={},lin={};its.forEach(i=>{need[i.id]=(need[i.id]||0)+i.qtd*i.un;const k=i.id+'::'+i.un;lin[k]=lin[k]?{...lin[k],qtd:lin[k].qtd+i.qtd}:{...i}});
  for(const id in need){const p=prods.find(x=>x.id===id);if(!p){say(m,'Produto não encontrado.','e');return}if(need[id]>(p.estoque||0)){say(m,`Estoque insuficiente de ${p.nome}: tem ${p.estoque} unidades, o pedido precisa de ${need[id]}.`,'e');return}}
  const itens=Object.values(lin).map(i=>{const p=prods.find(x=>x.id===i.id);const pr=unPreco(p,i.un),ck=(p.custo||0)*i.un;return{codigo:i.id,nome:i.un>1?`Kit ${i.un} un. ${p.nome}`:p.nome,qtd:i.qtd,un:i.un,preco:pr,custo:ck,lucro:pr>0?Math.round(conta(pr,ck).luc*100)/100:-ck}});
  const pedido={numero:$('#o-num').value.trim(),data:$('#o-date').value||today(),itens,total:itens.reduce((a,i)=>a+i.qtd*i.preco,0),status:'baixado',criado:Date.now()};
  $('#o-save').disabled=true;
  let ok=true;
  for(const id in need){const p=prods.find(x=>x.id===id);ok=await write(()=>P(id).update({estoque:(p.estoque||0)-need[id]}));if(!ok)break}
  if(ok)ok=await write(()=>db.collection('pedidos').add(pedido));
  $('#o-save').disabled=false;
  if(ok){say(m,'Pedido registrado e estoque atualizado.','s');$('#o-num').value='';$('#o-lines').innerHTML='';addLine()}
};

/* ---------- cancelar pedido ---------- */
$('#to').onclick=async ev=>{
  const b=ev.target.closest('button[data-a=cancel]');if(!b)return;
  if(!b.dataset.arm){b.dataset.arm=1;b.textContent='Confirmar?';setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent='Cancelar'}},4000);return}
  const o=peds.find(x=>x.id===b.closest('tr').dataset.id);if(!o)return;b.disabled=true;
  let ok=true;
  const back={};(o.itens||[]).forEach(i=>back[i.codigo]=(back[i.codigo]||0)+i.qtd*(i.un||1));
  for(const id in back){const p=prods.find(x=>x.id===id);if(p){ok=await write(()=>P(id).update({estoque:(p.estoque||0)+back[id]}));if(!ok)break}}
  if(ok)await write(()=>db.collection('pedidos').doc(o.id).update({status:'cancelado'}));
};

/* ---------- compras e investimento ---------- */
let compras=[];
const MESES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const brl0=n=>(Number(n)||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
const fornKey=s=>String(s||'Sem fornecedor').trim();
function fornecedores(){const m=new Map();[...compras].sort((a,b)=>(a.criado||0)-(b.criado||0)).forEach(c=>{const k=fornKey(c.fornecedor);if(!m.has(k.toLowerCase()))m.set(k.toLowerCase(),k)});return [...m.values()]}
function corDe(f,all){const i=all.findIndex(x=>x.toLowerCase()===f.toLowerCase());return i>=0&&i<8?`var(--s${i+1})`:'var(--so)'}
let per={p:'6m'};
const ym=d=>String(d||'').slice(0,7);
function preset(p){const n=new Date(),y=n.getFullYear(),m=n.getMonth();const iso=(Y,M,D)=>new Date(Date.UTC(Y,M,D)).toISOString().slice(0,10);
  if(p==='mes')return[iso(y,m,1),iso(y,m+1,0)];if(p==='3m')return[iso(y,m-2,1),iso(y,m+1,0)];if(p==='6m')return[iso(y,m-5,1),iso(y,m+1,0)];
  if(p==='ano')return[iso(y,0,1),iso(y,11,31)];if(p==='ano1')return[iso(y-1,0,1),iso(y-1,11,31)];
  const ds=compras.map(c=>c.data).filter(Boolean).sort();return[ds[0]?ds[0].slice(0,8)+'01':iso(y,m,1),iso(y,m+1,0)];}
function setPreset(p){per.p=p;const [a,b]=preset(p);$('#cp-de').value=a;$('#cp-ate').value=b;renderCompras()}
$('#cp-pre').onclick=e=>{const b=e.target.closest('button');if(b)setPreset(b.dataset.p)};
['#cp-de','#cp-ate'].forEach(s=>$(s).onchange=()=>{per.p='';renderCompras()});
$('#cp-ff').onchange=()=>renderCompras();
function renderCompras(){
  if(!$('#cp-de').value||(per.p==='tudo')){const [a,b]=preset(per.p||'6m');if(!$('#cp-de').value||per.p==='tudo'){$('#cp-de').value=a;$('#cp-ate').value=b}}
  let de=$('#cp-de').value,ate=$('#cp-ate').value;if(de>ate)[de,ate]=[ate,de];
  document.querySelectorAll('#cp-pre button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===per.p));
  const all=fornecedores();const ff=$('#cp-ff').value;
  $('#cp-ff').innerHTML='<option value="">Todos</option>'+all.map(f=>`<option ${f===ff?'selected':''}>${esc(f)}</option>`).join('');
  const sel=compras.filter(c=>c.data>=de&&c.data<=ate&&(!ff||fornKey(c.fornecedor)===ff));
  const months=[];{let [y,m]=de.split('-').map(Number);const [y2,m2]=ate.split('-').map(Number);while(y<y2||(y===y2&&m<=m2)){months.push(`${y}-${String(m).padStart(2,'0')}`);m++;if(m>12){m=1;y++}if(months.length>120)break}}
  const multiYear=months.length&&months[0].slice(0,4)!==months[months.length-1].slice(0,4);
  const lab=k=>MESES[+k.slice(5,7)-1]+(multiYear?'/'+k.slice(2,4):'');
  const n=months.length;const grid={};sel.forEach(c=>{const i=months.indexOf(ym(c.data));if(i<0)return;const f=fornKey(c.fornecedor);(grid[f]=grid[f]||Array(n).fill(0))[i]+=c.total||0});
  const fs=Object.keys(grid).sort((a,b)=>all.indexOf(a)-all.indexOf(b));
  const tot=Array(n).fill(0);fs.forEach(f=>grid[f].forEach((v,i)=>tot[i]+=v));
  const totP=tot.reduce((a,b)=>a+b,0);
  const top=fs.map(f=>[f,grid[f].reduce((a,b)=>a+b,0)]).sort((a,b)=>b[1]-a[1])[0];
  $('#cp-kpis').innerHTML=`<div><small>Investido de ${esc(dBR(de))} a ${esc(dBR(ate))}</small><b>${brl(totP)}</b></div>
   <div><small>Média por mês</small><b>${brl(n?totP/n:0)}</b><small>${n} ${n===1?'mês':'meses'}</small></div>
   <div><small>Compras no período</small><b>${sel.length}</b></div>
   <div><small>${ff?'Fornecedor filtrado':'Maior fornecedor'}</small><b style="font-size:18px;white-space:normal">${top?esc(top[0]):'–'}</b>${top&&!ff?`<small>${brl(top[1])} · ${pct(totP?top[1]/totP:0)}</small>`:''}</div>`;
  $('#cp-leg').innerHTML=fs.map(f=>`<span><i style="background:${corDe(f,all)}"></i>${esc(f)}</span>`).join('');
  const max=Math.max(...tot,1);const cols=`repeat(${Math.max(n,1)},minmax(0,1fr))`;
  const ch=$('#cp-chart');ch.style.gridTemplateColumns=cols;ch.style.gap=n>18?'2px':'6px';
  ch.innerHTML=tot.map((t,i)=>`<div class="col" data-m="${i}"><div class="val">${t&&n<=12?brl0(t):''}</div><div class="stk" style="height:${t/max*82}%">${fs.filter(f=>grid[f][i]>0).map(f=>`<div class="seg" style="flex:${grid[f][i]};background:${corDe(f,all)}"></div>`).join('')}</div></div>`).join('');
  let mo=ch.nextElementSibling;if(!mo||!mo.classList.contains('mo')){ch.insertAdjacentHTML('afterend','<div class="mo"></div>');mo=ch.nextElementSibling}
  mo.style.gridTemplateColumns=cols;mo.style.gap=ch.style.gap;const step=Math.ceil(n/12);mo.innerHTML=months.map((k,i)=>`<span>${i%step===0?lab(k):''}</span>`).join('');
  cpState={fs,grid,tot,all,months,lab};
  if(!fs.length)ch.insertAdjacentHTML('beforeend','<p class="note" style="position:absolute;inset:40% 0 auto;text-align:center">Nenhuma compra neste período.</p>');
  $('#cp-tab').innerHTML=fs.length?`<thead><tr><th>Fornecedor</th>${months.map(k=>`<th class="n">${lab(k)}</th>`).join('')}<th class="n">Total</th><th class="n">%</th></tr></thead><tbody>
   ${fs.map(f=>{const s=grid[f].reduce((a,b)=>a+b,0);return `<tr><td><span class="leg" style="margin:0"><span><i style="background:${corDe(f,all)}"></i>${esc(f)}</span></span></td>${grid[f].map(v=>`<td class="n">${v?brl0(v):'–'}</td>`).join('')}<td class="n"><b>${brl(s)}</b></td><td class="n">${pct(totP?s/totP:0)}</td></tr>`}).join('')}
   <tr><td><b>Total</b></td>${tot.map(v=>`<td class="n"><b>${v?brl0(v):'–'}</b></td>`).join('')}<td class="n"><b>${brl(totP)}</b></td><td class="n">100%</td></tr></tbody>`:'';
  const list=[...sel].sort((a,b)=>String(b.data).localeCompare(String(a.data))||(b.criado||0)-(a.criado||0));
  $('#cp-list tbody').innerHTML=list.map(c=>`<tr data-id="${esc(c.id)}"><td>${esc(dBR(c.data))}</td><td><span class="leg" style="margin:0"><span><i style="background:${corDe(fornKey(c.fornecedor),all)}"></i>${esc(fornKey(c.fornecedor))}</span></span></td><td>${esc(c.documento||'–')}</td>
   <td>${(c.itens||[]).length?(c.itens).map(i=>esc(i.qtd+'× '+i.nome)).join('<br>'):'<span class="cd">Só valor</span>'}${c.frete?`<span class="sub">+ ${brl(c.frete)} de frete/outros</span>`:''}</td>
   <td class="n">${brl(c.total)}</td><td><button class="b d" data-a="del">Excluir</button></td></tr>`).join('');
  $('#cp-empty').classList.toggle('hide',sel.length>0);$('#cp-empty').textContent=compras.length?'Nenhuma compra neste período.':'Nenhuma compra registrada ainda.';
  $('#cp-fl').innerHTML=all.map(f=>`<option value="${esc(f)}">`).join('');
}
let cpState=null;
const tip=$('#cp-tip');
$('#cp-chart').addEventListener('pointermove',e=>{
  const col=e.target.closest('.col');if(!col||!cpState){tip.classList.add('hide');return}
  const i=+col.dataset.m,{fs,grid,tot,all}=cpState;
  const k=cpState.months[i];tip.innerHTML=`<b>${MESES[+k.slice(5,7)-1]} de ${k.slice(0,4)}</b>`+(tot[i]?fs.filter(f=>grid[f][i]>0).map(f=>`<p><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${corDe(f,all)};margin-right:6px"></i>${esc(f)}</span><span>${brl(grid[f][i])}</span></p>`).join('')+`<p style="border-top:1px solid var(--line);padding-top:4px;margin-top:4px"><span>Total</span><b>${brl(tot[i])}</b></p>`:'<p><span>Sem compras</span></p>');
  const v=$('.viz').getBoundingClientRect(),r=col.getBoundingClientRect();tip.classList.remove('hide');
  let x=r.left-v.left+r.width/2-tip.offsetWidth/2;x=Math.max(8,Math.min(v.width-tip.offsetWidth-8,x));tip.style.left=x+'px';tip.style.top=Math.max(8,r.top-v.top+ (r.height-col.querySelector('.stk').offsetHeight) - tip.offsetHeight-6)+'px';
});
$('#cp-chart').addEventListener('pointerleave',()=>tip.classList.add('hide'));

/* formulário de compra */
const cpOpts=()=>'<option value="">Escolha o produto</option>'+[...prods].sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>`<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('');
function cpLine(){const d=document.createElement('div');d.className='cl';d.innerHTML=`<label>Produto<select class="cl-p">${cpOpts()}</select></label><label>Unid.<input class="cl-q" type="number" min="1" step="1" value="1"></label><label>Custo un. (R$)<input class="cl-c" inputmode="decimal"></label><button class="sb" type="button" aria-label="Remover" style="margin-bottom:4px">×</button>`;$('#cp-lines').appendChild(d)}
let totalManual=false;
function cpItens(){return[...document.querySelectorAll('#cp-lines .cl')].map(l=>({id:l.querySelector('.cl-p').value,qtd:Math.round(Number(l.querySelector('.cl-q').value)||0),custo:num(l.querySelector('.cl-c').value)})).filter(i=>i.id&&i.qtd>0)}
function cpCalc(){if(totalManual)return;const its=cpItens();if(!its.length)return;const t=its.reduce((a,i)=>a+i.qtd*i.custo,0)+num($('#cp-frete').value);$('#cp-total').value=fmtIn(Math.round(t*100)/100)}
$('#cp-lines').addEventListener('change',e=>{if(e.target.matches('.cl-p')){const p=prods.find(x=>x.id===e.target.value);const c=e.target.closest('.cl').querySelector('.cl-c');if(p&&!c.value)c.value=fmtIn(p.custo)}cpCalc()});
$('#cp-lines').addEventListener('input',cpCalc);$('#cp-frete').oninput=cpCalc;
$('#cp-total').oninput=()=>{totalManual=!!$('#cp-total').value.trim()};
$('#cp-lines').onclick=e=>{if(e.target.matches('.sb')){e.target.closest('.cl').remove();cpCalc()}};
$('#cp-addline').onclick=cpLine;
$('#cp-new').onclick=()=>{totalManual=false;$('#cp-form').classList.remove('hide');$('#cp-lines').innerHTML='';cpLine();['#cp-forn','#cp-doc','#cp-frete','#cp-total'].forEach(s=>$(s).value='');$('#cp-data').value=today();say($('#cp-msg'),'');$('#cp-form').scrollIntoView({behavior:'smooth',block:'start'});$('#cp-forn').focus()};
$('#cp-cancel').onclick=()=>$('#cp-form').classList.add('hide');
$('#cp-save').onclick=async()=>{
  const m=$('#cp-msg'),forn=$('#cp-forn').value.trim(),data=$('#cp-data').value,its=cpItens(),frete=num($('#cp-frete').value),total=num($('#cp-total').value);
  if(!forn){say(m,'Informe o fornecedor.','e');return}if(!data){say(m,'Informe a data da compra.','e');return}
  if(total<=0){say(m,'Informe o valor da compra.','e');return}
  const soma=$('#cp-est').checked&&its.length>0,cus=$('#cp-cus').checked;
  const itens=its.map(i=>{const p=prods.find(x=>x.id===i.id);return{codigo:i.id,nome:p?.nome||i.id,qtd:i.qtd,custo:i.custo}});
  const all=fornecedores();const same=all.find(f=>f.toLowerCase()===forn.toLowerCase());
  const doc={fornecedor:same||forn,data,documento:$('#cp-doc').value.trim(),itens,frete,total:Math.round(total*100)/100,estoqueSomado:soma,criado:Date.now()};
  $('#cp-save').disabled=true;let ok=true;
  const porProd={};itens.forEach(i=>{(porProd[i.codigo]=porProd[i.codigo]||{qtd:0,custo:i.custo}).qtd+=i.qtd;porProd[i.codigo].custo=i.custo});
  for(const id in porProd){const p=prods.find(x=>x.id===id);if(!p)continue;const upd={};if(soma)upd.estoque=(p.estoque||0)+porProd[id].qtd;if(cus&&porProd[id].custo>0)upd.custo=porProd[id].custo;if(Object.keys(upd).length){ok=await write(()=>P(id).update(upd));if(!ok)break}}
  if(ok)ok=await write(()=>db.collection('compras').add(doc));
  $('#cp-save').disabled=false;
  if(ok){$('#cp-form').classList.add('hide');if(data<$('#cp-de').value||data>$('#cp-ate').value)setPreset('tudo');else renderCompras()}
};
$('#cp-list').onclick=async e=>{
  const b=e.target.closest('button[data-a=del]');if(!b)return;
  if(!b.dataset.arm){b.dataset.arm=1;b.textContent='Confirmar?';setTimeout(()=>{if(b.isConnected){delete b.dataset.arm;b.textContent='Excluir'}},4000);return}
  const c=compras.find(x=>x.id===b.closest('tr').dataset.id);if(!c)return;b.disabled=true;let ok=true;
  if(c.estoqueSomado)for(const i of c.itens||[]){const p=prods.find(x=>x.id===i.codigo);if(p){ok=await write(()=>P(i.codigo).update({estoque:(p.estoque||0)-i.qtd}));if(!ok)break}}
  if(ok)await write(()=>db.collection('compras').doc(c.id).delete());
};

/* ---------- dar baixa por código de barras ---------- */
const normEan=s=>String(s||'').replace(/\s+/g,'').toUpperCase();
let baixas=[],lastCode='';
const sOut=$('#s-out');
const findProd=code=>{const c=normEan(code);if(!c)return null;return prods.find(p=>p.ean&&normEan(p.ean)===c)||prods.find(p=>(p.eans||[]).includes(c))||prods.find(p=>normEan(p.codigo)===c)||null};
function showProd(p,code){
  const ks=kitsOf(p);
  sOut.innerHTML=`<div class="found" data-pid="${esc(p.id)}"><div class="fp">${foto(p)}<div><h3>${esc(p.nome)}</h3><div class="cd">${esc(p.estoque)} unidades em estoque${code?' · código '+esc(code):''}</div></div></div>
   <div class="qb" id="s-qb"><button type="button" data-u="1" aria-pressed="true">Unidade</button>${ks.map(k=>`<button type="button" data-u="${esc(k.qtd)}" aria-pressed="false">Kit ${esc(k.qtd)} un.</button>`).join('')}</div>
   <div class="bar" style="margin:8px 0 0"><label style="flex:0 0 140px">Quantidade<input type="number" id="s-qtd" min="1" step="1" value="1"></label><div class="cd" id="s-tot" style="align-self:flex-end;padding-bottom:12px">= 1 unidade</div></div>
   <div class="acts"><button class="b p" data-a="baixar" style="width:100%;min-height:52px">Dar baixa no estoque</button></div></div>`;
  updTot();
}
function un(){return +(document.querySelector('#s-qb button[aria-pressed=true]')?.dataset.u||1)}
function updTot(){const q=Math.max(0,Math.round(Number($('#s-qtd')?.value)||0)),u=un(),t=q*u;if($('#s-tot'))$('#s-tot').textContent=`= ${t} ${t===1?'unidade':'unidades'}`}
function notFound(code){
  lastCode=normEan(code);
  sOut.innerHTML=`<div class="msg e">Código ${esc(code)} ainda não está cadastrado.</div><p class="note">Escolha qual produto é. Da próxima vez a leitura encontra direto.</p>
  <div class="bar"><div class="grow"><select id="s-link"><option value="">Escolha o produto</option>${[...prods].sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>`<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></div><button class="b p" data-a="link">Vincular</button></div>`;
}
function handle(codes){codes=[...new Set(codes.map(c=>String(c).trim()).filter(Boolean))];if(!codes.length)return;for(const c of codes){const p=findProd(c);if(p)return showProd(p,c)}notFound(codes[0])}
$('#s-form').onsubmit=e=>{e.preventDefault();handle([$('#s-code').value]);$('#s-code').value=''};
sOut.addEventListener('input',e=>{if(e.target.id==='s-qtd')updTot()});
sOut.onclick=async e=>{
  const qb=e.target.closest('#s-qb button');if(qb){document.querySelectorAll('#s-qb button').forEach(b=>b.setAttribute('aria-pressed',b===qb));updTot();return}
  const b=e.target.closest('button[data-a]');if(!b)return;
  if(b.dataset.a==='baixar'){
    const p=prods.find(x=>x.id===b.closest('.found').dataset.pid);if(!p)return;const q=Math.round(Number($('#s-qtd').value)||0),u=un(),t=q*u;
    if(q<1){return}if(t>(p.estoque||0)){sOut.insertAdjacentHTML('beforeend',`<div class="msg e">Estoque insuficiente: há ${esc(p.estoque)} unidades, a baixa pede ${t}.</div>`);return}
    b.disabled=true;
    let ok=await write(()=>P(p.id).update({estoque:(p.estoque||0)-t}));
    if(ok)ok=await write(()=>db.collection('baixas').add({codigo:p.id,nome:p.nome,qtd:t,desc:u>1?`${q}× kit ${u} un.`:`${q} un.`,criado:Date.now()}));
    if(ok){sOut.innerHTML=`<div class="msg s">Baixa de ${t} ${t===1?'unidade':'unidades'} de ${esc(p.nome)} feita. Pode ler o próximo.</div>`;$('#s-code').focus()}else b.disabled=false;
  }else if(b.dataset.a==='link'){
    const p=prods.find(x=>x.id===$('#s-link').value);if(!p||!lastCode)return;b.disabled=true;
    const upd=p.ean?{eans:[...new Set([...(p.eans||[]),lastCode])].slice(-10)}:{ean:lastCode};
    if(await write(()=>P(p.id).update(upd)))showProd({...p,...upd},lastCode);else b.disabled=false;
  }
};
function renderHist(){
  const el=$('#s-hist');if(!el)return;const l=[...baixas].sort((a,b)=>(b.criado||0)-(a.criado||0)).slice(0,15);
  el.innerHTML=l.length?l.map(x=>`<div class="hrow" data-id="${esc(x.id)}"><div><b>${esc(x.nome)}</b><span class="sub">${ehEntrada(x)?'Entrada · ':''}${esc(x.desc||x.qtd+' un.')} · ${esc(new Date(x.criado).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}))}${x.desfeita?' · desfeita':''}</span></div>${x.desfeita?'':'<button class="b" data-a="undo">Desfazer</button>'}</div>`).join(''):'<p class="note">Nenhuma movimentação ainda.</p>';
}
$('#s-hist').onclick=async e=>{
  const b=e.target.closest('[data-a=undo]');if(!b)return;const x=baixas.find(y=>y.id===b.closest('.hrow').dataset.id);if(!x||x.desfeita)return;
  const p=prods.find(y=>y.id===x.codigo);b.disabled=true;let ok=true;
  if(p)ok=await write(()=>P(p.id).update({estoque:Math.max(0,(p.estoque||0)+(ehEntrada(x)?-x.qtd:x.qtd))}));
  if(ok)await write(()=>db.collection('baixas').doc(x.id).update({desfeita:true}));
};

/* leitura por foto */
let zx=null;
function loadZX(){return zx||(zx=new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';s.onload=()=>window.ZXing?ok(window.ZXing):no();s.onerror=()=>{zx=null;no()};document.head.appendChild(s)}))}
async function decodePhoto(file){
  const img=await createImageBitmap(file);const out=new Set();
  if('BarcodeDetector' in window){try{const r=await new BarcodeDetector().detect(img);r.forEach(x=>out.add(x.rawValue))}catch(e){}}
  if(out.size)return [...out];
  const Z=await loadZX();
  const hints=new Map();hints.set(Z.DecodeHintType.TRY_HARDER,true);
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.DATA_MATRIX,Z.BarcodeFormat.QR_CODE,Z.BarcodeFormat.CODE_128,Z.BarcodeFormat.EAN_13,Z.BarcodeFormat.CODE_39,Z.BarcodeFormat.ITF]);
  const rd=new Z.MultiFormatReader();rd.setHints(hints);
  const W=img.width,H=img.height,crops=[[0,0,1,1],[0,0,1,.45],[0,.2,1,.45],[0,.4,1,.4],[0,.6,1,.4],[0,0,.6,.5],[.3,.15,.7,.45]];
  for(const [x,y,w,h] of crops){
    for(const max of [1400,900]){
      const sw=W*w,sh=H*h,k=Math.min(1,max/Math.max(sw,sh));const c=document.createElement('canvas');c.width=Math.round(sw*k);c.height=Math.round(sh*k);
      c.getContext('2d').drawImage(img,W*x,H*y,sw,sh,0,0,c.width,c.height);
      try{const t=rd.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))).getText();out.add(t);break}catch(e){}
    }
    if([...out].some(t=>findProd(t)))break;
  }
  return [...out];
}
$('#s-cam').onclick=()=>$('#s-file').click();
$('#fab').onclick=()=>abrirCaixa();
$('#s-file').onchange=async()=>{
  const f=$('#s-file').files[0];$('#s-file').value='';if(!f)return;
  sOut.innerHTML='<div class="msg i">Lendo o código…</div>';
  try{const codes=await decodePhoto(f);if(codes.length)handle(codes);else sOut.innerHTML='<div class="msg e">Não consegui ler o código nesta foto. Tire de novo mais perto, com o código reto e bem iluminado, ou digite o número.</div>'}
  catch(e){sOut.innerHTML='<div class="msg e">Não consegui carregar o leitor. Digite o número do código.</div>'}
};

{const nv=$('#nav');const f=()=>nv.classList.toggle('end',nv.scrollLeft+nv.clientWidth>=nv.scrollWidth-4);nv.addEventListener('scroll',f,{passive:true});addEventListener('resize',f);f()}
/* ---------- painel: atalhos ---------- */
$('#v-painel').addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){show(g.dataset.go);window.scrollTo({top:0});return}
  const sp=e.target.closest('[data-sp]');if(sp){const p=prods.find(x=>x.id===sp.dataset.sp);if(p)openForm(p,true)}});

/* ---------- entrada manual ---------- */
const dlgE=$('#dlg-ent');let entP=null,entUn=1;
function abrirEntrada(p){
  entP=p;entUn=1;$('#fe-nome').textContent=p.nome;$('#fe-est').textContent=`Hoje: ${p.estoque??0} unidades em estoque`;
  $('#fe-ph').innerHTML=okId(p.foto)?`<img src="/_blob/${esc(p.foto)}" alt="">`:'';
  $('#fe-un').innerHTML=`<button type="button" data-u="1" aria-pressed="true">Unidades</button>${kitsOf(p).map(k=>`<button type="button" data-u="${esc(k.qtd)}" aria-pressed="false">Pacote/kit de ${esc(k.qtd)}</button>`).join('')}${p.emb&&/\.(\d+)$/.test(p.emb)&&!kitsOf(p).some(k=>k.qtd===+p.emb.match(/\.(\d+)$/)[1])?`<button type="button" data-u="${+p.emb.match(/\.(\d+)$/)[1]}" aria-pressed="false">Caixa de ${+p.emb.match(/\.(\d+)$/)[1]}</button>`:''}`;
  $('#fe-q').value='';$('#fe-c').value=fmtIn(p.custo);$('#fe-cus').checked=false;say($('#fe-msg'),'');entCalc();
  dlgE.showModal();$('#fe-q').focus();
}
function entCalc(){const q=Math.round(Number($('#fe-q').value)||0),t=q*entUn;$('#fe-tot').textContent=q>0?`Vai somar ${t} ${t===1?'unidade':'unidades'}: o estoque passa de ${entP?.estoque??0} para ${(entP?.estoque||0)+t}.`:''}
$('#fe-un').onclick=e=>{const b=e.target.closest('button');if(!b)return;entUn=+b.dataset.u;document.querySelectorAll('#fe-un button').forEach(x=>x.setAttribute('aria-pressed',x===b));entCalc();$('#fe-q').focus()};
$('#fe-q').oninput=entCalc;
$('#fe-c').oninput=()=>{$('#fe-cus').checked=num($('#fe-c').value)>0&&Math.abs(num($('#fe-c').value)-(entP?.custo||0))>0.004};
$('#fe-cancel').onclick=()=>dlgE.close();
$('#fe').onsubmit=async ev=>{
  ev.preventDefault();const p=prods.find(x=>x.id===entP?.id);const q=Math.round(Number($('#fe-q').value)||0);
  if(!p){say($('#fe-msg'),'Produto não encontrado.','e');return}if(q<1){say($('#fe-msg'),'Digite quantas chegaram.','e');$('#fe-q').focus();return}
  const t=q*entUn,upd={estoque:(p.estoque||0)+t};const c=num($('#fe-c').value);if($('#fe-cus').checked&&c>0)upd.custo=c;
  $('#fe-ok').disabled=true;
  const ok=await write(()=>P(p.id).update(upd))&&await write(()=>db.collection('baixas').add({tipo:'entrada',codigo:p.id,nome:p.nome,qtd:t,desc:entUn>1?`+${q}× ${entUn} un.`:`+${t} un.`,criado:Date.now()}));
  $('#fe-ok').disabled=false;
  if(ok){dlgE.close();st.className='msg s';st.textContent=`Entrada feita: +${t} ${t===1?'unidade':'unidades'} de ${p.nome}.`;setTimeout(()=>st.classList.add('hide'),5000)}
};

/* ---------- modo caixa ---------- */
const cx=$('#caixa'),cxIn=$('#cx-in'),cxLast=$('#cx-last');
let cxModo='saida';try{if(localStorage.getItem('cxModo')==='entrada')cxModo='entrada'}catch(e){}
let cxOn=false,cxQ=1,cxLocal={},cxFila=Promise.resolve(),cxAudio=null,cxT0=0,cxTimer=0,cxDigitar=false;
function cxSom(ok){
  try{cxAudio=cxAudio||new (window.AudioContext||window.webkitAudioContext)();if(cxAudio.state==='suspended')cxAudio.resume();
    const tons=ok?[[1950,0,.09]]:[[330,0,.14],[220,.17,.22]];
    tons.forEach(([f,ini,dur])=>{const o=cxAudio.createOscillator(),g=cxAudio.createGain(),t=cxAudio.currentTime+ini;o.type=ok?'square':'sawtooth';o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(ok?.18:.22,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g).connect(cxAudio.destination);o.start(t);o.stop(t+dur+.02)});
  }catch(e){}
  try{navigator.vibrate&&navigator.vibrate(ok?40:[80,60,80])}catch(e){}
}
function cxFoco(){const a=document.activeElement;if(cxOn&&!dlg.open&&a!==cxIn&&!(a&&(a.id==='cx-qn'||a.closest('#cx-last select'))))cxIn.focus({preventScroll:true})}
setInterval(cxFoco,600);
function abrirCaixa(){
  cx.classList.remove('hide');document.body.classList.add('cx-on');cxOn=true;
  try{if(location.hash!=='#caixa')history.replaceState(null,'',location.pathname+location.search+'#caixa')}catch(e){}
  cxSetModo(cxModo);setTimeout(cxFoco,50);
}
function fecharCaixa(){
  cxOn=false;cx.classList.add('hide');document.body.classList.remove('cx-on');cxCamStop();
  try{if(location.hash==='#caixa')history.replaceState(null,'',location.pathname+location.search)}catch(e){}show('painel');
}
function cxIdle(){cxLast.className='cx-last vazio';cxLast.innerHTML=''}
function cxSetQ(q,doCampo){cxQ=q;document.querySelectorAll('#cx-q button').forEach(b=>b.setAttribute('aria-pressed',!doCampo&&+b.dataset.q===q));const n=$('#cx-qn');if(!doCampo){n.value='';n.classList.remove('on')}else n.classList.add('on')}
function cxRender(){
  if(!cxOn)return;const hoje=new Date().toDateString();
  const ent=cxModo==='entrada';const hj=baixas.filter(x=>!x.desfeita&&ehEntrada(x)===ent&&new Date(x.criado).toDateString()===hoje);
  $('#cx-un').textContent=hj.reduce((a,x)=>a+(x.qtd||0),0).toLocaleString('pt-BR');$('#cx-n').textContent=hj.length;
  const l=[...baixas].sort((a,b)=>(b.criado||0)-(a.criado||0)).slice(0,20);
  $('#cx-list').innerHTML=l.length?l.map(x=>{const p=prods.find(y=>y.id===x.codigo);return `<div class="cx-it ${x.desfeita?'des':''}" data-id="${esc(x.id)}"><div class="im">${p&&okId(p.foto)?`<img src="/_blob/${esc(p.foto)}" alt="" loading="lazy">`:''}</div><div class="tx"><div class="nm">${esc(x.nome)}</div><div class="mt">${esc(new Date(x.criado).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}))}${ehEntrada(x)?'<span class="tg">entrada</span>':''}${x.desfeita?' · cancelada':''}</div></div><span class="qq ${ehEntrada(x)?'mais':''}">${ehEntrada(x)?'+':'−'}${esc(x.qtd)}</span>${x.desfeita?'':'<button type="button" class="cn" data-a="cancelar">Cancelar</button>'}</div>`}).join(''):'<p style="color:#8a8178;font-size:14px">Nenhuma leitura ainda.</p>';
}
function cxSetModo(m){cxModo=m;try{localStorage.setItem('cxModo',m)}catch(e){}
  cx.classList.toggle('ent',m==='entrada');document.querySelectorAll('#cx-modo button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));
  $('.cx-tt').textContent=m==='entrada'?'Entrada de estoque':'Modo caixa';cxIn.placeholder=m==='entrada'?'Bipe o produto que chegou…':'Bipe o código de barras…';
  $('#cx-tot-l1').textContent=m==='entrada'?'Entradas hoje':'Unidades hoje';cxIdle();cxRender()}
$('#cx-modo').addEventListener('click',e=>{const b=e.target.closest('button');if(b)cxSetModo(b.dataset.m)});
function cxStatus(t,off){if(!$('#cx-st'))return;const s=$('#cx-st');s.classList.toggle('off',!!off);s.lastElementChild.textContent=t}
function cxErro(titulo,detalhe,extra=''){cxSom(false);cxLast.className='cx-last err';cxLast.innerHTML=`<div class="q">${esc(titulo)}</div>${detalhe?`<div class="rest">${esc(detalhe)}</div>`:''}${extra}`}
function cxLer(bruto){
  let txt=String(bruto||'').trim();if(!txt)return;let q=cxQ;
  const m=txt.match(/^(\d{1,3})\s*[*xX]\s*(.+)$/);if(m){q=+m[1];txt=m[2].trim()}
  cxSetQ(1);
  cxFila=cxFila.then(()=>cxProcessar(txt,q)).catch(()=>{});
}
async function cxProcessar(code,q){
  const p=findProd(code);
  if(!p){lastCode=normEan(code);return cxErro('Código não cadastrado',code,`<div class="hint">Se for um produto seu, escolha qual é. Da próxima vez ele reconhece sozinho.</div><select id="cx-link"><option value="">Escolha o produto</option>${[...prods].sort((a,b)=>a.nome.localeCompare(b.nome)).map(p=>`<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>`)}
  const loc=cxLocal[p.id];const base=loc&&Date.now()-loc.t<10000?Math.min(loc.v,p.estoque??loc.v):(p.estoque||0);
  const entra=cxModo==='entrada';
  if(!entra&&q>base)return cxErro('Sem estoque suficiente',`${p.nome}: há ${base} ${base===1?'unidade':'unidades'}, a leitura pede ${q}.`);
  let ref=null;
  const novo=entra?base+q:base-q;
  const ok=await write(()=>P(p.id).update({estoque:novo}))&&await write(async()=>{ref=await db.collection('baixas').add(entra?{tipo:'entrada',codigo:p.id,nome:p.nome,qtd:q,desc:`+${q} un. (bipado)`,criado:Date.now()}:{codigo:p.id,nome:p.nome,qtd:q,desc:`${q} un. (caixa)`,criado:Date.now()})});
  if(!ok)return cxErro('Não foi possível salvar','Verifique a conexão e leia de novo.');
  cxLocal[p.id]={v:novo,t:Date.now()};
  cxSom(true);
  const rest=novo,low=rest<=(p.minimo??5);
  cxLast.className='cx-last ok';
  cxLast.innerHTML=`<div class="img">${okId(p.foto)?`<img src="/_blob/${esc(p.foto)}" alt="">`:'sem foto'}</div><h2>${esc(p.nome)}</h2><div class="q">${entra?'+':'−'}${esc(q)}</div><div class="rest">${entra?'Agora':'Restam'} <b class="${low?'low':''}">${esc(rest)}</b> em estoque${rest<=0?' · esgotado':low?' · acabando':''}</div>`;
  cxRender();
}
cxIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(cxTimer);const v=cxIn.value;cxIn.value='';cxT0=0;cxLer(v)}else if(e.key==='Escape'){cxIn.value=''}});
cxIn.addEventListener('input',()=>{
  if(!cxT0)cxT0=Date.now();clearTimeout(cxTimer);
  cxTimer=setTimeout(()=>{const v=cxIn.value;if(!cxDigitar&&v.replace(/\D/g,'').length>=8&&Date.now()-cxT0<900){cxIn.value='';cxLer(v)}cxT0=0},150);
});
cx.addEventListener('mousedown',e=>{if(e.target.closest('#cx-q button'))e.preventDefault()});
document.addEventListener('keydown',e=>{
  if(!cxOn||e.target===cxIn||e.target.id==='cx-qn'||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.target.closest&&e.target.closest('#cx-last select'))return;
  if(e.key.length===1||e.key==='Enter'){cxIn.focus({preventScroll:true});if(e.key.length===1){e.preventDefault();cxIn.value+=e.key;cxIn.dispatchEvent(new Event('input'))}else{e.preventDefault();cxIn.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))}}
},true);
cx.addEventListener('pointerdown',()=>{try{cxAudio=cxAudio||new (window.AudioContext||window.webkitAudioContext)();cxAudio.resume()}catch(e){}});
cx.addEventListener('click',e=>{
  const qb=e.target.closest('#cx-q button');if(qb){cxSetQ(+qb.dataset.q)}
  if(!e.target.closest('select,#cx-qn'))setTimeout(cxFoco,0);
});
cxLast.addEventListener('change',async e=>{
  if(e.target.id!=='cx-link')return;const p=prods.find(x=>x.id===e.target.value);if(!p||!lastCode)return;const code=lastCode;
  const upd=p.ean?{eans:[...new Set([...(p.eans||[]),code])].slice(-10)}:{ean:code};
  if(await write(()=>P(p.id).update(upd))){Object.assign(p,upd);cxLer(code)}
});
$('#cx-fechar').onclick=fecharCaixa;
const cxQn=$('#cx-qn');
cxQn.addEventListener('input',()=>{const n=Math.round(Number(cxQn.value));if(n>=1&&n<=999)cxSetQ(n,true);else if(!cxQn.value)cxSetQ(1)});
cxQn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();cxQn.blur();cxIn.focus({preventScroll:true})}});
cxQn.addEventListener('blur',()=>{const n=Math.round(Number(cxQn.value));if(!(n>=1&&n<=999))cxSetQ(1);setTimeout(cxFoco,50)});
cx.addEventListener('error',e=>{const t=e.target;if(t&&t.tagName==='IMG'&&t.closest('.cx-it .im,.cx-last .img'))t.remove()},true);

async function cxCancelar(x){
  if(!x||x.desfeita)return false;const p=prods.find(y=>y.id===x.codigo);
  const loc=cxLocal[x.codigo];const base=loc&&Date.now()-loc.t<10000?loc.v:(p?.estoque||0);
  const nv=Math.max(0,base+(ehEntrada(x)?-(x.qtd||0):(x.qtd||0)));
  const ok=(!p||await write(()=>P(x.codigo).update({estoque:nv})))&&await write(()=>db.collection('baixas').doc(x.id).update({desfeita:true}));
  if(ok){cxLocal[x.codigo]={v:nv,t:Date.now()};x.desfeita=true;cxRender();cxLast.className='cx-last';cxLast.innerHTML=`<h2>Leitura cancelada</h2><div class="rest">${esc(x.qtd)}× ${esc(x.nome)} ${ehEntrada(x)?'saiu do estoque de novo':'voltou para o estoque'}.</div>`}
  return ok;
}
$('#cx-list').addEventListener('click',async e=>{
  const b=e.target.closest('[data-a=cancelar]');if(!b)return;
  if(!b.classList.contains('arm')){b.classList.add('arm');b.textContent='Confirmar';setTimeout(()=>{if(b.isConnected){b.classList.remove('arm');b.textContent='Cancelar'}},4000);return}
  b.disabled=true;await cxCancelar(baixas.find(y=>y.id===b.closest('.cx-it').dataset.id));
});
$('#cx-dig').onclick=()=>{cxDigitar=!cxDigitar;cxIn.setAttribute('inputmode',cxDigitar?'numeric':'none');$('#cx-dig').textContent=cxDigitar?'Leitor':'Digitar';cxIn.placeholder=cxDigitar?'Digite o código e aperte Enter':'Bipe o código de barras…';cxIn.blur();setTimeout(()=>cxIn.focus(),30)};
document.body.insertAdjacentHTML('beforeend','<input type="file" id="cx-file" accept="image/*" capture="environment" class="hide">');
$('#cx-file').onchange=async()=>{const f=$('#cx-file').files[0];$('#cx-file').value='';if(!f)return;cxStatus('Lendo a foto…',true);
  try{const codes=await decodePhoto(f);cxStatus('Pronto para ler');if(!codes.length)return cxErro('Não li nenhum código','Tire a foto mais perto, com o código reto e bem iluminado.');const c=codes.find(c=>findProd(c))||codes[0];cxLer(c)}
  catch(e){cxStatus('Pronto para ler');cxErro('Leitor indisponível','Não consegui carregar o leitor de fotos.')}};
/* câmera contínua (funciona fora do Claude, ex.: Cloudflare) */
let cxStream=null,cxLoop=0,cxUlt={c:'',t:0};
function cxCamStop(){clearTimeout(cxLoop);if(cxStream){cxStream.getTracks().forEach(t=>t.stop());cxStream=null}$('#cx-camb').classList.add('hide')}
$('#cx-camx').onclick=cxCamStop;
$('#cx-cam').onclick=async()=>{
  if(cxStream)return cxCamStop();
  try{cxStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280}},audio:false})}
  catch(e){cxStream=null;if(e&&e.name==='NotAllowedError'&&!/claude/.test(location.hostname)&&window.isSecureContext&&!window.frameElement&&window.top===window)return cxErro('Câmera bloqueada','Permita o uso da câmera no navegador e toque de novo em Ler com a câmera.');$('#cx-file').click();return}
  const v=$('#cx-vid');v.srcObject=cxStream;$('#cx-camb').classList.remove('hide');try{await v.play()}catch(e){}
  let det=null,Z=null,rd=null;
  if('BarcodeDetector' in window){try{det=new BarcodeDetector({formats:['ean_13','ean_8','code_128','upc_a','upc_e','code_39','itf','qr_code']})}catch(e){det=null}}
  if(!det){try{Z=await loadZX();const hints=new Map();hints.set(Z.DecodeHintType.TRY_HARDER,true);hints.set(Z.DecodeHintType.POSSIBLE_FORMATS,[Z.BarcodeFormat.EAN_13,Z.BarcodeFormat.EAN_8,Z.BarcodeFormat.CODE_128,Z.BarcodeFormat.UPC_A,Z.BarcodeFormat.ITF]);rd=new Z.MultiFormatReader();rd.setHints(hints)}catch(e){cxCamStop();return cxErro('Leitor indisponível','Não consegui carregar o leitor da câmera.')}}
  const cv=document.createElement('canvas');
  const passo=async()=>{
    if(!cxStream)return;
    try{
      let txt=null;
      if(det){const r=await det.detect(v);if(r.length)txt=r[0].rawValue}
      else if(v.videoWidth){const w=v.videoWidth,h=v.videoHeight,cw=Math.min(960,w),k=cw/w;cv.width=cw;cv.height=Math.round(h*.5*k);cv.getContext('2d').drawImage(v,0,h*.25,w,h*.5,0,0,cv.width,cv.height);
        try{txt=rd.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv)))).getText()}catch(e){}}
      if(txt&&!(txt===cxUlt.c&&Date.now()-cxUlt.t<2000)){cxUlt={c:txt,t:Date.now()};cxLer(txt)}
      else if(txt)cxUlt.t=Date.now();
    }catch(e){}
    cxLoop=setTimeout(passo,220);
  };
  passo();
};
addEventListener('hashchange',()=>{if(location.hash==='#caixa'&&!cxOn)abrirCaixa();else if(location.hash!=='#caixa'&&cxOn)fecharCaixa()});

/* ---------- taxas e margem ---------- */
function fillCfg(){$('#c-margem').value=fmtIn(cfg.margem*100)||'0';$('#c-imp').value=fmtIn(cfg.imposto*100);$('#c-emb').value=fmtIn(cfg.embalagem);$('#c-cpf').checked=!!cfg.cpfExtra;say($('#c-msg'),'')}
$('#c-save').onclick=async()=>{
  const n={margem:Math.min(.9,Math.max(0,num($('#c-margem').value)/100)),imposto:Math.min(.5,Math.max(0,num($('#c-imp').value)/100)),embalagem:Math.max(0,num($('#c-emb').value)),cpfExtra:$('#c-cpf').checked};
  if(await write(()=>db.doc('config/geral').set(n)))say($('#c-msg'),'Salvo. Preços sugeridos e lucros recalculados.','s');
};

if(location.hash==='#caixa')setTimeout(abrirCaixa,0);
/* ---------- conexão ---------- */
renderAll();
(async()=>{
  const timer=setTimeout(()=>fail('Ainda não consegui carregar seus dados. Verifique a conexão; a página continua tentando.'),10000);
  try{db=await claude.use('db')}catch(e){db=null}
  if(!db){clearTimeout(timer);fail('O armazenamento não está disponível nesta visualização. Entre na sua conta para ver e editar o estoque.');return}
  try{assets=await claude.use('assets')}catch(e){assets=null}
  try{const u=await claude.use('user');if(u){const c=await u.can('data.write');if(c===false)canWrite=false}}catch(e){}
  let gotP=false,gotO=false;
  const done=()=>{if(gotP&&gotO){clearTimeout(timer);st.className='msg i hide';if(!canWrite){st.className='msg i';st.textContent='Você pode ver, mas não editar, este estoque.'}}};
  db.doc('config/geral').onSnapshot(s=>{if(s.exists){const d=s.data();cfg={margem:+d.margem||0,imposto:+d.imposto||0,embalagem:+d.embalagem||0,cpfExtra:!!d.cpfExtra}}renderAll()},()=>{});
  db.collection('produtos').onSnapshot(s=>{prods=s.docs.map(d=>({id:d.id,...d.data()}));if(!s.metadata.fromCache)gotP=true;done();renderAll()},e=>{clearTimeout(timer);fail('Erro ao carregar produtos ('+e.code+').')});
  db.collection('baixas').onSnapshot(s=>{baixas=s.docs.map(d=>({id:d.id,...d.data()}));renderHist();renderKpis();cxRender()},()=>{});
  db.collection('compras').onSnapshot(s=>{compras=s.docs.map(d=>({id:d.id,...d.data()}));renderAll()},()=>{});
  db.collection('pedidos').onSnapshot(s=>{peds=s.docs.map(d=>({id:d.id,...d.data()}));if(!s.metadata.fromCache)gotO=true;done();renderAll()},e=>{clearTimeout(timer);fail('Erro ao carregar pedidos ('+e.code+').')});
})();
}
