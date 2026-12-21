'use strict';
// Validate every incoming collection, including IDs used in rendered controls.
function collection(rows){
 if(!Array.isArray(rows)||rows.length>2000)throw Error('A list must have at most 2,000 deadlines.');
 const ids=new Set();
 return rows.map(row=>{
  const x=record(row);
  if(!x.id||ids.has(x.id)||x.id!==row.id)throw Error('Invalid or repeated deadline ID. Sync paused.');
  ids.add(x.id);return x;
 });
}
const sameRow=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
function reconcile(before,local,remote,decisions={}){
 const base=new Map(collection(before).map(x=>[x.id,x]));
 const left=new Map(collection(local).map(x=>[x.id,x]));
 const right=new Map(collection(remote).map(x=>[x.id,x]));
 // Match independent first imports of the same Moodle activity or calendar entry.
 const fresh=[...right.values()].filter(r=>!base.has(r.id)&&!left.has(r.id));
 for(const [id,x] of [...left]){
  if(base.has(id)||right.has(id))continue;
  const match=fresh.find(r=>x.uid&&x.uid===r.uid)||fresh.find(r=>key(x)===key(r)&&!(x.uid&&r.uid&&x.uid!==r.uid));
  if(match){
   fresh.splice(fresh.indexOf(match),1);
   left.delete(id);
   left.set(match.id,{...x,id:match.id});
  }
 }
 const merged=[],conflicts=[];
 for(const id of new Set([...right.keys(),...left.keys(),...base.keys()])){
  const b=base.get(id),l=left.get(id),r=right.get(id);
  let chosen;
  if(sameRow(l,r)||sameRow(l,b))chosen=r;
  else if(sameRow(r,b))chosen=l;
  else if(decisions[id]==='device')chosen=l;
  else if(decisions[id]==='cloud')chosen=r;
  else {conflicts.push({id,local:l,remote:r});continue}
  if(chosen)merged.push(chosen);
 }
 if(merged.length>2000)throw Error('The merged list exceeds 2,000 items. Reduce it and retry.');
 return {merged,conflicts};
}
