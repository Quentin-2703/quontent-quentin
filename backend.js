/* claude.use('db'|'assets') -> Supabase (table qq_docs) si elle existe, sinon stockage sur le téléphone (IndexedDB).
   Quand la table existe, les données locales y sont envoyées automatiquement une fois. */
(function(){
const C=window.QQ_CONFIG, sb=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
window.QQ_SB=sb;
/* ---- IndexedDB ---- */
const idb=new Promise((res,rej)=>{const r=indexedDB.open('qq',1);r.onupgradeneeded=()=>{r.result.createObjectStore('docs');r.result.createObjectStore('files')};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=async(st,mode,fn)=>{const d=await idb;return new Promise((res,rej)=>{const t=d.transaction(st,mode),s=t.objectStore(st),out=fn(s);t.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);t.onerror=()=>rej(t.error)})};
const L={
 all:()=>tx('docs','readonly',s=>{const o={};const c=s.openCursor();c.onsuccess=()=>{const k=c.result;if(k){o[k.key]=k.value;k.continue()}};return {get result(){return o}}}),
 put:(k,v)=>tx('docs','readwrite',s=>{s.put(v,k)}),
 del:k=>tx('docs','readwrite',s=>{s.delete(k)}),
 putFile:(k,b)=>tx('files','readwrite',s=>{s.put(b,k)}),
 getFile:k=>tx('files','readonly',s=>s.get(k))
};
/* ---- shared cache + listeners ---- */
let mode='local',user=null;const cache={},subs={};
const snapColl=c=>({docs:Object.entries(cache[c]||{}).map(([id,data])=>({id,data:()=>data}))});
const notify=c=>(subs[c]||[]).forEach(f=>{try{f()}catch(e){console.error(e)}});
let localAll=null;
async function load(c){
 if(mode==='cloud'){const {data,error}=await sb.from('qq_docs').select('id,data').eq('coll',c);if(error)throw error;cache[c]={};data.forEach(r=>cache[c][r.id]=r.data)}
 else{localAll=localAll||await L.all();cache[c]={};for(const k in localAll){const i=k.indexOf('/');if(k.slice(0,i)===c)cache[c][k.slice(i+1)]=localAll[k]}}
 notify(c)}
async function refreshAll(){if(mode!=='cloud')return;for(const c of Object.keys(subs))await load(c).catch(e=>console.warn(e))}
setInterval(()=>{if(document.visibilityState==='visible')refreshAll()},30000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshAll()});
function listen(c,fn,err){(subs[c]=subs[c]||[]).push(fn);if(cache[c])fn();else load(c).catch(e=>err&&err(e))}
const db={
 collection:c=>({onSnapshot:(cb,err)=>listen(c,()=>cb(snapColl(c)),err)}),
 doc:p=>{const i=p.indexOf('/'),c=p.slice(0,i),id=p.slice(i+1);return{
  async set(data){if(mode==='cloud'){const {error}=await sb.from('qq_docs').upsert({user_id:user.id,coll:c,id,data,updated_at:new Date().toISOString()});if(error)throw error}else{await L.put(p,data);if(localAll)localAll[p]=data}
   (cache[c]=cache[c]||{})[id]=data;notify(c)},
  async delete(){if(mode==='cloud'){const {error}=await sb.from('qq_docs').delete().eq('coll',c).eq('id',id);if(error)throw error}else{await L.del(p);if(localAll)delete localAll[p]}
   if(cache[c])delete cache[c][id];notify(c)},
  onSnapshot:(cb,err)=>listen(c,()=>{const d=(cache[c]||{})[id];cb({exists:d!==undefined,data:()=>d})},err)}}
};
/* ---- files ---- */
/* a readable preview of each receipt photo, kept in the row itself so Quontënt HQ can show it without loading from Supabase storage */
function mkThumb(src){return new Promise(ok=>{const im=new Image(),own=typeof src!=='string',u=own?URL.createObjectURL(src):src;im.crossOrigin='anonymous';
 im.onload=()=>{try{let out='';for(const [m,q] of [[1400,.72],[1100,.62],[800,.55]]){const k=Math.min(1,m/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);out=cv.toDataURL('image/jpeg',q);if(out.length<360000)break}ok(out)}catch(e){ok('')}finally{if(own)URL.revokeObjectURL(u)}};
 im.onerror=()=>{if(own)URL.revokeObjectURL(u);ok('')};im.src=u})}
window.QQ_thumb=mkThumb;
const shrink=f=>new Promise(res=>{if(!/^image\//.test(f.type||'')){const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(f);return}
 const im=new Image(),u=URL.createObjectURL(f);im.onload=()=>{const m=1600,k=Math.min(1,m/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);URL.revokeObjectURL(u);res(cv.toDataURL('image/jpeg',.82))};im.onerror=()=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(f)};im.src=u});
const assets={async upload(file){const id='f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
 if(mode==='cloud'){const path=user.id+'/'+id+'-'+(file.name||'ticket').replace(/[^\w.\-]+/g,'_');
  const {error}=await sb.storage.from(C.BUCKET).upload(path,file,{contentType:file.type||undefined});if(error)throw error;
  const {data,error:e2}=await sb.storage.from(C.BUCKET).createSignedUrl(path,60*60*24*365*10);if(e2)throw e2;const thumb=/^image\//.test(file.type||'')?await mkThumb(file):'';return{id:path,url:data.signedUrl,thumb}}
 const url=await shrink(file);await L.putFile(id,url);return{id:'local:'+id,url,thumb:''}}};
/* once per session: add the preview to older receipts that have none */
async function backfillThumbs(){if(mode!=='cloud')return;try{const {data,error}=await sb.from('qq_docs').select('id,data').eq('coll','receipts');if(error||!data)return;
 for(const r of data){const f=r.data&&r.data.file;if(!f||!f.url||f.thumb||!/^image\//.test(f.type||'image/'))continue;const t=await mkThumb(f.url);if(!t)continue;
  const nd={...r.data,file:{...f,thumb:t}};await sb.from('qq_docs').update({data:nd,updated_at:new Date().toISOString()}).eq('coll','receipts').eq('id',r.id).eq('user_id',user.id);
  if(cache.receipts&&cache.receipts[r.id]){cache.receipts[r.id]=nd;notify('receipts')}}}catch(e){console.warn('thumbs',e)}}
/* ---- start ---- */
async function seedColl(coll,src){if(!src||!Object.keys(src).length)return;if(mode==='cloud'){const {data}=await sb.from('qq_docs').select('id').eq('coll',coll).limit(1);if(data&&data.length)return}
 else{localAll=localAll||await L.all();if(Object.keys(localAll).some(k=>k.startsWith(coll+'/')))return}
 for(const [id,data] of Object.entries(src))await db.doc(coll+'/'+id).set(data)}
async function seed(){await seedColl('projects',window.QQ_SEED_PROJECTS);await seedColl('rewards',window.QQ_SEED_REWARDS);
 if(mode==='cloud'&&window.QQ_WHO){await sb.from('qq_docs').upsert({user_id:user.id,coll:'meta',id:'profile',data:{who:window.QQ_WHO,email:user.email||''},updated_at:new Date().toISOString()})}}
async function cloudReady(){const {error,status}=await sb.from('qq_docs').select('id').limit(1);return !error&&status<400}
function loginUI(){return new Promise(res=>{const SU=!!window.QQ_SIGNUP,o=document.createElement('div');o.id='login';let up=false;
 const draw=()=>{o.innerHTML=`<form><div class="lw">Quont<span>ë</span>nt</div><p>${up?'Create your account: your email and a password you choose (8+ characters). Save it in your iPhone passwords.':(window.QQ_LOGIN_HINT||'Connecte-toi avec ton compte Plan de route.')}</p><input type="email" id="lE" placeholder="Email" autocomplete="username" required><input type="password" id="lP" placeholder="${up?'Choose a password':'Password'}" autocomplete="${up?'new-password':'current-password'}" minlength="${up?8:1}" required><button>${up?'Create my account':(SU?'Log in':'Se connecter')}</button><small id="lM"></small>${SU?`<a href="#" id="lSw" style="color:var(--mute);text-align:center;font-size:14px">${up?'I already have an account · Log in':'First time? Create your account'}</a>`:''}</form>`;
  if(SU)o.querySelector('#lSw').onclick=e=>{e.preventDefault();up=!up;draw()};
  o.querySelector('form').onsubmit=async e=>{e.preventDefault();const m=o.querySelector('#lM'),em=o.querySelector('#lE').value.trim(),pw=o.querySelector('#lP').value;m.style.color='';m.textContent='…';
   if(up){const {data,error}=await sb.auth.signUp({email:em,password:pw});if(error){m.textContent=error.message;return}if(data.session){o.remove();res(data.user);return}
    up=false;draw();o.querySelector('#lE').value=em;const m2=o.querySelector('#lM');m2.style.color='var(--green)';m2.textContent='Account created. Confirm it with the email you just received (or ask Quentin), then log in here.';return}
   const {data,error}=await sb.auth.signInWithPassword({email:em,password:pw});if(error){m.textContent=/confirm/i.test(error.message)?'Confirm your email first (check your inbox), or ask Quentin.':error.message;return}o.remove();res(data.user)}};
 draw();document.body.appendChild(o)})}
async function pushLocalUp(){const all=await L.all(),keys=Object.keys(all);if(!keys.length)return;
 const rows=keys.map(k=>{const i=k.indexOf('/');return{user_id:user.id,coll:k.slice(0,i),id:k.slice(i+1),data:all[k]}});
 const {error}=await sb.from('qq_docs').upsert(rows);if(!error)for(const k of keys)await L.del(k)}
let ready=null;
function ensure(){return ready=ready||(async()=>{
 let cloud=false;try{cloud=await cloudReady()}catch(e){}
 if(cloud){const {data}=await sb.auth.getSession();user=data.session?data.session.user:await loginUI();mode='cloud';await pushLocalUp().catch(()=>{})}
 await seed();setTimeout(backfillThumbs,2500);return true})()}
window.QQ_mode=()=>mode;
window.QQ_signOut=async()=>{await sb.auth.signOut();location.reload()};
window.claude={use:async k=>{await ensure();if(k==='db')return db;if(k==='assets')return assets;throw new Error('unknown '+k)}};
})();
