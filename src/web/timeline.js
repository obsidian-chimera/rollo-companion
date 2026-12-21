'use strict';
// Moodle places dates and times outside the activity. Never parse a title as a timestamp.
const heading=/^(?:(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+)?(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)[, ]+\s*(20\d\d)$/i;
const slot=/^([01]?\d|2[0-3]):([0-5]\d)(?:\s*(am|pm))?$/i;
const detail=/^(.+?)\s*[·•|]\s*([a-z]{4}\d{4}[a-z]?)\s*(?::|[-–—])?\s*(.*)$/i;
const dueKind=/\b(?:clos(?:e|es|ing)|due|deadline|ends?)\b/i;
function moodleTimeline(raw){
 const lines=raw.split(/\r\n?|\n/).map(s=>clean(s,2000).replace(/^#{1,6}\s+/,'').replace(/\*\*/g,'').trim()).filter(Boolean);
 if(!lines.some(s=>detail.test(s)||/\]\(https:\/\/moodle\.ucl\.ac\.uk\/mod\//i.test(s)))return null;
 const rows=[],warnings=[];
 let date='',time='',parts=[],badDate=false;
 function flush(meta){
  const active=time||parts.length;
  const text=parts.join(' ');
  const md=text.match(/^\[(.+)\]\((https:\/\/moodle\.ucl\.ac\.uk\/mod\/[a-z0-9_]+\/view\.php\?[^\s)]+)(?:\s+.*)?\)$/i);
  const title=clean(md?md[1].replace(/\\([\[\]()])/g,'$1'):text);
  const url=md?new URL(md[2]):null;
  const id=url?.searchParams.get('id');
  let warning='';
  if(meta&&!dueKind.test(meta[1]))warning='Skipped a non-deadline activity';
  else if(!date||!time||!title||(!meta&&!md)||(!md&&/https?:\/\//.test(text)))warning='Incomplete Timeline entry';
  else if(instants(date,time).length!==1)warning='Ambiguous time at a UK clock change';
  if(warning){if(active||meta)warnings.push(warning+(title?' · '+title.slice(0,65):''))}
  else{
   const uid=/^[1-9]\d{0,12}$/.test(id)?'ucl-cm:'+id:'';
   const note=[];
   if(/\b(?:only for|approved students|EC\/RAA|extension only|approved extension)\b/i.test(title))note.push('Restricted audience. Include only if this applies to you.');
   if(badDate)note.push('Weekday differs from the date. Verify the heading.');
   const years=title.match(/\b20\d\d\b/g)||[];
   if(years.some(y=>y!==date.slice(0,4)))note.push('Year in title differs from the Timeline date.');
   const printed=title.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
   if(printed&&two(printed[1])+':'+printed[2]!==time)note.push('Time in title differs from the Timeline time.');
   if(!meta)note.push('Module information is missing. Verify this deadline.');
   rows.push({title,course:meta?meta[2].toUpperCase():'',courseName:clean(meta?.[3],140),kind:clean(meta?.[1],50),
    date,time,source:'Moodle',uid,done:false,review:note.join(' ')});
  }
  time='';parts=[];
 }
 for(const line of lines){
  const m=line.match(heading);
  if(m){
   if(time||parts.length)flush();
   const month='january february march april may june july august september october november december'.split(' ').indexOf(m[3].toLowerCase())+1;
   date=ymd(m[4],month,m[2]);if(!valid(date))date='';
   badDate=date&&m[1]&&new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'}).toLowerCase()!==m[1].toLowerCase();
   continue;
  }
  const t=line.match(slot);
  if(t){
   if(time||parts.length)flush();
   let h=+t[1];
   if(t[3]){
    if(h<1||h>12){warnings.push('Invalid time');continue}
    h=h%12+(/pm/i.test(t[3])?12:0);
   }
   time=two(h)+':'+t[2];continue;
  }
  const meta=line.match(detail);
  if(meta){flush(meta);continue}
  if(/^(?:add submission|submit assignment|view activity|go to activity|show more|attempt quiz|view submission)$/i.test(line))continue;
  if(/^(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/i.test(line)||/^(?:today|tomorrow|yesterday)$/i.test(line)){
   if(time||parts.length)flush();
   date='';continue;
  }
  if(time)parts.push(line);
 }
 if(time||parts.length)flush();
 return {rows,skipped:warnings.length,warnings,info:'Dates use Timeline headings and London time. Check any flagged entries before saving.'};
}
function legacyId(x){
 const m=x.title.match(/https:\/\/moodle\.ucl\.ac\.uk\/mod\/[a-z0-9_]+\/view\.php\?id=(\d+)(?=[\s)&"])/i);
 return m?'ucl-cm:'+m[1]:'';
}
function moodleMatch(list,x){
 if(x.uid){
  const direct=list.find(y=>y.uid===x.uid);
  if(direct)return direct;
  // Some 0.1 records retained a truncated Markdown link in the editable title.
  const legacy=list.find(y=>!y.uid&&y.source==='Moodle'&&legacyId(y)===x.uid);
  if(legacy)return legacy;
 }
 const norm=v=>clean(v).toLowerCase().replace(/[–—]/g,'-');
 const identity=y=>!(x.uid&&y.uid&&x.uid!==y.uid&&y.uid.startsWith('ucl-cm:'))&&norm(x.title)===norm(y.title);
 return list.find(y=>identity(y)&&stamp(x)===stamp(y)&&(!y.course||!x.course||norm(y.course)===norm(x.course)))||
  list.find(y=>identity(y)&&x.course&&norm(x.course)===norm(y.course)&&y.source==='Moodle'&&(!x.uid||!y.uid));
}
function planPaste(rows,saved){
 const fresh=[],seen=[];let skipped=0;
 for(const x of rows){
  const batch=moodleMatch(seen,x);
  if(batch){
   if(stamp(batch)!==stamp(x))throw Error('Conflicting dates for '+x.title+'. Check Moodle and keep the correct entry.');
   skipped++;continue;
  }
  seen.push(x);
  const found=moodleMatch(saved,x);
  if(found&&stamp(found)===stamp(x)&&!legacyId(found)){skipped++;continue}
  fresh.push({...x,previous:found?.id||''});
 }
 return {rows:fresh,duplicates:skipped};
}
