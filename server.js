const http=require('http'),fs=require('fs'),crypto=require('crypto'),{WebSocketServer}=require('ws'),passage=require('./passages');
const AUSER=process.env.ADMIN_USER||'Red_Claw',APASS=process.env.ADMIN_PASSWORD||'Redcorerules';
const KEY=crypto.createHash('sha256').update(process.env.SECRET||'botts-dev-secret').digest();
const dig=s=>crypto.createHash('sha256').update(String(s)).digest();
const same=(a,b)=>crypto.timingSafeEqual(dig(a),dig(b));
const isAdmin=(n,p)=>{const a=same(String(n||'').trim().toLowerCase(),AUSER.toLowerCase()),b=same(p||'',APASS);return a&&b};
const enc=t=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',KEY,iv),d=Buffer.concat([c.update(t,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),d]).toString('base64')};
const dec=s=>{try{const b=Buffer.from(s,'base64'),d=crypto.createDecipheriv('aes-256-gcm',KEY,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')}catch{return''}};
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const r1=v=>+(+v).toFixed(1);

const fresh=()=>({seq:1,players:[],heats:[],results:[],used:[],plan:null,round:0,R:[],fin:[],ko:0,podium:null,prelim:null,muted:[],chatOff:false,picks:{},pn:{},reps:[],reps:[],look:null,reg:false,no:1,title:'',past:[]});
let S=fresh(),db,chain=Promise.resolve();
const live={},calls={};let chat=[],cid=1,logs=[];
const RN={8:'Round of 16',4:'Quarterfinals',2:'Semifinals'};
const LV={'Round of 16':1,'Quarterfinals':2,'Semifinals':3,'Battle for Third':3,'Grand Final':4};
const SN=['Preliminary','Round of 16','Quarterfinals','Semifinals','Grand Final'];
const EMOJI=['fire','clap','wow','party','laugh','muscle'];

const P=id=>S.players.find(p=>p.id===id),H=id=>S.heats.find(h=>h.id===id);
const started=h=>h.done>0||!!live[h.id];
const free=h=>!started(h)&&!h.winner&&!h.ph;
const alive=h=>h.players.filter(i=>!h.out.includes(i));
const online=id=>[...wss.clients].some(w=>w.pid===id&&w.readyState===1);
const hn=h=>h.ko?(h.final||h.third?h.name:h.name+' '+h.no):'Heat '+h.no;
const tell=m=>{logs.unshift({t:Date.now(),m});if(logs.length>40)logs.length=40};
const taken=n=>S.players.some(p=>!p.gone&&p.name.toLowerCase()===n.toLowerCase())||n.toLowerCase()===AUSER.toLowerCase();
const qualN=c=>c>=16?16:c>=8?8:c>=4?4:0;
const status=h=>h.ph?'tbd':h.winner||(!h.ko&&(h.done>=3||(h.players.length&&!alive(h).length)))?'done':live[h.id]?'live':calls[h.id]?'called':h.done>0?'between':h.post?'postponed':h.at?'scheduled':'unset';

/* ---------- storage ---------- */
function save(){chain=chain.then(()=>db&&db.query('UPDATE botts SET d=$1 WHERE id=1',[JSON.stringify(S)])).catch(e=>console.error('save',e.message))}
async function init(){
 if(!process.env.DATABASE_URL){console.log('No DATABASE_URL: running in memory only');return}
 const {Pool}=require('pg');db=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},max:3,keepAlive:true,connectionTimeoutMillis:8000,query_timeout:8000});
 db.on('error',e=>console.error('db',e.message));
 await db.query('CREATE TABLE IF NOT EXISTS botts_rep(id text primary key,d text)');
 await db.query('CREATE TABLE IF NOT EXISTS botts(id int primary key,d jsonb)');
 const r=await db.query('SELECT d FROM botts WHERE id=1');
 if(r.rows[0])S=Object.assign(fresh(),r.rows[0].d);else await db.query('INSERT INTO botts VALUES(1,$1)',[JSON.stringify(S)]);
}

/* ---------- replays: keystroke log, deflated (about 1 KB per racer or less) ---------- */
const zlib=require('zlib'),mem={};
function keep(L,rows){
 const h=L.h,id=h.id+'.'+h.done;
 const d={id,title:hn(h),race:h.done+1,text:L.text,r:Object.entries(L.r).map(([k,x])=>{const q=rows.find(r=>r.id===+k);return{name:P(+k).name,ev:x.ev,place:q?rows.indexOf(q)+1:0,out:h.out.includes(+k)}})};
 const z=zlib.deflateSync(JSON.stringify(d)).toString('base64');
 S.reps.push({id,h:h.id,race:d.race,title:d.title});
 if(!db)mem[id]=z;else chain=chain.then(()=>db.query('INSERT INTO botts_rep VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET d=$2',[id,z])).catch(e=>{mem[id]=z;console.error('replay',e.message)});
}
async function replay(w,id){
 try{await chain;let z=mem[id];
  if(!z&&db)z=(await db.query('SELECT d FROM botts_rep WHERE id=$1',[String(id)])).rows[0]?.d;
  if(!z||!S.reps.some(r=>r.id===id))return send(w,{t:'note',m:'That replay is not available.'});
  send(w,{t:'replay',d:JSON.parse(zlib.inflateSync(Buffer.from(z,'base64')))});
 }catch(e){console.error('replay',e.message);send(w,{t:'note',m:'Could not load the replay. Try again.'})}
}

/* ---------- standings & stats ---------- */
function standings(){
 return S.players.filter(p=>!p.dq).map(p=>{const r=S.results.filter(x=>x.p===p.id),av=k=>r.length?r.reduce((s,x)=>s+x[k],0)/r.length:0;
  return{id:p.id,name:p.name,races:r.length,wpm:r1(av('wpm')),acc:r1(av('acc')),score:r1(av('score')),raw:av('score')}})
 .sort((a,b)=>b.raw-a.raw||a.name.localeCompare(b.name)).map(({raw,...x})=>x);
}
const score=i=>standings().find(x=>x.id===i)?.score||0;

function history(id){
 const o=[],nm=i=>P(i)?.name||'?';
 S.heats.filter(h=>!h.ko).forEach(h=>S.results.filter(x=>x.h===h.id&&x.p===id).forEach(x=>o.push({k:hn(h)+' · race '+(x.race+1),v:x.f?'Forfeit':r1(x.wpm)+' WPM · '+r1(x.acc)+'% · '+r1(x.score)})));
 S.heats.filter(h=>h.ko&&!h.ph&&h.players.includes(id)).sort((a,b)=>a.round-b.round).forEach(h=>{
  const opp=h.players.filter(i=>i!==id).map(nm).join(' & ');let v;
  if(h.final)v=(h.pts[id]||0)+' pts'+(S.podium?' · '+(['Champion','Runner-up','Third place'][S.podium.indexOf(id)]||''):'');
  else if(!h.winner)v='In progress';
  else v=(h.winner===id?'Won ':'Lost ')+(h.wins[id]||0)+'–'+(h.wins[h.players.find(i=>i!==id)]||0)+(h.out.includes(id)?' (forfeit)':'');
  o.push({k:hn(h)+(opp?' vs '+opp:''),v})});
 return o;
}

function stats(){
 const R=S.results.filter(x=>!x.f),nm=i=>P(i)?.name||'?';
 const best=(k,ok)=>{let b;for(const x of R)if((!ok||ok(x))&&(!b||x[k]>b[k]))b=x;if(!b)return null;const h=H(b.h);return{name:nm(b.p),v:r1(b[k]),where:h?hn(h)+' · race '+(b.race+1):''}};
 let close=null;const grp={};
 for(const x of R)if(x.ko&&x.t!=null)(grp[x.h+'.'+x.race]=grp[x.h+'.'+x.race]||[]).push(x);
 for(const g of Object.values(grp)){if(g.length<2)continue;g.sort((a,b)=>a.t-b.t);const d=g[1].t-g[0].t;
  if(!close||d<close.d)close={d,a:nm(g[0].p),b:nm(g[1].p),v:(d/1000).toFixed(2)+' s',where:hn(H(g[0].h))+' · race '+(g[0].race+1)}}
 let up=null;
 if(S.prelim)for(const h of S.heats){
  if(!h.ko||h.ph||!h.winner||h.final||h.players.length!==2)continue;
  const l=h.players.find(i=>i!==h.winner);if(h.out.includes(l))continue;
  const g=S.prelim[h.winner]-S.prelim[l];
  if(g>0&&(!up||g>up.g))up={g,w:nm(h.winner),l:nm(l),where:hn(h),sw:S.prelim[h.winner],sl:S.prelim[l]}}
 const st=Object.fromEntries(standings().map(x=>[x.id,x]));
 const players=S.players.filter(p=>!p.dq).map(p=>{
  const r=R.filter(x=>x.p===p.id),stage=Math.max(0,...S.heats.filter(h=>h.ko&&!h.ph&&h.players.includes(p.id)).map(h=>LV[h.name]||0)),s=st[p.id]||{};
  return{id:p.id,name:p.name,races:r.length,best:r1(Math.max(0,...r.map(x=>x.wpm))),wpm:s.wpm||0,acc:s.acc||0,score:s.score||0,lv:stage,stage:SN[stage],
   wins:S.heats.filter(h=>h.ko&&!h.final&&h.winner===p.id).length,hist:history(p.id)}});
 const pi=id=>S.podium?S.podium.indexOf(id):-1;
 players.sort((a,b)=>{const x=pi(a.id)>=0?pi(a.id):9,y=pi(b.id)>=0?pi(b.id):9;return x-y||b.lv-a.lv||b.score-a.score});
 players.forEach((p,i)=>p.place=i+1);
 return{races:new Set(R.map(x=>x.h+'.'+x.race)).size,words:Math.round(R.reduce((s,x)=>s+(x.chars||0),0)/5),typists:players.length,
  fastest:best('wpm'),accurate:best('acc',x=>x.wpm>=10),top:best('score'),close,up,players};
}

/* ---------- planning & scheduling ---------- */
function koSlots(n){
 S.heats=S.heats.filter(h=>!(h.ko&&h.ph));S.R=[];
 let m=n/2,r=1;
 while(m>=1){S.R.push(m);
  for(let i=0;i<m;i++)S.heats.push({id:S.seq++,ko:1,ph:1,round:r,no:i+1,name:m===1?'Grand Final':RN[m],final:m===1?1:0,done:0,out:[],players:[],wins:{},pts:{},winner:0,at:0});
  m/=2;r++}
}
function schedule(start,gap){
 let t=start;const ms=gap*60000;
 const groups=S.heats.filter(h=>!h.ko).sort((a,b)=>a.no-b.no).map(h=>[h]);
 const rounds=[...new Set(S.heats.filter(h=>h.ko&&!h.third).map(h=>h.round))].sort((a,b)=>a-b);
 for(const r of rounds){
  const L=S.heats.filter(h=>h.ko&&!h.third&&h.round===r).sort((a,b)=>a.no-b.no),c=L.length>2?2:1;
  for(let i=0;i<L.length;i+=c)groups.push(L.slice(i,i+c))}
 for(const g of groups){const f=g.filter(h=>free(h)||h.ph);if(!f.length)continue;f.forEach(h=>{h.at=t;h.post=0});t+=ms}
}
function plan(m){
 if(S.plan)return 'A plan already exists. Cancel it first.';
 const ids=S.players.filter(p=>!p.dq).map(p=>p.id),n=qualN(ids.length);
 if(!n)return 'At least 4 players are needed.';
 const mode=m.mode==='manual'?'manual':'auto',gap=Math.min(120,Math.max(1,+m.gap||10)),start=+m.start||0;
 if(mode==='auto'&&!start)return 'Choose a start time for automatic scheduling.';
 shuffle(ids);const nh=Math.ceil(ids.length/8);
 for(let i=0;i<nh;i++)S.heats.push({id:S.seq++,no:i+1,name:'Heat',done:0,out:[],players:ids.filter((_,k)=>k%nh===i),at:0});
 koSlots(n);S.reg=false;S.plan={mode,start,gap,n};S.ko=0;S.round=0;S.podium=null;S.prelim=null;S.fin=[];
 if(mode==='auto')schedule(start,gap);
 tell('Tournament planned: '+ids.length+' players, '+nh+' heat'+(nh>1?'s':'')+', knockouts from the '+(RN[n/2]||'')+' ('+mode+' schedule)');
}
function cancel(quiet){
 for(const id of Object.keys(live)){room(+id,{t:'over',heat:+id,res:[],cancel:1});delete live[id]}
 for(const k of Object.keys(calls))delete calls[k];
 S.heats=[];S.results=[];S.reps=[];for(const k in mem)delete mem[k];if(db)chain=chain.then(()=>db.query('DELETE FROM botts_rep')).catch(e=>console.error(e.message));S.picks={};S.pn={};S.plan=null;S.ko=0;S.round=0;S.R=[];S.fin=[];S.podium=null;S.prelim=null;
 S.players=S.players.filter(p=>!p.gone);delete S.crowned;
 chat=[];all({t:'chatlog',log:[]});if(!quiet)tell('Plan cancelled. All heats, results and the bracket were erased. Players kept.');
}

/* ---------- knockouts ---------- */
function fill(h,players,x){Object.assign(h,{players,ph:0,done:0,wins:{},pts:{},winner:0,out:players.filter(i=>P(i).dq)},x)}
function pots(ids,r){
 S.round=r;ids=[...ids].sort((a,b)=>score(b)-score(a));
 const n=ids.length/2,B=shuffle(ids.slice(n)),ms=S.heats.filter(h=>h.ko&&!h.third&&h.round===r).sort((a,b)=>a.no-b.no);
 ids.slice(0,n).forEach((a,i)=>fill(ms[i],[a,B[i]],{pot:{[a]:'A',[B[i]]:'B'}}));
 ms.forEach(h=>{if(h.out.length&&!h.winner)settle(h)});
}
function final(ids){
 S.round=S.R.length;const f=S.heats.find(h=>h.final);fill(f,ids,{});
 if(f.out.length&&alive(f).length<2)settle(f);
}
function third(ids){
 const last=S.R.length,f=S.heats.find(h=>h.final);S.round=last-.5;
 const t={id:S.seq++,ko:1,third:1,round:last-.5,no:1,name:'Battle for Third',done:0,out:ids.filter(i=>P(i).dq),players:ids,wins:{},pts:{},winner:0,at:f.at||0};
 S.heats.push(t);
 if(S.plan&&S.plan.mode==='auto'&&f.at)f.at+=S.plan.gap*60000;
 if(t.out.length)settle(t);
}
function advance(){
 const last=S.R.length,cur=S.heats.filter(h=>h.ko&&h.round===S.round&&!h.ph);
 if(!cur.length||cur.some(h=>!h.winner)||S.round===last)return;
 const W=cur.map(h=>h.winner);
 if(S.round===last-.5)return final([...S.fin,W[0]]);
 if(S.round<last-1)return pots(W,S.round+1);
 const lose=cur.map(h=>{
  const id=h.players.find(i=>i!==h.winner),r=S.results.filter(x=>x.h===h.id&&x.p===id);
  return{id,out:h.out.includes(id),s:r1(r.reduce((t,x)=>t+x.score,0)/(r.length||1))}}).filter(x=>!x.out).sort((a,b)=>b.s-a.s);
 if(lose.length===2&&lose[0].s===lose[1].s){S.fin=W;third(lose.map(x=>x.id))}
 else final(lose.length?[...W,lose[0].id]:W);
}
function settle(h,order){
 if(!h.ko||h.winner)return;
 const a=alive(h);
 if(h.final){
  order?.forEach((id,i)=>h.pts[id]=(h.pts[id]||0)+3-i);
  if(h.done<3&&a.length>1)return;
  S.podium=[...h.players].sort((x,y)=>h.out.includes(x)-h.out.includes(y)||(h.pts[y]||0)-(h.pts[x]||0)||score(y)-score(x));
  h.winner=S.podium[0];crowned();
 }else{
  const w=order?.[0];
  if(w&&(h.wins[w]=(h.wins[w]||0)+1)>=2)h.winner=w;
  if(a.length<2)h.winner=h.winner||a[0]||h.players[0];
 }
 if(h.winner)advance();
}
function crowned(){S.crowned=Date.now();tell('Champion crowned: '+P(S.podium[0]).name);setTimeout(()=>all({t:'show'}),5000)}
function endPrelim(){
 const pre=S.heats.filter(h=>!h.ko);
 if(!S.plan||S.ko)return 'The preliminary is not running.';
 if(!pre.every(h=>h.done>=3||!alive(h).length))return 'Every heat must finish all 3 races first.';
 const q=standings(),n=qualN(S.players.filter(p=>!p.dq).length);
 if(!n)return 'At least 4 players are needed.';
 if(n!==S.plan.n){S.plan.n=n;koSlots(n);if(S.plan.mode==='auto')schedule(Date.now()+S.plan.gap*60000,S.plan.gap)}
 S.prelim={};q.forEach((x,i)=>S.prelim[x.id]=i+1);S.ko=1;
 pots(q.slice(0,n).map(x=>x.id),1);
 tell('Preliminary ended. Top '+n+' qualify for the '+RN[n/2]);
}

/* ---------- registration ---------- */
function add(name,pw){
 name=String(name||'').trim();
 if(!/^[\w ]{2,16}$/.test(name))return 'Use 2 to 16 letters, numbers or underscores.';
 if(S.plan)return 'A plan exists. Cancel the plan before adding players.';
 if(taken(name))return 'That name is already taken.';
 const key=String(pw||'').trim().slice(0,40)||crypto.randomBytes(4).toString('hex');
 S.players.push({id:S.seq++,name,pw:enc(key)});tell(name+' registered');save();
}

/* ---------- players and tournaments ---------- */
const low=s=>String(s).toLowerCase();
function kick(p,why){wss.clients.forEach(w=>{if(w.pid!==p.id)return;send(w,{t:'authfail'});send(w,{t:'note',m:why});w.role='';w.pid=0})}
function disqualify(p){p.dq=true;S.heats.slice().forEach(x=>{if(x.players.includes(p.id)&&!x.out.includes(p.id)){x.out.push(p.id);if(!live[x.id])settle(x)}})}
// A player who is already in heats or results is hidden rather than removed, so the bracket stays intact.
function remove(p){
 const inUse=S.heats.some(h=>h.players.includes(p.id))||S.results.some(r=>r.p===p.id);
 if(inUse){p.gone=true;disqualify(p)}else S.players=S.players.filter(x=>x!==p);
 for(const pk of Object.values(S.picks))delete pk['p'+p.id];
 kick(p,'Your account was deleted by the host.');tell(p.name+' deleted');
}
function rename(p,name){
 name=String(name||'').trim();
 if(!/^[\w ]{2,16}$/.test(name))return 'Use 2 to 16 letters, numbers or underscores.';
 if(name===p.name)return;
 if(low(name)!==low(p.name)&&taken(name))return 'That name is already taken.';
 const old=p.name,swap=n=>low(n)===low(old)?name:n;
 p.name=name;
 for(const t of S.past){t.champion=t.champion&&swap(t.champion);t.players.forEach(x=>x.name=swap(x.name))}
 S.muted=S.muted.map(n=>n===low(old)?low(name):n);
 wss.clients.forEach(w=>w.pid===p.id&&send(w,{t:'renamed',name}));
 tell(old+' renamed to '+name);
}
function pastPlayers(){
 const m=new Map();
 for(const t of S.past)for(const x of t.players){const k=low(x.name);m.set(k,{name:x.name,pw:x.pw,from:[...(m.get(k)?.from||[]),t.name]})}
 return m;
}
function addPast(names){
 if(S.plan)return 'A plan exists. Cancel the plan before adding players.';
 const m=pastPlayers();let n=0;
 for(const name of Array.isArray(names)?names:[]){
  const x=m.get(low(name));if(!x||taken(x.name))continue;
  S.players.push({id:S.seq++,name:x.name,pw:x.pw});n++}
 if(n)tell(n+' previous player'+(n>1?'s':'')+' added');
}
function newTournament(m){
 if(S.plan&&!S.podium)return 'The current tournament is not finished. Finish it or cancel the plan first.';
 const roster=S.players.filter(p=>!p.gone).map(p=>({name:p.name,pw:p.pw}));
 if(roster.length){S.past.push({no:S.no,name:S.title||'Tournament '+S.no,at:Date.now(),champion:S.podium?P(S.podium[0]).name:'',players:roster});S.no++}
 S.players.forEach(p=>kick(p,'A new tournament has started. Log in again once you have been added.'));
 cancel(true);S.players=[];S.reg=false;
 S.title=String(m.name||'').replace(/\s+/g,' ').trim().slice(0,40);
 tell('New tournament created: '+(S.title||'Tournament '+S.no));
 addPast(m.players);
}

/* ---------- races ---------- */
function start(h){
 if(!h||h.ph||live[h.id]||h.winner||(!h.ko&&h.done>=3)||alive(h).length<1)return 'This match cannot be started.';
 const cap=h.ko&&!h.final&&!h.third&&S.heats.filter(x=>x.ko&&x.round===h.round).length>2?2:1,other=Object.keys(live).map(id=>H(+id));
 if(other.length>=cap||other.some(x=>!!x.ko!==!!h.ko||x.round!==h.round))return 'Another match is live. Wait for it to finish.';
 const c=calls[h.id];
 if(!c||alive(h).some(i=>!c.ready[i]||!online(i)))return 'Every player must be called, online and Ready first.';
 delete calls[h.id];h.post=0;
 const L={h,text:passage(S.used,40),at:Date.now()+3000,r:{}};
 for(const id of alive(h))L.r[id]={v:'',ev:[],last:L.at,pos:0,keys:0,bad:0,end:0,gone:0};
 live[h.id]=L;tell(hn(h)+' started');save();room(h.id,snap(L));sync();
}
function snap(L,pid){
 const h=L.h,now=Date.now();
 return{t:'race',heat:h.id,title:hn(h),stage:h.ko?h.name:'Preliminary',final:!!h.final,race:h.done+1,text:L.text,wait:L.at-now,
  r:Object.entries(L.r).map(([id,x])=>({id:+id,name:P(+id).name,pos:x.pos,done:!!x.end,away:x.gone?Math.max(0,Math.ceil((x.gone-now)/1000)):0,out:h.out.includes(+id),pts:(h.pts||{})[id]||0})),
  ...(pid&&L.r[pid]?{mine:L.r[pid].v}:{})};
}
function type(w,v){
 const L=Object.values(live).find(L=>L.r[w.pid]),x=L?.r[w.pid],now=Date.now();
 if(!x||x.end||L.h.out.includes(w.pid)||now<L.at||typeof v!=='string'||v.length>L.text.length)return;
 let c=0;while(c<v.length&&v[c]===x.v[c])c++;
 let pos=0;while(pos<v.length&&v[pos]===L.text[pos])pos++;
 if(v.length-c>20||pos>(now-L.at)/1000*20+8)return send(w,{t:'reset',v:x.v});
 for(let i=c;i<v.length;i++){x.keys++;if(v[i]!==L.text[i])x.bad++}
 x.ev.push(now-x.last,x.v.length-c,v.slice(c));x.last=now;
 x.v=v;x.pos=pos;if(v===L.text)x.end=now;
}
function finish(L){
 const h=L.h,rows=[];
 for(const[k,x]of Object.entries(L.r)){
  const id=+k;if(h.out.includes(id))continue;
  const el=Math.max(1000,(x.end||Date.now())-L.at),wpm=x.pos/5/(el/60000),acc=x.keys?100*(x.keys-x.bad)/x.keys:0;
  rows.push({id,pos:x.pos,end:x.end,wpm,acc,score:wpm*acc/100,t:x.end?x.end-L.at:null})}
 rows.sort((a,b)=>(a.end||Infinity)-(b.end||Infinity)||b.pos-a.pos);
 rows.forEach(r=>S.results.push({p:r.id,h:h.id,race:h.done,wpm:r.wpm,acc:r.acc,score:r.score,ko:h.ko?1:0,chars:r.pos,t:r.t}));
 for(const id of h.out)S.results.push({p:id,h:h.id,race:h.done,wpm:0,acc:0,score:0,ko:h.ko?1:0,chars:0,t:null,f:1});
 if(h.ko&&LV[h.name]>=3)try{keep(L,rows)}catch(e){console.error('replay',e.message)}
 h.done++;delete live[h.id];
 settle(h,rows.map(r=>r.id));
 save();
 room(h.id,{t:'over',heat:h.id,title:hn(h),final:!!h.final,done:h.done,
  res:rows.map((r,i)=>({id:r.id,name:P(r.id).name,place:i+1,wpm:r1(r.wpm),acc:r1(r.acc),score:r1(r.score),fin:!!r.end,pts:(h.pts||{})[r.id]||0})),
  end:!!h.winner||(!h.ko&&h.done>=3)});
 sync();
}
setInterval(()=>{
 const now=Date.now();
 for(const L of Object.values(live))try{
  const h=L.h;
  for(const[k,x]of Object.entries(L.r)){
   const id=+k;if(x.end||h.out.includes(id))continue;
   if(online(id))x.gone=0;
   else if(!x.gone)x.gone=now+20000;
   else if(now>x.gone){h.out.push(id);x.gone=0;const msg=P(id).name+' forfeits the match';room(h.id,{t:'note',m:msg,big:1});tell(msg);save();sync()}}
  room(h.id,snap(L));
  const left=Object.entries(L.r).filter(([k])=>!h.out.includes(+k)),ended=left.filter(([,x])=>x.end).length;
  if((h.ko&&left.length<2)||(now>L.at&&(now-L.at>150000||ended>=(h.final?Math.min(2,left.length):h.ko?1:left.length))))finish(L);
 }catch(e){console.error('race',e)}
},250);

/* ---------- chat ---------- */
const racingFinalist=w=>!!w.pid&&Object.values(live).some(L=>L.h.final&&L.r[w.pid]);
const chatOpen=()=>S.heats.some(h=>h.final&&!h.ph);
function chatTo(o){wss.clients.forEach(w=>w.role&&!racingFinalist(w)&&send(w,o))}
function chatName(w){return w.role==='admin'?AUSER:w.role==='player'?P(w.pid)?.name:w.name}
function say(w,m){
 if(!w.role)return;
 const adm=w.role==='admin';
 if(!adm&&(!chatOpen()||S.chatOff))return 'Chat is closed.';
 if(!adm&&racingFinalist(w))return 'You are racing.';
 const name=chatName(w);if(!name)return;
 if(!adm&&S.muted.includes(name.toLowerCase()))return 'You have been muted.';
 const now=Date.now();if(now-(w.last||0)<(m.t==='react'?400:1500))return m.t==='react'?undefined:'Slow down a little.';w.last=now;
 if(m.t==='react'){if(EMOJI.includes(m.e))chatTo({t:'react',e:m.e});return}
 const text=String(m.m||'').replace(/\s+/g,' ').trim().slice(0,200);if(!text)return;
 const msg={id:cid++,n:name,r:w.role,m:text,at:now};chat.push(msg);if(chat.length>100)chat.shift();chatTo({t:'chat',m:msg});
}

/* ---------- typing screen look (default for everyone, set by admin) ---------- */
const LOOK_ENUM={cursor:['underline','line','block','box'],font:['sans','mono','serif'],width:['full','wide','narrow'],okStyle:['color','bright','fade'],errStyle:['bg','text','under'],progress:['slider','cars']};
const LOOK_NUM={glide:[0,180],size:[0,48],lh:[1.3,2.4],ls:[0,.12],lines:[2,6]};
function cleanLook(o){
 if(!o||typeof o!=='object')return null;
 const r={};
 for(const[k,v]of Object.entries(LOOK_ENUM))if(v.includes(o[k]))r[k]=o[k];
 for(const[k,[a,b]]of Object.entries(LOOK_NUM)){const n=+o[k];if(Number.isFinite(n)){let x=Math.min(b,Math.max(a,n));if(k==='glide'||k==='size'||k==='lines')x=Math.round(x);else x=Math.round(x*100)/100;r[k]=x}}
 if(typeof o.blink==='boolean')r.blink=o.blink;
 if(typeof o.accent==='string'&&/^#[0-9a-f]{6}$/i.test(o.accent))r.accent=o.accent.toLowerCase();
 return Object.keys(r).length?r:null;
}

/* ---------- predictions ---------- */
const vkey=w=>w.role==='player'&&w.pid?'p'+w.pid:w.role==='guest'&&w.name?'g:'+w.name.toLowerCase():'';
const canPick=h=>!!h.ko&&!h.ph&&h.players.length>=2&&!h.winner&&!started(h)&&!calls[h.id]&&alive(h).length>=2;
const worth=h=>LV[h.name]||1;
function pickCounts(h){
 const c={};let n=0;
 for(const pid of Object.values(S.picks[h.id]||{}))if(alive(h).includes(pid)||h.players.includes(pid)){c[pid]=(c[pid]||0)+1;n++}
 return{n,c};
}
function predictors(){
 const T={};
 for(const h of S.heats){
  const pk=S.picks[h.id];if(!h.ko||!h.winner||!pk)continue;
  for(const[k,pid]of Object.entries(pk)){
   if(!h.players.includes(pid))continue;
   const t=T[k]||(T[k]={k,n:0,r:0,pts:0});t.n++;
   if(pid===h.winner){t.r++;t.pts+=worth(h)}}}
 return Object.values(T).map(t=>({name:t.k[0]==='p'?P(+t.k.slice(1))?.name:S.pn[t.k],player:t.k[0]==='p'?+t.k.slice(1):0,right:t.r,total:t.n,pts:t.pts}))
  .filter(x=>x.name).sort((a,b)=>b.pts-a.pts||b.right-a.right||a.total-b.total||a.name.localeCompare(b.name)).slice(0,50);
}
function makePick(w,m){
 const k=vkey(w),h=H(+m.heat),pid=+m.player||0;
 if(!k)return 'Log in or join as a guest to make predictions.';
 if(!h||!canPick(h))return 'Predictions for this match are closed.';
 if(w.pid&&h.players.includes(w.pid))return 'You cannot predict your own match.';
 const pk=S.picks[h.id]=S.picks[h.id]||{};
 if(!pid){delete pk[k];save();return;}
 if(!alive(h).includes(pid))return 'Pick one of the players in this match.';
 pk[k]=pid;if(w.role==='guest')S.pn[k]=w.name;save();
}

/* ---------- views ---------- */
const hv=h=>({id:h.id,stage:h.ko?h.name:'Preliminary',no:h.no,title:hn(h),ko:h.ko?1:0,round:h.round||0,ph:!!h.ph,final:!!h.final,third:!!h.third,at:h.at||0,post:!!h.post,
 status:status(h),done:h.done,wins:h.wins||{},pts:h.pts||{},pot:h.pot||{},winner:h.winner||0,live:!!live[h.id],call:!!calls[h.id],
 edit:free(h)&&(!h.ko||h.name==='Round of 16'),pk:h.ko&&!h.ph&&h.players.length>=2?Object.assign({open:canPick(h),pts:worth(h)},pickCounts(h)):null,
 players:h.players.map(id=>({id,name:P(id)?.name||'?',out:h.out.includes(id),rdy:!!calls[h.id]?.ready[id],on:online(id)}))});
function base(){
 const st=stats(),pod=S.podium?.map(i=>P(i).name);
 return{t:'state',now:Date.now(),ko:S.ko,plan:S.plan,qual:qualN(S.players.filter(p=>!p.dq).length),
  chat:chatOpen()&&!S.chatOff,chatOff:!!S.chatOff,podium:pod,champ:pod&&st.players.find(x=>x.name===pod[0]),
  standings:standings(),stats:st,heats:S.heats.map(hv),emoji:EMOJI,reps:S.reps,pred:predictors(),look:S.look||null,reg:!!S.reg&&!S.plan,
  title:S.title||'Tournament '+S.no,king:S.podium?'':[...S.past].reverse().find(t=>t.champion)?.champion||''};
}
function extra(w){
 const x={role:w.role||'',me:w.pid||0,name:chatName(w)||''};
 if(w.pid){x.mine=S.results.filter(r=>r.p===w.pid).map(r=>({k:hn(H(r.h))+' · race '+(r.race+1),wpm:r1(r.wpm),acc:r1(r.acc),score:r1(r.score),f:!!r.f}));if(S.prelim)x.seed=S.prelim[w.pid]||0}
 {const k=vkey(w);if(k){x.picks={};for(const[hid,pk]of Object.entries(S.picks))if(pk[k])x.picks[hid]=pk[k]}}
 if(w.role==='admin'){x.users=S.players.filter(p=>!p.gone).map(p=>({id:p.id,name:p.name,pw:dec(p.pw),dq:!!p.dq}));x.past=[...pastPlayers().values()].map(({name,from})=>({name,from}));x.logs=logs;x.muted=S.muted}
 return x;
}
function send(w,o){if(w.readyState===1)w.send(typeof o==='string'?o:JSON.stringify(o))}
const all=o=>wss.clients.forEach(w=>(w.mob||w.role==='admin')&&send(w,o));
function sync(){
 const b=JSON.stringify(base()).slice(0,-1);
 wss.clients.forEach(w=>{if(w.readyState!==1||(!w.mob&&w.role!=='admin'))return;const xs=JSON.stringify(extra(w));w.send(b+(xs.length>2?','+xs.slice(1):'}'))});
}
const room=(hid,o)=>wss.clients.forEach(w=>(w.heat===hid||(w.pid&&H(hid)?.players.includes(w.pid)))&&send(w,o));

/* ---------- editing ---------- */
function edit(m){
 const p=P(+m.id),from=S.heats.find(h=>h.players.includes(+m.id)&&free(h)&&!h.out.includes(+m.id));
 if(!p||!from)return 'That player cannot be moved right now.';
 if(from.ko&&from.name!=='Round of 16')return 'Only the preliminary and the Round of 16 can be edited.';
 const[k,v]=String(m.to||'').split(':');
 if(k==='swap'){
  const q=P(+v),to=S.heats.find(h=>h!==from&&h.players.includes(+v)&&free(h)&&!h.out.includes(+v));
  if(!q||!to||!!to.ko!==!!from.ko)return 'Cannot swap with that player.';
  if(from.ko){
   if(to.name!=='Round of 16'||from.pot?.[p.id]!==to.pot?.[q.id])return 'Only players from the same pot can be swapped.';
   const pp=from.pot[p.id],pq=to.pot[q.id];delete from.pot[p.id];delete to.pot[q.id];from.pot[q.id]=pq;to.pot[p.id]=pp}
  from.players=from.players.map(i=>i===p.id?q.id:i);to.players=to.players.map(i=>i===q.id?p.id:i);
  delete calls[from.id];delete calls[to.id];tell(p.name+' and '+q.name+' swapped places');
 }else if(k==='move'&&!from.ko){
  const to=H(+v);
  if(!to||to===from||to.ko||!free(to)||to.players.length>=8)return 'Cannot move to that heat.';
  from.players=from.players.filter(i=>i!==p.id);to.players.push(p.id);delete calls[from.id];delete calls[to.id];
  tell(p.name+' moved from '+hn(from)+' to '+hn(to));
  if(!from.players.length){S.heats=S.heats.filter(h=>h!==from);S.heats.filter(h=>!h.ko).sort((a,b)=>a.no-b.no).forEach((h,i)=>h.no=i+1)}
 }else return 'Unknown edit.';
}

/* ---------- admin ---------- */
function admin(m){
 const h=H(+m.heat),p=P(+m.id);let err;
 switch(m.a){
  case'add':return add(m.name,m.pw);
  case'reset':if(p){p.pw=enc(crypto.randomBytes(4).toString('hex'));tell('Password reset for '+p.name)}break;
  case'dq':if(p&&!p.dq){disqualify(p);tell(p.name+' disqualified')}break;
  case'del':if(p&&!p.gone)remove(p);break;
  case'rename':if(p&&!p.gone)err=rename(p,m.name);break;
  case'newt':err=newTournament(m);break;
  case'addpast':err=addPast(m.players);break;
  case'plan':err=plan(m);break;
  case'cancel':cancel();break;
  case'schedule':{const st=+m.start,gap=Math.min(120,Math.max(1,+m.gap||10));
   if(!S.plan)err='There is no plan yet.';else if(!st)err='Choose a start time.';
   else{S.plan.mode='auto';S.plan.start=st;S.plan.gap=gap;schedule(st,gap);tell('Matches not yet started were rescheduled automatically')}break}
  case'time':case'postpone':
   if(!h||!(free(h)||h.ph))err='This match can no longer be rescheduled.';
   else if(!+m.at)err='Choose a date and time.';
   else{h.at=+m.at;h.post=m.a==='postpone'?1:0;delete calls[h.id];tell(hn(h)+(h.post?' postponed':' scheduled')+' to '+new Date(h.at).toUTCString().slice(5,22)+' UTC')}
   break;
  case'call':
   if(!h||h.ph||live[h.id]||h.winner||(!h.ko&&h.done>=3)||!alive(h).length)err='This match cannot be called now.';
   else{calls[h.id]={ready:{}};tell('Players called for '+hn(h))}
   break;
  case'start':return start(h);
  case'restart':if(h&&live[h.id]){room(h.id,{t:'over',heat:h.id,res:[],cancel:1});delete live[h.id];delete calls[h.id];tell(hn(h)+' race restarted: the unfinished race was discarded')}break;
  case'wo':if(h&&p&&h.players.includes(p.id)&&!h.out.includes(p.id)){h.out.push(p.id);delete calls[h.id];tell(p.name+' forfeits '+hn(h));if(!live[h.id])settle(h)}break;
  case'walkover':
   if(h&&p&&h.ko&&!h.final&&!h.winner&&h.players.includes(p.id)&&!h.out.includes(p.id)){
    h.players.forEach(i=>{if(i!==p.id&&!h.out.includes(i))h.out.push(i)});
    if(live[h.id]){room(h.id,{t:'over',heat:h.id,res:[],cancel:1});delete live[h.id]}
    delete calls[h.id];tell('Walkover in '+hn(h)+': '+p.name+' goes through');settle(h)}
   break;
  case'edit':err=edit(m);break;
  case'end':err=endPrelim();break;
  case'reg':if(m.on&&S.plan){err='Cancel the plan before opening registration.';break}S.reg=!!m.on;tell(S.reg?'Registration opened':'Registration closed');break;
  case'look':S.look=cleanLook(m.look);tell(S.look?'Typing screen default updated':'Typing screen default removed');break;
  case'intro':{
   const f=S.heats.find(x=>x.final&&!x.ph);
   if(!f){err='The Grand Final is not drawn yet.';break}
   if(S.podium){err='The Grand Final is already over.';break}
   const st=stats().players;
   all({t:'intro',list:f.players.map(id=>({name:P(id).name,path:history(id).filter(x=>x.k.includes(' vs ')&&!x.k.startsWith('Grand')),stat:st.find(x=>x.id===id)}))});
   tell('Finalist entrances played');break}
  case'show':if(S.podium){all({t:'show'});tell('Champion show replayed on every screen')}else err='There is no champion yet.';break;
  case'delmsg':chat=chat.filter(x=>x.id!==+m.id);chatTo({t:'chatlog',log:chat});return;
  case'clearchat':chat=[];chatTo({t:'chatlog',log:chat});tell('Chat cleared');break;
  case'chatoff':S.chatOff=!S.chatOff;tell('Chat '+(S.chatOff?'turned off':'turned on'));break;
  case'mute':{const n=String(m.name||'').toLowerCase();if(n&&!S.muted.includes(n)){S.muted.push(n);tell(m.name+' muted')}break}
  case'unmute':S.muted=S.muted.filter(x=>x!==String(m.name||'').toLowerCase());tell(m.name+' unmuted');break;
  default:err='Unknown action.';
 }
 save();return err;
}

/* ---------- http & sockets ---------- */
const page=fs.readFileSync(__dirname+'/public/index.html');
const srv=http.createServer((q,r)=>{
 if(q.url==='/health'){r.end('ok');return}
 r.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'});r.end(page);
});
const wss=new WebSocketServer({noServer:true,maxPayload:4096});
srv.on('upgrade',(q,s,h)=>wss.handleUpgrade(q,s,h,w=>wss.emit('connection',w,q)));
const tries=new Map(),seen=new Set();
const blocked=ip=>{const t=tries.get(ip);return !!t&&t.until>Date.now()};
const strike=ip=>{const t=tries.get(ip)||{n:0,until:0,at:0};t.at=Date.now();if(++t.n>=5){t.until=Date.now()+300000;t.n=0}tries.set(ip,t)};
setInterval(()=>{const now=Date.now();for(const[k,t]of tries)if(now-t.at>900000)tries.delete(k)},600000).unref();
wss.on('connection',(w,q)=>{
 w.mob=/Android|iPhone|iPod|iPad|Mobile|Windows Phone|webOS|BlackBerry|Opera Mini|IEMobile/i.test((q&&q.headers['user-agent'])||'')||/[?&]d=t\b/.test((q&&q.url)||'');
 w.fails=0;w.ip=String((q&&q.headers['x-forwarded-for'])||(q&&q.socket.remoteAddress)||'').split(',')[0].trim();
 if(w.mob||/[?&]a=1\b/.test((q&&q.url)||''))send(w,JSON.stringify(Object.assign(JSON.parse(JSON.stringify(base())),extra(w))));
 w.on('error',e=>console.error('socket',e.message));
 w.on('message',raw=>{try{
  let m;try{m=JSON.parse(raw)}catch{return}
  if(!m||typeof m!=='object')return;
  if(m.t==='ping')return send(w,{t:'pong'});
  if(!w.mob&&w.role!=='admin'&&m.t!=='admin')return;
  if(!w.mob&&w.role==='admin'&&!['admin','do','chat','react','watch','replay'].includes(m.t))return;
  if(m.t==='replay'){const now=Date.now();if(!w.role||now-(w.lv||0)<500)return;w.lv=now;return replay(w,m.id)}
  if(m.t==='type')return type(w,m.v);
  if(m.t==='watch'){w.heat=+m.heat||0;const L=live[w.heat];if(L)send(w,snap(L));return}
  if(m.t==='register'){
   const now=Date.now();if(now-(w.lr||0)<1500)return;w.lr=now;
   const pw=String(m.pw||'').trim();let e;
   if(!S.reg||S.plan)e='Registration is closed.';
   else if(pw.length<4)e='Choose a password of at least 4 characters.';
   else e=add(m.name,pw);
   if(e)return send(w,{t:'note',m:e});
   const nm=String(m.name).trim();
   wss.clients.forEach(c=>c.role==='admin'&&send(c,{t:'note',m:nm+' just registered'}));
   send(w,{t:'regok'});sync();return}
  if(m.t==='pick'){const now=Date.now();if(now-(w.lp||0)<250)return;w.lp=now;const e=makePick(w,m);if(e)send(w,{t:'note',m:e});sync();return}
  if(m.t==='ready'){const h=S.heats.find(h=>calls[h.id]&&alive(h).includes(w.pid));if(h){calls[h.id].ready[w.pid]=1;sync()}return}
  if(m.t==='chat'||m.t==='react'){const e=say(w,m);if(e)send(w,{t:'note',m:e});return}
  let err,bad=0;
  if(m.t==='admin'&&blocked(w.ip))return send(w,{t:'note',m:'Too many wrong admin attempts. Wait a few minutes and try again.'});
  if(m.t==='admin'){if(isAdmin(m.name,m.pw)){w.role='admin';w.pid=0;tries.delete(w.ip)}else{err='Wrong admin name or password.';bad=1;strike(w.ip)}}
  if(m.t==='login'){
   const p=S.players.find(p=>!p.gone&&p.name.toLowerCase()===String(m.name||'').trim().toLowerCase());
   if(p&&!p.dq&&dec(p.pw)===String(m.pw||'').trim()){w.role='player';w.pid=p.id;const L=Object.values(live).find(L=>L.r[p.id]);if(L)send(w,snap(L,p.id))}
   else{err=p&&p.dq?'This player has been disqualified.':'Wrong name or password.';bad=1}}
  if(m.t==='guest'){
   const n=String(m.name||'').trim();
   if(!/^[\w ]{2,16}$/.test(n))err='Use 2 to 16 letters, numbers or underscores.';
   else if(taken(n))err='That name belongs to a player.';
   else{w.role='guest';w.name=n;w.pid=0}}
  if(m.t==='do'){
   if(w.role!=='admin')return;
   const rid=String(m.rid||''),ack=()=>rid&&chain.then(()=>send(w,{t:'ack',rid}));
   if(rid&&seen.has(rid))return ack();
   const before=logs[0];err=admin(m);
   if(rid){seen.add(rid);if(seen.size>500)seen.delete(seen.values().next().value);ack()}
   if(!err&&logs[0]&&logs[0]!==before)send(w,{t:'note',m:logs[0].m})}
  if(bad){send(w,{t:'authfail'});if(++w.fails>=5)return w.terminate()}
  if(['admin','login','guest'].includes(m.t)&&w.role&&!err)send(w,{t:'chatlog',log:racingFinalist(w)?[]:chat});
  if(err)send(w,{t:'note',m:err});
  sync();
 }catch(e){console.error('message',e);send(w,{t:'note',m:'That action hit a server error.'})}});
});
process.on('uncaughtException',e=>console.error('uncaught',e));
process.on('unhandledRejection',e=>console.error('unhandled',e));
function warnings(){
 const w=[];
 if(process.env.DATABASE_URL&&!process.env.SECRET)w.push('SECRET is not set. Set a long random SECRET before players register; it encrypts player passwords and must never change afterwards.');
 if(!process.env.DATABASE_URL)w.push('DATABASE_URL is not set: running in memory only. A restart or sleep will erase the tournament.');
 w.forEach(x=>console.warn('WARNING:',x));
}
init().catch(e=>console.error('init',e.message)).then(()=>srv.listen(process.env.PORT||3000,()=>{console.log('BoTTs on',process.env.PORT||3000);warnings()}));
