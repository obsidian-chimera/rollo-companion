'use strict';
const two=n=>String(n).padStart(2,'0');
const ymd=(y,m,d)=>y+'-'+two(m)+'-'+two(d);
const london=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function uk(t=Date.now()){
 const p=Object.fromEntries(london.formatToParts(t).map(x=>[x.type,x.value]));
 return {date:ymd(p.year,p.month,p.day),time:p.hour+':'+p.minute}
}
function day(d,n=0){return new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)}
function valid(d){return /^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&day(d)===d}
function clock(t){return /^([01]\d|2[0-3]):[0-5]\d$/.test(t)}
function stamp(x){return x.date+'T'+(x.time||'23:59')}
function instants(d,t){
 let v=Date.parse(d+'T'+t+':00Z');
 return [v-3600000,v].filter(x=>{const z=uk(x);return z.date===d&&z.time===t})
}
const clean=(v,n=140)=>String(v||'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const key=x=>[x.title.trim().toLowerCase(),x.course.trim().toLowerCase(),x.date,x.time].join('|');
function record(v){
 const x={title:clean(v.title),course:clean(v.course,48),date:clean(v.date,10),time:clean(v.time,5),done:v.done===true,source:clean(v.source,20)||'Manual',id:clean(v.id,80),uid:clean(v.uid,200)};
 if(!x.title||!valid(x.date)||x.time&&(!clock(x.time)||instants(x.date,x.time).length!==1))throw Error('Check the title and London date and time. Avoid the hour when clocks change.');
 if(v.courseName)x.courseName=clean(v.courseName,140);
 if(v.kind)x.kind=clean(v.kind,50);
 if(!/^[a-zA-Z0-9-]{3,80}$/.test(x.id))x.id='';
 return x;
}
function locate(all,x){return all.find(y=>(x.id&&x.id===y.id)||(x.uid&&x.uid===y.uid)||key(y)===key(x))}
function parseICS(raw){
 const rows=[];let skipped=0;
 const parts=raw.replace(/\r?\n[ \t]/g,'').split(/BEGIN:VEVENT\b/i).slice(1);
 for(const part of parts){
  const s=part.split(/END:VEVENT/i)[0].split(/BEGIN:VALARM/i)[0];
  function field(k){return s.match(new RegExp('^'+k+'([^:\\r\\n]*):([^\\r\\n]*)','im'))}
  const start=field('DTSTART'),sum=field('SUMMARY');
  if(!start||!sum||field('RRULE')||field('RECURRENCE-ID')||/^CANCELLED/i.test(field('STATUS')?.[2]||'')){skipped++;continue}
  const m=start[2].trim().match(/^(20\d\d)(\d\d)(\d\d)(?:T(\d\d)(\d\d)(?:\d\d)?(Z)?)?$/i);
  if(!m){skipped++;continue}
  let date=ymd(m[1],m[2],m[3]),time=m[4]?m[4]+':'+m[5]:'';
  const zone=(start[1].match(/TZID="?([^";]+)/i)?.[1]||'').toLowerCase();
  if(!valid(date)||(time&&!clock(time))||!['','europe/london','utc','etc/utc','gmt'].includes(zone)){skipped++;continue}
  if(time&&(m[6]||['etc/utc','utc','gmt'].includes(zone)))({date,time}=uk(new Date(date+'T'+time+':00Z')));
  const title=clean(sum[2].replace(/\\[nN]/g,' ').replace(/\\([,;\\])/g,'$1'));
  if(!title){skipped++;continue}
  const uid=clean(field('UID')?.[2],200);
  if(/^[a-f0-9]{32}@rollo\.local$/.test(uid)&&field('X-ROLLO-TITLE')){
   const read=k=>clean((field(k)?.[2]||'').replace(/\\([,;\\])/g,'$1'));
   rows.push({title:read('X-ROLLO-TITLE'),course:read('X-ROLLO-COURSE'),date,time,source:'Calendar',id:uid.split('@')[0],done:false});
   continue;
  }
  rows.push({title,course:title.match(/\b[A-Z]{4}\d{4}\b/i)?.[0]||'',date,time,source:'Calendar',uid:clean(field('UID')?.[2],200),done:false});
 }
 return {rows,skipped,info:'Calendar entries use the event start. Check that each is a due date. Recurring, cancelled and unsupported events are skipped.'}
}
function parseText(raw){
 if(/(?:password|passcode|one.time code|sessionid|sesskey|moodlesession|auth_token|access_token|BEGIN PRIVATE KEY|https?:\/\/\S+\?[^\s]*?(?:token|key|auth)=)/i.test(raw))throw Error('Use only deadline titles, dates and times. Remove credentials and private links.');
 const timeline=moodleTimeline(raw);
 if(timeline)return timeline;
 const rows=[];let skipped=0;
 const names='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
 const dateRE=/\b(?:(20\d\d)-(\d{1,2})-(\d{1,2})|(\d{1,2})[\/.\-](\d{1,2})[\/.\-](20\d\d)|(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[, ]+\s*(20\d\d))\b/i;
 const timeRE=/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm)?\b/i;
 const lines=raw.split(/\r?\n/).map(v=>clean(v,500)).filter(Boolean);
 let date='',pending=[],hour='';
 function commit(){
  const title=clean(pending.join(' ')).replace(/^[\s|:•–—-]+|[\s|:•–—-]+$/g,'');
  if(title||hour){
   if(title&&date)rows.push({title,course:title.match(/\b[A-Z]{4}\d{4}\b/i)?.[0]||'',date,time:hour,source:'Moodle',done:false});
   else skipped++;
  }
  pending=[];hour='';
 }
 for(let line of lines){
  if(/^(add submission|submit assignment|view (activity|submission)|go to activity|timeline|sort by date|next 30 days|show more)$/i.test(line))continue;
  const m=line.match(dateRE);
  if(m){
   const d=m[1]?ymd(m[1],m[2],m[3]):m[4]?ymd(m[6],m[5],m[4]):ymd(m[9],names.indexOf(m[8].slice(0,3).toLowerCase())+1,m[7]);
   if(date&&pending.length)commit();
   if(!valid(d)){skipped++;date='';pending=[];hour='';continue}
   date=d;
   line=line.replace(m[0],'').replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b,?/ig,'').replace(/\b(due date|due|deadline|at)\b\s*[:,-]?/ig,' ').replace(/^[\s,|:•–—-]+/,'');
  }
  const h=line.match(timeRE);
  if(h){
   if(hour&&pending.length)commit();
   let hh=+h[1];if(h[3])hh=hh%12+(/pm/i.test(h[3])?12:0);
   hour=two(hh)+':'+h[2];line=line.replace(h[0],'');
  }
  line=line.replace(/^[\s|,:•–—-]+|[\s|,:•–—-]+$/g,'');
  if(line)pending.push(line);
  if(m&&pending.length){commit();date=''}
 }
 commit();
 return {rows,skipped,info:'Check against Moodle, especially grouped items. Use a full date with year. Blank time means time unknown. Unrecognised lines can be missed.'}
}
function transfer(raw){
 const data=JSON.parse(raw);
 if(data?.format!=='rollo-1'||!Array.isArray(data.items)||data.items.length>2000)throw Error('Choose a Rollo backup.');
 return {rows:data.items.map(record),skipped:0,info:'Matching records will be replaced only if selected. Items missing from this file stay on this device.'}
}
function calendar(items){
 const escape=s=>s.replace(/\\/g,'\\\\').replace(/[,;]/g,'\\$&');
 const utc=t=>new Date(t).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Rollo//Deadlines 1.0//EN','CALSCALE:GREGORIAN'];
 for(const x of items){
  const when=x.time?'DTSTART:'+utc(instants(x.date,x.time)[0]):'DTSTART;VALUE=DATE:'+x.date.replace(/-/g,'');
  lines.push('BEGIN:VEVENT','UID:'+x.id+'@rollo.local','DTSTAMP:'+utc(Date.now()),when,'X-ROLLO-TITLE:'+escape(x.title),'X-ROLLO-COURSE:'+escape(x.course),'SUMMARY:'+escape((x.course?x.course+' · ':'')+x.title),'END:VEVENT');
 }
 lines.push('END:VCALENDAR');
 return lines.map(line=>{let out='',n=0;for(let c of line){let b=new TextEncoder().encode(c).length;if(n+b>74){out+='\r\n ';n=1}out+=c;n+=b}return out}).join('\r\n')+'\r\n';
}
