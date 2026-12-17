(function(){
'use strict';
var C = window.CONFIG;
var KEY = 'field-live-data-v1';
var $ = function(id){ return document.getElementById(id); };
var data = window.FALLBACK || {notices:[],schedule:[],links:[]};
var source = 'fallback';

/* ---------- CSV ---------- */
function parseCSV(t){
  var rows=[],row=[],cur='',q=false,i,ch;
  t=t.replace(/^\uFEFF/,'');
  for(i=0;i<t.length;i++){
    ch=t[i];
    if(q){
      if(ch==='"'){ if(t[i+1]==='"'){cur+='"';i++;} else q=false; }
      else cur+=ch;
    } else if(ch==='"') q=true;
    else if(ch===','){row.push(cur);cur='';}
    else if(ch==='\n'||ch==='\r'){ if(ch==='\r'&&t[i+1]==='\n')i++; row.push(cur);cur='';rows.push(row);row=[]; }
    else cur+=ch;
  }
  if(cur!==''||row.length){row.push(cur);rows.push(row);}
  return rows;
}
function toObjs(rows){
  if(!rows.length) return [];
  var h=rows[0].map(function(s){return s.trim();});
  return rows.slice(1).filter(function(r){return r.some(function(c){return c.trim();});}).map(function(r){
    var o={}; h.forEach(function(k,i){o[k]=(r[i]||'').trim();}); return o;
  });
}
function fetchSheet(name){
  var url='https://docs.google.com/spreadsheets/d/'+C.SHEET_ID+'/gviz/tq?tqx=out:csv&sheet='+encodeURIComponent(name);
  return fetch(url,{cache:'no-store'}).then(function(r){
    if(!r.ok) throw new Error('HTTP '+r.status);
    return r.text();
  }).then(function(t){
    if(/^\s*<(!doctype|html)/i.test(t)) throw new Error('not csv');
    return toObjs(parseCSV(t));
  });
}
function load(){
  setStatus('불러오는 중…'); $('refresh').classList.add('spin');
  return Promise.all([fetchSheet('공지'),fetchSheet('일정'),fetchSheet('링크')]).then(function(a){
    data={notices:a[0],schedule:a[1],links:a[2],at:Date.now()};
    source='live';
    try{localStorage.setItem(KEY,JSON.stringify(data));}catch(e){}
    setStatus('');
  }).catch(function(){
    var cached=null;
    try{cached=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
    if(cached){data=cached;source='cache';}
    else{data=window.FALLBACK||data;source='fallback';}
    setStatus(source==='cache'?'오프라인 · 마지막으로 저장된 내용을 보여드려요':'오프라인 · 기본 내용을 보여드려요');
  }).then(function(){ $('refresh').classList.remove('spin'); render(); });
}
function setStatus(t){ $('status').textContent=t; }

/* ---------- time (Asia/Seoul = Japan, UTC+9) ---------- */
function nowJST(){ return new Date(Date.now()+9*3600*1000); } // use getUTC* on result
function ymd(s){ var p=s.split('-'); return Date.UTC(+p[0],+p[1]-1,+p[2]); }
function todayUTC(){ var n=nowJST(); return Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate()); }
function parseDay(label){ // "1/28(목)"
  var m=/(\d{1,2})\s*\/\s*(\d{1,2})/.exec(label||''); if(!m) return null;
  return Date.UTC(C.YEAR,+m[1]-1,+m[2]);
}
function parseRange(t){ // minutes from 0:00, or null
  var m=(t||'').match(/(\d{1,2}):(\d{2})/g); if(!m) return null;
  function mm(x){var p=x.split(':');return +p[0]*60+ +p[1];}
  var a=mm(m[0]), b=m[1]?mm(m[1]):a+60;
  return [a,b];
}

/* ---------- hero ---------- */
function hero(){
  var t=todayUTC(), s=ymd(C.TRIP_START), e=ymd(C.TRIP_END), D=86400000;
  var main,sub;
  if(t<s){ var d=Math.round((s-t)/D); main='D-'+d; sub='1월 28일(목) 오후 4시 집합'; }
  else if(t<=e){ var n=Math.round((t-s)/D)+1; main='DAY '+n; sub=n+'일차 · 오늘 일정을 확인하세요'; }
  else { main='수고하셨습니다'; sub='현지조사가 끝났습니다'; }
  $('dday').textContent=main; $('dsub').textContent=sub;
}

/* ---------- render ---------- */
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function isImp(v){ return /^(y|yes|o|true|1|v|중요|✓)$/i.test((v||'').trim()); }
function safeUrl(u){ u=(u||'').trim(); return /^https?:\/\//i.test(u)?u:''; }

function renderNotices(){
  var el=$('tab-notice'), list=data.notices.filter(function(n){return n['제목']||n['내용'];});
  if(!list.length){ el.innerHTML='<div class="empty">등록된 공지가 없습니다.</div>'; return; }
  var imp=list.filter(function(n){return isImp(n['중요']);}), rest=list.filter(function(n){return !isImp(n['중요']);});
  el.innerHTML=imp.concat(rest).map(function(n){
    var i=isImp(n['중요']);
    return '<article class="card'+(i?' important':'')+'">'+
      (n['날짜']?'<div class="date">'+esc(n['날짜'])+'</div>':'')+
      '<h3>'+(i?'<span class="badge imp">중요</span>':'')+esc(n['제목'])+'</h3>'+
      '<p>'+esc(n['내용'])+'</p></article>';
  }).join('');
}

function renderSchedule(){
  var el=$('tab-schedule'), list=data.schedule.filter(function(r){return r['날짜']||r['내용'];});
  if(!list.length){ el.innerHTML='<div class="empty">등록된 일정이 없습니다.</div>'; return; }
  var groups=[],map={};
  list.forEach(function(r){ var k=r['날짜']||'날짜 미정'; if(!map[k]){map[k]={label:k,rows:[]};groups.push(map[k]);} map[k].rows.push(r); });
  var t=todayUTC(), n=nowJST(), nowMin=n.getUTCHours()*60+n.getUTCMinutes();
  var html=groups.map(function(g){
    var d=parseDay(g.label), isToday=d===t, isPast=d!==null&&d<t, nextMarked=false;
    var rows=g.rows.map(function(r){
      var cls='row', badge='', rg=parseRange(r['시간']);
      if(isPast) cls+=' past';
      else if(isToday&&rg){
        if(nowMin>=rg[0]&&nowMin<rg[1]){cls+=' now';badge='<span class="badge now">진행 중</span>';}
        else if(nowMin>=rg[1]) cls+=' past';
        else if(!nextMarked){nextMarked=true;badge='<span class="badge next">다음</span>';}
      }
      return '<div class="'+cls+'"><div class="t">'+esc(r['시간'])+'</div><div class="c"><b>'+badge+esc(r['내용'])+'</b>'+
        (r['장소']?'<span>📍 '+esc(r['장소'])+'</span>':'')+(r['비고']?'<span>'+esc(r['비고'])+'</span>':'')+'</div></div>';
    }).join('');
    return '<div class="day'+(isToday?' today':'')+'" id="day-'+(d||0)+'"><div class="day-h">'+esc(g.label)+(isToday?'<small>오늘</small>':'')+'</div>'+rows+'</div>';
  }).join('');
  el.innerHTML=html+'<p class="empty" style="padding:8px">일정은 변동될 수 있습니다. 공지를 확인해 주세요.</p>';
}

function renderLinks(){
  var el=$('tab-links'), list=data.links.filter(function(l){return safeUrl(l['주소']);});
  if(!list.length){ el.innerHTML='<div class="empty">등록된 링크가 없습니다.</div>'; return; }
  el.innerHTML=list.map(function(l){
    var u=safeUrl(l['주소']);
    return '<a class="card link-card" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer"><h3>'+esc(l['이름']||u)+'</h3>'+
      (l['설명']?'<p>'+esc(l['설명'])+'</p>':'')+'<div class="u">'+esc(u)+'</div></a>';
  }).join('');
}

function render(){ hero(); renderNotices(); renderSchedule(); renderLinks(); }

/* ---------- tabs ---------- */
var bar=document.querySelectorAll('.tabbar button');
function show(name){
  Array.prototype.forEach.call(bar,function(b){b.classList.toggle('active',b.dataset.tab===name);});
  ['notice','schedule','links'].forEach(function(k){ $('tab-'+k).classList.toggle('active',k===name); });
  window.scrollTo(0,0);
  if(name==='schedule'){ var t=document.querySelector('.day.today'); if(t) t.scrollIntoView({block:'start'}); }
  try{history.replaceState(null,'','#'+name);}catch(e){}
}
Array.prototype.forEach.call(bar,function(b){ b.addEventListener('click',function(){show(b.dataset.tab);}); });
$('refresh').addEventListener('click',load);

/* ---------- install hint ---------- */
var standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone;
var deferred=null;
function hint(msg){
  if(standalone) return; try{ if(localStorage.getItem('install-dismissed')) return; }catch(e){}
  $('install-text').innerHTML=msg; $('install').hidden=false;
}
$('install-close').addEventListener('click',function(){ $('install').hidden=true; try{localStorage.setItem('install-dismissed','1');}catch(e){} });
window.addEventListener('beforeinstallprompt',function(e){
  e.preventDefault(); deferred=e;
  hint('홈 화면에 추가하면 앱처럼 열려요. <button id="do-install" style="background:#ff4d5a;border-radius:8px;padding:4px 10px;margin-left:6px;font-size:13px">설치</button>');
  var b=$('do-install'); if(b) b.addEventListener('click',function(){ deferred.prompt(); $('install').hidden=true; });
});
if(/iphone|ipad|ipod/i.test(navigator.userAgent)&&!standalone){
  hint('홈 화면에 추가: Safari 하단 <b>공유(□↑)</b> → <b>홈 화면에 추가</b>');
}

/* ---------- start ---------- */
var cached=null; try{cached=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
if(cached){ data=cached; source='cache'; }
render();
var h=(location.hash||'').slice(1); if(h==='schedule'||h==='links'||h==='notice') show(h);
else if(todayUTC()>=ymd(C.TRIP_START)&&todayUTC()<=ymd(C.TRIP_END)) show('schedule');
load();
setInterval(load,C.REFRESH_MS);
document.addEventListener('visibilitychange',function(){ if(!document.hidden) load(); });
if('serviceWorker' in navigator && location.protocol!=='file:'){ navigator.serviceWorker.register('sw.js').catch(function(){}); }
})();
