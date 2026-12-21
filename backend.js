/* Remplace claude.use('db'|'assets') par Supabase : table qq_docs + bucket qq-receipts */
(function(){
const C=window.QQ_CONFIG, sb=supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
window.QQ_SB=sb;
let user=null;const cache={},subs={};
const snapColl=c=>({docs:Object.entries(cache[c]||{}).map(([id,data])=>({id,data:()=>data}))});
const notify=c=>(subs[c]||[]).forEach(f=>{try{f()}catch(e){console.error(e)}});
async function load(c){const {data,error}=await sb.from('qq_docs').select('id,data').eq('coll',c);if(error)throw error;cache[c]={};data.forEach(r=>cache[c][r.id]=r.data);notify(c)}
async function refreshAll(){for(const c of Object.keys(subs))await load(c).catch(e=>console.warn(e))}
setInterval(()=>{if(document.visibilityState==='visible')refreshAll()},30000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshAll()});
function listen(c,fn,err){(subs[c]=subs[c]||[]).push(fn);if(cache[c])fn();else load(c).catch(e=>err&&err(e))}
const db={
 collection:c=>({onSnapshot:(cb,err)=>listen(c,()=>cb(snapColl(c)),err)}),
 doc:p=>{const i=p.indexOf('/'),c=p.slice(0,i),id=p.slice(i+1);return{
  async set(data){const {error}=await sb.from('qq_docs').upsert({user_id:user.id,coll:c,id,data,updated_at:new Date().toISOString()});if(error)throw error;(cache[c]=cache[c]||{})[id]=data;notify(c)},
  async delete(){const {error}=await sb.from('qq_docs').delete().eq('coll',c).eq('id',id);if(error)throw error;if(cache[c])delete cache[c][id];notify(c)},
  onSnapshot:(cb,err)=>listen(c,()=>{const d=(cache[c]||{})[id];cb({exists:d!==undefined,data:()=>d})},err)}}
};
const assets={async upload(file){const id='f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);const path=user.id+'/'+id+'-'+(file.name||'ticket').replace(/[^\w.\-]+/g,'_');
 const {error}=await sb.storage.from(C.BUCKET).upload(path,file,{contentType:file.type||undefined});if(error)throw error;
 const {data,error:e2}=await sb.storage.from(C.BUCKET).createSignedUrl(path,60*60*24*365*10);if(e2)throw e2;return{id:path,url:data.signedUrl}}};
async function seed(){const {count,error}=await sb.from('qq_docs').select('id',{count:'exact',head:true}).eq('coll','projects');if(error||count)return;
 const rows=Object.entries(window.QQ_SEED_PROJECTS||{}).map(([id,data])=>({user_id:user.id,coll:'projects',id,data}));if(rows.length)await sb.from('qq_docs').upsert(rows)}
function loginUI(){return new Promise(res=>{const o=document.createElement('div');o.id='login';o.innerHTML=`<form><div class="lw">Quont<span>ë</span>nt</div><p>Connecte-toi avec ton compte Plan de route.</p><input type="email" id="lE" placeholder="Email" autocomplete="username" required><input type="password" id="lP" placeholder="Mot de passe" autocomplete="current-password" required><button>Se connecter</button><small id="lM"></small></form>`;document.body.appendChild(o);
 o.querySelector('form').onsubmit=async e=>{e.preventDefault();const m=o.querySelector('#lM');m.textContent='…';const {data,error}=await sb.auth.signInWithPassword({email:o.querySelector('#lE').value.trim(),password:o.querySelector('#lP').value});if(error){m.textContent=error.message;return}o.remove();res(data.user)}})}
let ready=null;
async function ensure(){if(ready)return ready;return ready=(async()=>{const {data}=await sb.auth.getSession();user=data.session?data.session.user:await loginUI();await seed();return true})()}
window.QQ_signOut=async()=>{await sb.auth.signOut();location.reload()};
window.claude={use:async k=>{await ensure();if(k==='db')return db;if(k==='assets')return assets;throw new Error('unknown '+k)}};
})();
