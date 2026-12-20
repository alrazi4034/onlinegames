'use strict';
(()=>{
const mode=document.body.dataset.game, taboo=mode==='taboo', other=taboo?'salfa':'taboo';
if(!['taboo','salfa'].includes(mode))return;
const app='onlinegames-'+mode+'-v1', endpoint='wss://bara-alrasma2-relay.bara2-relay-5e285c.workers.dev', protocol='bara2-v1';
const $=s=>document.querySelector(s), ui=$('#room-ui'), note=$('#room-status');
const defaults=()=>taboo?{time:60, rounds:5, cat:'all', level:2, skip:true, hints:false}:{timer:3, cats:'الطعام', spies:'auto', variant:'normal', hint:false, turns:true, guess:true};
const apperr={offline:'تعذّر الاتصال بخدمة الغرف.',wrong:'الكود لا يخص هذه اللعبة. تأكد من رابط اللعبة والكود.',missing:'الغرفة غير موجودة أو انتهت.',full:'الغرفة ممتلئة (١٠ لاعبين).',ended:'المضيف أغلق الغرفة.',expired:'انتهت صلاحية الغرفة.',late:'اللعبة بدأت. انتظر جولة جديدة مع المضيف.',duplicate:'الاسم مستخدم في الغرفة. اختار اسمًا ثانيًا.',rate:'وصلت اتصالات كثيرة. جرّب بعد شوي.'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,n):'';
const digits=v=>String(v).replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=1776?1776:1632))).replace(/\D/g,'').slice(0,4);
const codeOK=s=>/^\d{4}$/.test(s), tokenOK=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
const newCode=()=>String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0');
const rnd=n=>Math.floor(Math.random()*n), randomize=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=rnd(i+1);[b[i],b[j]]=[b[j],b[i]];}return b;};
const norm=s=>String(s).trim().replace(/[\u064b-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/^ال/,'').replace(/\s+/g,' ').toLowerCase();
const save=(suffix,v)=>{try{if(v==null)sessionStorage.removeItem(app+suffix);else sessionStorage.setItem(app+suffix,JSON.stringify(v));}catch{}};
const load=suffix=>{try{return JSON.parse(sessionStorage.getItem(app+suffix));}catch{return null;}};
let session=null, model=null, view=null, sock=null, ready=false, online=false, deadline=0, retry=0, offlineAt=0,lastRx=0, retries=0;
let notice='', inviteCode=codeOK(location.hash.slice(1))?location.hash.slice(1):'', entryName='', revealedFor='',renderKey='',showQR=false;
const peers=new Map();
const bump=()=>{renderKey='';render();};
const address=code=>{const u=new URL(location.href);u.search='';u.hash=code;return u.href;};
const setHash=code=>{try{history.replaceState(null,'',location.pathname+location.search+(code?'#'+code:''));}catch{}};
function wire(o){if(!ready||!sock||sock.readyState!==WebSocket.OPEN||sock.bufferedAmount>150000)return false;try{sock.send(JSON.stringify(o));return true;}catch{return false;}}
const outer={hello:'ready',cmd:'guess',view:'view',reject:'reject',close:'closed',leave:'leave',ping:'ping',pong:'pong'};
function packet(kind,payload={},id){return wire({op:'data',...(id?{id}:{}),body:{t:outer[kind],app,kind,...payload}});}
function detach(){const old=sock;sock=null;try{old?.close();}catch{}clearTimeout(deadline);ready=online=false;peers.clear();}
function reset(why='',keepCode=true){const c=keepCode&&!session?.host?session?.code||invoice():'';detach();clearTimeout(retry);session=model=view=null;offlineAt=0;retries=0;notice=apperr[why]||why;for(const k of [':sid',':host'])save(k,null);inviteCode=c;setHash(c);revealedFor='';showQR=false;bump();}
function invoice(){return inviteCode;}
function dropped(reason='offline'){
 if(!session)return;
 if(['ended','expired','missing','full','duplicate','late','wrong'].includes(reason)){reset(reason);return;}
 if(!session.joined){if(session.host&&reason==='busy'&&retries++<4){session.code=newCode();connect();return;}reset(apperr[reason]?reason:'offline');return;}
 detach();offlineAt=offlineAt||Date.now();if(Date.now()-offlineAt>75000){reset('offline');return;}
 notice='الاتصال انقطع. عم نحاول نرجّعك…';bump();retry=setTimeout(connect,reason==='rate'?6000:1700+rnd(650));
}
function connect(){if(!session)return;detach();clearTimeout(retry);if(offlineAt&&Date.now()-offlineAt>75000){reset('offline');return;}
 let s;try{s=new WebSocket(`${endpoint}/v1/room/${session.code}/${session.host?'host':'guest'}`,session.host?[protocol,session.secret]:[protocol]);}catch{dropped();return;}
 sock=s;lastRx=Date.now();deadline=setTimeout(()=>{if(sock===s)dropped();},11500);
 s.onmessage=e=>{if(s!==sock||typeof e.data!=='string'||e.data.length>90000)return;let d;try{d=JSON.parse(e.data);}catch{return;}if(!d)return;lastRx=Date.now();
  if(d.op==='fail'){dropped(d.reason);return;}
  if(d.op==='ready'&&!ready){ready=true;clearTimeout(deadline);if(session.host){began();model||={players:[{id:token(),n:session.name,team:0,points:0}],cfg:defaults(),g:null,used:[],round:0};publish();}else{packet('hello',{name:session.name,key:session.secret});deadline=setTimeout(()=>{if(sock===s&&!online)dropped(session.joined?'offline':'wrong');},7000);}return;}
  if(!ready)return;
  if(session.host){if(d.op==='join'&&typeof d.id==='string'){peers.set(d.id,{seen:Date.now(),seat:null});return;}if(d.op==='gone'){const p=peers.get(d.id);peers.delete(d.id);if(p?.seat)publish();return;}if(d.op==='data')fromGuest(d.id,d.body);}
  else if(d.op==='data'){const b=d.body;if(b?.app!==app){if(b?.app&&b.app!=='onlinegames-'+other+'-v1')return;return;}if(b.kind==='reject'){reset(b.why);return;}if(b.kind==='close'){reset('ended');return;}if(b.kind==='ping'){packet('pong');return;}if(b.kind==='view'&&b.state?.me){began();view=b.state;render();}}
 };
 s.onerror=s.onclose=()=>{if(s===sock)dropped();};
}
function began(){clearTimeout(deadline);offlineAt=0;ready=online=true;notice='';session.joined=true;setHash(session.code);save(':sid',session);}
function connected(p){return p&&!p.key||[...peers.values()].some(v=>v.seat===p?.id);}
function fromGuest(id,b){const c=peers.get(id);if(!c||!b||b.app!==app||c.denied)return;c.seen=Date.now();
 if(b.kind==='hello'&&!c.seat){const n=safe(b.name,24),k=b.key;if(!norm(n)||!tokenOK(k))return;let p=model.players.find(p=>p.key===k);const why=!p&&(model.g?'late':model.players.length>=10?'full':model.players.some(q=>norm(q.n)===norm(n))?'duplicate':'');if(why){packet('reject',{why},id);c.denied=true;return;}if(!p){const counts=[0,0];model.players.forEach(q=>counts[q.team]++);p={id:token(),key:k,n,team:counts[0]<=counts[1]?0:1,points:0};model.players.push(p);}for(const [old,w] of peers)if(old!==id&&w.seat===p.id){peers.delete(old);wire({op:'drop',id:old});}c.seat=p.id;publish();return;}
 const p=model.players.find(p=>p.id===c.seat);if(!p)return;
 if(b.kind==='leave'){c.seat=null;c.denied=true;if(!model.g)model.players=model.players.filter(x=>x!==p);onDepart(p);publish();return;}
 if(b.kind==='cmd'){apply(p,b.action,b.value,b.rev);return;}
}
function enter(host){if(session)return;entryName=safe($('#player-name')?.value,24);inviteCode=digits($('#room-code')?.value||'');if(!norm(entryName)){notice='اكتب اسمك أولاً.';note.textContent=notice;$('#player-name')?.focus();return;}if(!host&&!codeOK(inviteCode)){notice='اكتب كود من ٤ أرقام.';note.textContent=notice;return;}session={host,code:host?newCode():inviteCode,secret:token(),name:entryName,joined:false};notice='جارٍ الاتصال…';bump();connect();}
function leave(){if(!session)return;if(session.joined&&!confirm(session.host?'تسكّر الغرفة عند الجميع؟':'تطلع من الغرفة؟'))return;if(session.host){for(const [id,c] of peers)if(c.seat)packet('close',{},id);wire({op:'end'});}else packet('leave');reset('',false);}
function publish(){if(!model||!session?.host)return;save(':host',model);view=project(model.players[0]);if(online)for(const [id,c] of peers){const p=model.players.find(p=>p.id===c.seat);if(p)packet('view',{state:project(p)},id);}render();}
function members(){return model.players.filter(connected);}
function player(id){return model.players.find(p=>p.id===id);}
function hostSide(p){return p===model.players[0];}
function publicPlayers(){return model.players.map(p=>({id:p.id,n:p.n,team:p.team,points:p.points,on:connected(p),host:hostSide(p)}));}
function project(p){const g=model.g,base={me:p.id,players:publicPlayers(),cfg:model.cfg,round:model.round,g:null};if(!g)return base;
 const v={phase:g.phase,rev:g.rev,deadline:g.deadline||0,paused:g.paused||false};base.g=v;
 if(taboo){Object.assign(v,{team:g.team,scores:g.scores,turn:g.turn,turns:g.turns,sp:g.speaker,ref:g.referee,counter:g.count,turnEnd:g.phase==='rest'?g.log:null});if(g.phase==='play'&&(p.id===g.speaker||p.id===g.referee)){const t=g.deck[g.card];if(t)v.card={word:t.word,avoid:t.avoid,cat:t.cat,hint:model.cfg.hints&&g.showHint?t.hint||'فئة الكلمة: '+(PARTY_BANK.taboo.cats.find(x=>x[0]===t.cat)?.[1]||'عام'):''};}return base;}
 Object.assign(v,{players:g.players,ready:g.ready.length,total:g.players.length,voted:g.votes[p.id]!==undefined,voteCount:Object.keys(g.votes).length,candidates:g.candidates,tie:g.runoff,asked:g.asked[g.question]||null,question:g.question,questions:g.asked.length,accused:g.accused});
 if(g.phase==='role')v.read=g.ready.includes(p.id);if(g.phase==='role'||g.phase==='talk'||g.phase==='vote'){const spy=g.spies.includes(p.id);v.role={spy,word:spy?(model.cfg.variant==='similar'?g.w2:''):g.w,cat:!spy||model.cfg.hint?g.cat:''};}
 if(g.phase==='result')Object.assign(v,{word:g.w,word2:g.w2,spies:g.spies,winner:g.winner,guessMessage:g.guessMessage,tally:g.tally,gain:g.gain});return base;
}
function configure(key,val){let cfg=model.cfg;if(taboo){switch(key){case'time':if([30,45,60,90].includes(+val))cfg.time=+val;break;case'rounds':if([1,3,5].includes(+val))cfg.rounds=+val;break;case'cat':if(val==='all'||PARTY_BANK.taboo.cats.some(x=>x[0]===+val))cfg.cat=val;break;case'level':if([0,1,2,3,4].includes(+val))cfg.level=+val;break;case'skip':case'hints':cfg[key]=val===true;break;}}
 else{switch(key){case'timer':if([0,1,2,3,5].includes(+val))cfg.timer=+val;break;case'cats':if(val==='all'||Object.hasOwn(PARTY_BANK.salfa.wordGroups,val))cfg.cats=val;break;case'spies':if(['auto','1','2','3'].includes(val))cfg.spies=val;break;case'variant':if(['normal','similar'].includes(val))cfg.variant=val;break;case'hint':case'turns':case'guess':cfg[key]=val===true;break;}}}
function canStart(){const ps=members();if(taboo)return [0,1].every(i=>ps.filter(p=>p.team===i).length>=2);const k=spyCount(ps.length);return ps.length>=3&&k<ps.length/2;}
function spyCount(n){return model.cfg.spies==='auto'?(n<=6?1:2):+model.cfg.spies;}
function start(){if(!canStart())return;const ps=members();model.round++;if(taboo){let deck=PARTY_BANK.taboo.cards.filter(c=>(model.cfg.cat==='all'||c.cat===+model.cfg.cat)&&(!model.cfg.level||c.level===model.cfg.level));if(!deck.length){notice='لا توجد بطاقات بهذه الفئة والمستوى.';return;}model.g={phase:'rest',rev:1,deck:randomize(deck),card:0,players:ps.map(p=>p.id),turn:-1,turns:model.cfg.rounds*2,team:rnd(2),scores:[0,0],log:null};return;}
 const bank=PARTY_BANK.salfa, cfg=model.cfg;let word,cat,w2='';if(cfg.variant==='similar'){let [a,b]=bank.pairs[rnd(bank.pairs.length)];[word,w2]=Math.random()<.5?[a,b]:[b,a];cat='كلمات متشابهة';}else{const pool=Object.entries(bank.wordGroups).filter(([k])=>cfg.cats==='all'||k===cfg.cats).flatMap(([k,a])=>a.map(w=>({w,k})));let fresh=pool.filter(x=>!model.used.includes(x.w));if(!fresh.length){model.used=[];fresh=pool;}const x=fresh[rnd(fresh.length)];word=x.w;cat=x.k;model.used.push(word);}
 const ids=ps.map(p=>p.id),spies=randomize(ids).slice(0,spyCount(ids.length));const asked=cfg.turns?[...randomize(ids),...randomize(ids)].map(a=>[a,randomize(ids.filter(b=>b!==a))[0]]):[];
 model.g={phase:'role',rev:1,players:ids,spies,w:word,w2,cat,asked,question:0,ready:[],votes:{},candidates:ids,runoff:false,accused:null,tally:{}};
}
function startTurn(g){if(g.turn+1>=g.turns){g.phase='result';g.rev++;return;}if(g.turn>=0)g.team=1-g.team;
 const ours=g.players.map(player).filter(p=>connected(p)&&p.team===g.team), theirs=g.players.map(player).filter(p=>connected(p)&&p.team!==g.team);if(ours.length<2||theirs.length<2){notice='بدنا لاعبين متصلين على الأقل من كل فريق.';if(g.turn>=0)g.team=1-g.team;return;}
 g.turn++;g.speaker=ours[Math.floor(g.turn/2)%ours.length].id;g.referee=theirs[Math.floor(g.turn/2)%theirs.length].id;g.phase='play';g.deadline=Date.now()+model.cfg.time*1000;g.paused=false;g.count={correct:0,forbid:0,skip:0};g.log=[];g.showHint=false;g.rev++;
}
function finishTurn(g){g.deadline=0;g.paused=false;g.phase=g.turn+1>=g.turns?'result':'rest';g.rev++;}
function scoreCard(g,mark){if(g.card>=g.deck.length){g.deck=[...g.deck,...randomize(g.deck.slice(0,Math.min(g.deck.length,317)))];}const card=g.deck[g.card];g.log.push({word:card.word,mark});g.count[mark]++;g.scores[g.team]+=mark==='correct'?1:mark==='forbid'?-1:0;g.card++;g.showHint=false;g.rev++;if(g.card>=g.deck.length)g.deck.push(...randomize(g.deck.slice(0,Math.min(g.deck.length,317))));}
function beginTalk(g){g.phase='talk';g.deadline=model.cfg.timer?Date.now()+model.cfg.timer*60000:0;g.rev++;}
function startVote(g){g.phase='vote';g.deadline=0;g.rev++;}
function finishVote(g){const tally={};for(const id of Object.values(g.votes))if(id)tally[id]=(tally[id]||0)+1;const high=Math.max(0,...Object.values(tally)), top=Object.keys(tally).filter(k=>tally[k]===high);g.tally=tally;
 if(top.length>1&&!g.runoff){g.runoff=true;g.candidates=top;g.votes={};g.rev++;return;}
 g.accused=top.length===1?top[0]:null;const caught=g.spies.includes(g.accused);
 if(caught&&model.cfg.guess&&model.cfg.variant==='normal'&&connected(player(g.accused))){g.phase='guess';g.rev++;}else finishSalfa(g,caught,'');
}
function finishSalfa(g,playersWin,msg){g.phase='result';g.winner=playersWin?'players':'spies';g.guessMessage=msg;g.gain={};for(const id of g.players){const spy=g.spies.includes(id),score=playersWin&&!spy?2:!playersWin&&spy?3:0;g.gain[id]=score;player(id).points+=score;}g.rev++;}
function onDepart(p){const g=model.g;if(!g)return;if(taboo&&g.phase==='play'&&[g.speaker,g.referee].includes(p.id))finishTurn(g);}
function apply(p,a,val,rev){if(!online||!a||!connected(p))return;const isHost=hostSide(p),g=model.g;
 if(!g){if(isHost&&a==='config'&&val&&typeof val.key==='string')configure(val.key,val.value);else if(isHost&&a==='team'&&val&&[0,1].includes(+val.team)&&taboo){const q=player(val.id);if(q)q.team=+val.team;}else if(isHost&&a==='start')start();else if(isHost&&a==='remove'&&val!==p.id){const q=player(val);if(q){for(const [id,c] of peers)if(c.seat===q.id){packet('reject',{why:'المضيف أخرجك من الغرفة.'},id);c.denied=true;c.seat=null;}model.players=model.players.filter(x=>x!==q);}}publish();return;}
 if(!g.players.includes(p.id)||rev!==g.rev){publish();return;}
 if(a==='lobby'&&isHost&&g.phase==='result'){model.g=null;model.players=model.players.filter(connected);publish();return;}
 if(taboo){if(g.phase==='rest'&&a==='turn'&&isHost)startTurn(g);else if(g.phase==='play'){
  if(a==='pause'&&isHost){if(g.paused){g.deadline=Date.now()+g.paused;g.paused=false;}else{g.paused=Math.max(1,g.deadline-Date.now());g.deadline=0;}g.rev++;}
  else if(a==='end'&&isHost)finishTurn(g);else if(!g.paused&&Date.now()<g.deadline){if((a==='correct'&&p.id===g.speaker)||(a==='skip'&&p.id===g.speaker&&model.cfg.skip)||(a==='forbid'&&p.id===g.referee))scoreCard(g,a);else if(a==='hint'&&p.id===g.speaker&&model.cfg.hints){g.showHint=true;g.rev++;}}
 }}else if(g.phase==='role'&&a==='read'){if(!g.ready.includes(p.id))g.ready.push(p.id);if(g.players.every(id=>g.ready.includes(id)||!connected(player(id))))beginTalk(g);}
 else if(g.phase==='talk'&&(isHost||g.asked[g.question]?.[0]===p.id)){if(a==='question'&&g.question<g.asked.length){g.question++;g.rev++;}else if(a==='vote'&&isHost)startVote(g);}
 else if(g.phase==='vote'&&a==='ballot'&&g.votes[p.id]===undefined){if(val===''||(g.candidates.includes(val)&&val!==p.id)){g.votes[p.id]=val;if(g.players.every(id=>g.votes[id]!==undefined||!connected(player(id))))finishVote(g);}}
 else if(g.phase==='guess'&&a==='guess'&&p.id===g.accused){const q=norm(safe(val,120));if(q){const ok=q===norm(g.w);finishSalfa(g,!ok,ok?'خمّن الكلمة بشكل صحيح.':'التخمين لم يطابق الكلمة.');}}
 else if(g.phase==='guess'&&isHost&&a==='skip-guess')finishSalfa(g,true,'انتهت فرصة التخمين.');
 publish();
}
function cmd(a,val){if(!session||!online)return;const rev=view?.g?.rev;if(session.host)apply(model.players[0],a,val,rev);else packet('cmd',{action:a,value:val,rev});}
const teamNames=['فريق الصقور','فريق النمور'];
const box=(content,cl='')=>`<section class="box ${cl}">${content}</section>`;
const button=(a,t,cl='',v='',disabled=false)=>`<button type="button" data-action="${esc(a)}" data-value="${esc(v)}" class="${cl}"${disabled?' disabled':''}>${esc(t)}</button>`;
const options=(list,current)=>list.map(([v,label])=>`<option value="${esc(v)}"${String(current)===String(v)?' selected':''}>${esc(label)}</option>`).join('');
const select=(k,t,list,current)=>`<label>${esc(t)}<select data-conf="${k}">${options(list,current)}</select></label>`;
const check=(k,t,value)=>`<label class="chk"><input type="checkbox" data-conf="${k}"${value?' checked':''}>${esc(t)}</label>`;
const title=name=>esc(view.players.find(x=>x.id===name)?.n||'لاعب');
const clock=()=>'<span id="clock" dir="ltr" aria-label="الوقت المتبقي"></span>';
function render(){
 note.textContent=notice;
 if(!session){ui.removeAttribute('aria-busy');const key='entry'+inviteCode+entryName;if(renderKey===key)return;renderKey=key;
  ui.innerHTML=box(`<h2>افتح غرفة أو انضم</h2><form id="entry"><label>اسمك<input id="player-name" maxlength="24" autocomplete="nickname" value="${esc(entryName)}" required></label><label>كود الغرفة<input id="room-code" dir="ltr" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" value="${esc(inviteCode)}" placeholder="٤ أرقام"></label><div class="controls"><button type="submit" data-test="join">انضم بكود</button>${button('create','أنشئ غرفة','soft')}</div></form>`)+box(`<h2>كيف نلعب؟</h2><p>${taboo?'اتقسموا لفريقين. صاحب الدور بوصف الكلمة بدون ما يقول أي كلمة ممنوعة، وفريقه بخمّن. لاعب من الفريق الثاني بيراقب المخالفات.':'كل لاعب بيشوف دوره لحاله. اسألوا بعض، ولمّحوا بدون ما تكشفوا الكلمة. وبعدين صوّتوا لمين برا السالفة.'}</p><p class="hint">الأسئلة والتلميحات بالحكي. لو مش بنفس المكان، افتحوا مكالمة صوتية على تطبيق تختاروه.</p>`);return;}
 if(!online||!view){ui.setAttribute('aria-busy','true');if(renderKey==='busy')return;renderKey='busy';ui.innerHTML=box(`<h2>${session.joined?'عم نرجع اتصال الغرفة':'جاري الاتصال بالغرفة'}</h2>${button('leave','إلغاء','soft')}`);return;}
 ui.removeAttribute('aria-busy');const g=view.g, player=view.players.find(p=>p.id===view.me), host=Boolean(player?.host), state=JSON.stringify([view,showQR,revealedFor]);if(renderKey===state){updateClock();return;}renderKey=state;
 if(!g){const cfg=view.cfg;const roster=view.players.map(p=>`<li><span>${esc(p.n)} <small class="on-off">${p.host?'• المضيف':''}${!p.on?' • غير متصل':''}</small></span>${taboo?(host?`<select data-team="${esc(p.id)}" aria-label="فريق ${esc(p.n)}">${options([[0,teamNames[0]],[1,teamNames[1]]],p.team)}</select>`:`<span>${teamNames[p.team]}</span>`):(host&&!p.host?button('remove','إزالة','soft',p.id):'')}</li>`).join('');const ps=view.players.filter(p=>p.on), n=ps.length, k=cfg.spies==='auto'?(n<=6?1:2):Number(cfg.spies), enough=taboo?[0,1].every(i=>ps.filter(p=>p.team===i).length>=2):n>=3&&k<n/2;
  const invite=address(session.code), space=box(`<div class="controls"><span class="pill">كود الغرفة</span><strong class="room-code" dir="ltr" id="active-code">${esc(session.code)}</strong></div><div class="controls">${button('copy','نسخ رابط الدعوة','soft')}${button('qr',showQR?'إخفاء QR':'عرض QR','soft')}</div><label>رابط الدعوة<input id="invite-url" dir="ltr" value="${esc(invite)}" readonly></label>${showQR?'<canvas id="party-qr" role="img" aria-label="رمز QR لرابط الغرفة" style="display:block;width:min(100%,200px);height:auto;image-rendering:pixelated"></canvas>':''}`);
  const conf=!host?'':taboo?box(`<h2>إعداد المباراة</h2><div class="two-col">${select('time','وقت الدور (ثانية)',[[30,'٣٠'],[45,'٤٥'],[60,'٦٠'],[90,'٩٠']],cfg.time)}${select('rounds','عدد الجولات للفريق',[[1,'١'],[3,'٣'],[5,'٥']],cfg.rounds)}${select('cat','الفئة',[['all','الكل'],...PARTY_BANK.taboo.cats.map(([id,c])=>[id,c])],cfg.cat)}${select('level','الصعوبة',[[0,'الكل'],[1,'سهل'],[2,'متوسط'],[3,'صعب'],[4,'خبير']],cfg.level)}</div>${check('skip','السماح بالتخطي',cfg.skip)}${check('hints','السماح بالتلميح',cfg.hints)}`):box(`<h2>إعداد الجولة</h2><div class="two-col">${select('timer','وقت النقاش (دقيقة)',[[0,'بدون مؤقت'],[1,'١'],[2,'٢'],[3,'٣'],[5,'٥']],cfg.timer)}${select('variant','الوضع',[['normal','الأساسي'],['similar','كلمات متشابهة']],cfg.variant)}${select('cats','فئة الكلمات',[['all','الكل'],...Object.keys(PARTY_BANK.salfa.wordGroups).map(c=>[c,c])],cfg.cats)}${select('spies','عدد برا السالفة',[['auto','تلقائي'],[1,'واحد'],[2,'اثنان'],[3,'ثلاثة']],cfg.spies)}</div>${check('hint','السري يرى الفئة',cfg.hint)}${check('turns','جولات أسئلة منظمة',cfg.turns)}${check('guess','المتهم إذا كان برا السالفة بياخد فرصة يخمّن',cfg.guess)}`);
  ui.innerHTML=space+box(`<h2>اللاعبون (${n} من ١٠)</h2><ul class="list">${roster}</ul><p class="hint">${taboo?'للّعب: لاعبان متصلان على الأقل في كل فريق.':'للّعب: ٣ لاعبين متصلين على الأقل.'}</p>${host?button('start','ابدأ اللعبة','','',!enough):'<p>بانتظار المضيف يبدأ.</p>'}`)+conf+`<div class="controls">${button('leave',host?'إغلاق الغرفة':'خروج','destruct')}</div>`;
  if(showQR)drawQR(invite);return;
 }
 const list=taboo?tabooUI(g,player,host):salfaUI(g,player,host);
 ui.innerHTML=`<div class="controls"><span class="pill">الجولة ${view.round}</span><span class="pill" dir="ltr">${esc(session.code)}</span></div>`+list+`<div class="controls">${button('leave',host?'إغلاق الغرفة':'خروج','destruct')}</div>`;updateClock();
}
function tabooUI(g,p,h){const tally=`<div class="scoreline">${teamNames.map((n,i)=>`<span>${n}: <b>${g.scores[i]}</b></span>`).join('')}</div>`;
 if(g.phase==='result')return box(`<h2>النتيجة النهائية</h2><p>${g.scores[0]===g.scores[1]?'تعادل!':teamNames[g.scores[0]>g.scores[1]?0:1]+' فاز!'}</p>${tally}${h?button('lobby','الرجوع للغرفة'):''}`);
 if(g.phase==='rest')return box(`<h2>${g.turn<0?'استعدّوا للجولة الأولى':'انتهى الدور'}</h2>${tally}${g.turnEnd?`<ul class="list">${g.turnEnd.map(x=>`<li><span>${esc(x.word)}</span><span>${{correct:'صح',forbid:'مخالفة',skip:'تخطي'}[x.mark]}</span></li>`).join('')}</ul>`:''}<p>الدور القادم: ${teamNames[g.turn<0?g.team:1-g.team]}</p>${h?button('turn','بدء الدور'):'بانتظار المضيف.'}`);
 const speaker=p?.id===g.sp, referee=p?.id===g.ref, hidden=Boolean(g.paused), canSee=(speaker||referee)&&!hidden&&g.card;
 const text=hidden?'الدور متوقف مؤقتًا.':speaker?'أنت بتوصف. لا تقول أي كلمة من القائمة.':referee?'أنت حكم هالدور. سجّل المخالفة إذا الوصّاف حكى كلمة ممنوعة.':p?.team===g.team?'خَمّنوا كلمة فريقكم.':'دور الفريق الثاني. استنوا دوركم.';
 const stats=g.counter?`<p class="hint">صح: ${g.counter.correct} · مخالفات: ${g.counter.forbid} · تخطّي: ${g.counter.skip}</p>`:'';
 return box(`<h2>دور ${teamNames[g.team]} ${clock()}</h2><p>${text}</p><p class="hint">الوصّاف: ${title(g.sp)} · الحكم: ${title(g.ref)}</p>${tally}${stats}`)+(canSee?box(`<h3>بطاقتك السرية</h3><div class="word" data-secret>${esc(g.card.word)}</div><h3>كلمات ممنوعة</h3><div class="wordlist">${g.card.avoid.map(w=>`<span>${esc(w)}</span>`).join('')}</div>${g.card.hint?`<p>${esc(g.card.hint)}</p>`:''}<div class="controls">${speaker?button('correct','إجابة صحيحة')+(view.cfg.skip?button('skip','تخطّي','soft'):'')+(view.cfg.hints?button('hint','تلميح','soft'):''):button('forbid','كلمة ممنوعة · مخالفة','destruct')}</div>`,'secret'):'')+(h?box(`<div class="controls">${button('pause',hidden?'استئناف':'إيقاف مؤقت','soft')}${button('end','إنهاء الدور','destruct')}</div>`):'');
}
function salfaUI(g,p,h){
 const rid='round-'+view.round, visible=revealedFor===rid, can=Boolean(g.role&&g.players.includes(p?.id)), secret=!can?'':box(`<h3>دورك السرّي</h3>${!visible?button('reveal','اكشف دوري'):`<p>${g.role.spy?'أنت برا السالفة.':'أنت مع المجموعة.'}</p>${g.role.word?`<div class="word" data-secret>${esc(g.role.word)}</div>`:''}${g.role.cat?`<p class="hint">الفئة: ${esc(g.role.cat)}</p>`:''}${g.phase==='role'&&!g.read?button('read','أنا جاهز'):button('hide','إخفاء دوري','soft')}`}`,'secret');
 if(g.phase==='role')return box(`<h2>اكشف دورك لحالك</h2><p>جاهزين: ${g.ready} من ${g.total}</p>`)+secret;
 if(g.phase==='talk')return box(`<h2>وقت النقاش ${clock()}</h2>${g.asked?`<p>السؤال ${g.question+1} من ${g.questions}: <strong>${title(g.asked[0])}</strong> يسأل <strong>${title(g.asked[1])}</strong></p>${(h||p?.id===g.asked[0])?button('question','السؤال التالي','soft'):''}`:'<p>اسألوا بعض بدون ما تذكروا الكلمة، وحاولوا تعرفوا مين برا السالفة.</p>'}${h?button('vote','ابدأ التصويت'):''}`)+secret;
 if(g.phase==='vote')return box(`<h2>${g.tie?'تصويت إضافي للمتعادلين':'صوّت سرًا'}</h2><p>صوّتوا: ${g.voteCount} من ${g.total}</p>${g.voted?'<p>تم تسجيل صوتك.</p>':`<div class="vote">${g.candidates.filter(id=>id!==p?.id).map(id=>button('ballot',view.players.find(a=>a.id===id)?.n||'لاعب','soft',id)).join('')}${button('ballot','امتنع','destruct')}</div>`}`)+secret;
 if(g.phase==='guess')return box(`<h2>الفرصة الأخيرة</h2><p>${title(g.accused)} بيحاول يخمّن الكلمة.</p>${g.accused===p?.id?'<form id="guess"><label>شو كانت الكلمة؟<input id="guess-word" maxlength="120" autocomplete="off" required></label><button type="submit">ثبّت التخمين</button></form>':''}${h?button('skip-guess','إنهاء فرصة التخمين','soft'):''}`);
 return box(`<h2>${g.winner==='players'?'المجموعة فازت!':'برا السالفة فاز!'}</h2><p>الكلمة: <strong>${esc(g.word)}</strong>${g.word2?' · كلمة برا السالفة: '+esc(g.word2):''}</p><p>برا السالفة: ${g.spies.map(title).join('، ')}</p>${g.guessMessage?`<p>${esc(g.guessMessage)}</p>`:''}<ul class="list">${view.players.map(x=>`<li><span>${esc(x.n)}</span><span>أصوات ${g.tally[x.id]||0} · +${g.gain[x.id]||0} · المجموع ${x.points}</span></li>`).join('')}</ul>${h?button('lobby','جولة جديدة'):''}`);
}
function updateClock(){const el=$('#clock'),g=view?.g;if(!el||!g)return;const remaining=g.paused||Math.max(0,g.deadline-Date.now());if(!g.deadline&&!g.paused){el.textContent='';return;}const s=Math.ceil(remaining/1000);el.textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
function drawQR(url){try{const cv=$('#party-qr'),bits=BaraQR.encode(url,'raw',{border:4,ecc:'medium'}),px=8;cv.width=cv.height=bits.length*px;const c=cv.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,cv.width,cv.height);c.fillStyle='#000';bits.forEach((row,y)=>row.forEach((on,x)=>{if(on)c.fillRect(x*px,y*px,px,px);}));}catch{notice='تعذّر عرض QR. انسخ رابط الغرفة بدلًا منه.';note.textContent=notice;}}
ui.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='entry')enter(false);if(e.target.id==='guess')cmd('guess',$('#guess-word').value);});
ui.addEventListener('input',e=>{if(e.target.id==='room-code')e.target.value=digits(e.target.value);});
ui.addEventListener('change',e=>{const el=e.target;if(el.dataset.conf)cmd('config',{key:el.dataset.conf,value:el.type==='checkbox'?el.checked:el.value});if(el.dataset.team)cmd('team',{id:el.dataset.team,team:el.value});});
ui.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el)return;const a=el.dataset.action,v=el.dataset.value;if(a==='create'){enter(true);return;}if(a==='leave'){leave();return;}if(a==='qr'){showQR=!showQR;bump();return;}if(a==='copy'){try{await navigator.clipboard.writeText(address(session.code));notice='تم نسخ الرابط.';}catch{$('#invite-url')?.select();notice='الرابط محدد. انسخه من الخانة.';}note.textContent=notice;return;}
 if(a==='reveal'){revealedFor='round-'+view.round;bump();return;}if(a==='hide'){revealedFor='';bump();return;}if(a==='remove'&&!confirm('إزالة اللاعب من الغرفة؟'))return;
 if(a==='read'){revealedFor='';if(!session.host)el.disabled=true;}if(a==='ballot'&&!session.host)ui.querySelectorAll('[data-action=ballot]').forEach(b=>b.disabled=true);cmd(a,v);});
setInterval(()=>{updateClock();if(!model||!session?.host||!online)return;const g=model.g;if(!g)return;
 if(taboo&&g.phase==='play'&&!g.paused&&Date.now()>=g.deadline){finishTurn(g);publish();}
 if(!taboo&&g.phase==='talk'&&g.deadline&&Date.now()>=g.deadline){startVote(g);publish();}
 if(!taboo&&g.phase==='role'&&g.players.every(id=>g.ready.includes(id)||!connected(player(id)))&&g.ready.length){beginTalk(g);publish();}
 if(!taboo&&g.phase==='vote'&&g.players.every(id=>g.votes[id]!==undefined||!connected(player(id)))&&Object.keys(g.votes).length) {finishVote(g);publish();}
},350);
setInterval(()=>{if(!session?.joined||!online)return;if(!session.host){if(Date.now()-lastRx>36000)dropped();return;}let changed=false;for(const [id,c] of peers){if(Date.now()-c.seen>35000){wire({op:'drop',id});peers.delete(id);changed=changed||!!c.seat;}else if(c.seat)packet('ping',{},id);}if(changed)publish();},10000);
const prev=load(':sid');if(prev?.joined&&codeOK(prev.code)&&tokenOK(prev.secret)&&(!inviteCode||inviteCode===prev.code)){const saved=prev.host?load(':host'):null;if(!prev.host||saved?.players?.length){session=prev;model=saved;entryName=prev.name;offlineAt=Date.now();notice='عم نستعيد الغرفة…';render();connect();}else render();}else render();
})();
