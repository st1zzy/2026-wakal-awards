// Used by the voting page and the standalone gallery. Keep the dialog styles
// separate from the host page, including the voting form's dialog styles.
const portraitViewer = (() => {
 const host = document.createElement('div')
 document.body.append(host)
 const root = host.attachShadow({mode:'open'})
 root.innerHTML = `<style>
*{box-sizing:border-box}
:host{font:normal 16px/normal Georgia,"Times New Roman",serif;color-scheme:dark;--parchment:#fff1d5;--wax:#550f1b;--ink:#11090d;--gold:#e5bc78;--bronze:#805334;--body:Georgia,"Times New Roman",serif;--display:"Palatino Linotype","Book Antiqua",Georgia,serif;--plain:"Segoe UI",Arial,sans-serif}
a,button{border:0;border-radius:0;color:inherit;cursor:pointer;font:inherit;background:none;text-decoration:none;padding:0;touch-action:manipulation}
:focus-visible{outline:2px solid #fff1b3;outline-offset:3px}
[hidden]{display:none!important}
svg{display:block;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;width:21px;height:21px;flex:none}
h1,h2,p,blockquote{margin:0}
dialog{padding:0;background:#190d12;color:var(--parchment);border:1px solid var(--bronze);width:min(96vw,1190px,calc(100dvh + 380px));max-width:96vw;max-height:96dvh;box-shadow:0 15px 90px #030001ab;overflow:auto;overscroll-behavior:contain;scrollbar-color:var(--bronze) #150610;scrollbar-width:thin}
dialog::backdrop{background:#070406e6;backdrop-filter:blur(8px)}
.layout{display:grid;grid-template-columns:min(54%,calc(96dvh - 3px)) 1fr;align-items:center}
.visual{position:relative;align-self:center}
.visual img{display:block;width:100%;height:auto;aspect-ratio:1;object-fit:contain}
.controls{display:flex;align-items:center;position:absolute;gap:8px;bottom:13px;left:13px;right:13px}
.control{display:inline-flex;align-items:center;gap:8px;justify-content:center;min-width:40px;min-height:40px;border:1px solid #e4c08988;border-radius:50%;background:#0c060acf;color:#ffebc1;transition:background .2s}
.control:hover{background:var(--wax);border-color:#ffdc9d}
.control svg{width:19px;height:19px}
.controls #zoom{margin-left:auto}
#compare{border-radius:2px;padding:0 12px;font:14px var(--plain)}
.close{position:absolute;z-index:2;top:12px;right:12px}
.copy{align-self:stretch;display:flex;flex-direction:column;padding:23px clamp(22px,3.1vw,50px) 17px;background:radial-gradient(ellipse at 2% -10%,#481721,transparent 67%),#180c10;justify-content:center;min-width:0}
.copy h2{font:normal clamp(34px,3.55vw,55px)/1.05 var(--display);letter-spacing:-.032em;margin:0 32px 5px 0}
#role{font:italic clamp(19px,1.8vw,28px)/1.08 var(--body);color:#efc887;text-wrap:balance}
.kind{margin:11px 0 18px;color:#d6b4a4;font:14px/1.35 var(--plain)}
#story{font:clamp(16px,1.17vw,19px)/1.45 var(--body);color:#efdfce}
#story p+p{margin-top:.65em}
.relic{display:flex;gap:10px;align-items:center;color:#eac283;font:15px/1.3 var(--plain);margin:19px 0}
.relic svg{height:24px;width:20px}
blockquote{font:italic clamp(17px,1.5vw,22px)/1.32 var(--body);color:#f7e5c9;border-left:2px solid #9c6547;padding-left:15px}
#aside{font:14px/1.3 var(--plain);color:#dab9a8;padding-top:8px}
nav{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:23px;padding-top:13px;border-top:1px solid #b3824e5e}
nav span{color:#dcc5a6;font:14px var(--plain);letter-spacing:.1em;font-variant-numeric:tabular-nums}
#picture{width:min(96vw,95dvh);max-height:96dvh;background:#0d0609}
#full{width:100%;height:auto;display:block}
@media(min-width:700px) and (max-width:975px){
 .layout{grid-template-columns:47% 1fr;grid-template-rows:auto 1fr;grid-template-areas:"art text" "name text";background:radial-gradient(ellipse at 14% 106%,#4b101c,transparent 61%),#190c11}
 .copy{display:contents}
 .visual{grid-area:art}
 .title-block{grid-area:name;align-self:center;text-align:center;padding:17px 10px 15px}
 .title-block h2{margin:0 0 4px;font-size:clamp(29px,4.5vw,42px)}
 #role{font-size:clamp(18px,2.6vw,23px);line-height:1.15}
 .kind{font-size:13px;margin:9px 0 0}
 .lore{grid-area:text;align-self:stretch;display:flex;flex-direction:column;justify-content:center;padding:54px 22px 15px;background:linear-gradient(155deg,#3a141c,#170b0e 70%);border-left:1px solid #a671484f}
 .close{top:9px;right:10px}
 .relic{margin:16px 0}
 nav{margin-top:18px}
}
@media(max-width:699px){
 dialog{width:min(96vw,610px)}
 .layout{display:block}.copy{padding:21px 24px 15px}.copy h2{margin:0 0 5px}
 .visual{max-width:min(100%,56dvh);margin:auto}
 .kind{margin:8px 0 14px}.relic{margin:15px 0}nav{margin-top:16px;padding-top:10px}
 #portrait .close{position:sticky;float:right;top:10px;right:10px;margin:10px 10px -50px -52px}
}
@media(max-width:650px){.copy{padding:19px 17px 14px}}
@media(max-height:560px) and (orientation:landscape){.layout{display:grid;grid-template-columns:44% 1fr}.visual{position:sticky;align-self:start;top:0;max-width:100%}dialog{width:96vw}.copy{padding:14px 20px}.copy h2{font-size:28px;margin-right:36px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<dialog id="portrait" aria-labelledby="hero role">
<button class="control close" aria-label="Закрыть" title="Закрыть" autofocus><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></svg></button>
<div class="layout">
<div class="visual">
<img id="photo" alt="" width="1254" height="1254">
<div class="controls">
<button id="compare" class="control" hidden>Показать оригинал</button>
<button id="zoom" class="control" title="Увеличить" aria-label="Увеличить портрет"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6M4 14v6h6"/></svg></button>
<a id="save" class="control" aria-label="Скачать портрет" title="Скачать портрет" download><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v12m5-5-5 5-5-5M4 15v5h16v-5"/></svg></a>
</div>
</div>
<article class="copy">
<div class="title-block"><h2 id="hero" aria-live="polite"></h2>
<p id="role"></p><p id="kind" class="kind"></p></div>
<div class="lore"><div id="story"><p id="biography"></p><p id="twist"></p></div>
<div class="relic" title="Артефакт"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 1 6 10l6 13 6-13zM6 10h12m-6 0v11M1 5l2 3m20-3-2 3"/></svg><span id="relic"></span></div>
<blockquote><span id="quote"></span><p id="aside" hidden></p></blockquote>
<nav aria-label="Листать персонажей"><button id="prev" class="control" aria-label="Предыдущий портрет"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M19 12H5m6 6-6-6 6-6"/></svg></button><span id="counter"></span><button id="next" class="control" aria-label="Следующий портрет"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12H19m-6-6 6 6-6 6"/></svg></button></nav></div>
</article>
</div>
</dialog>
<dialog id="picture" aria-label="Портрет крупным планом"><button class="control close" aria-label="Закрыть увеличенный портрет" title="Закрыть" autofocus><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M5 19 19 5"/></svg></button><img alt="" id="full"></dialog>
`

 const el = id => root.getElementById(id)
 const panel=el('portrait'), img=el('photo'), compare=el('compare'), save=el('save'), picture=el('picture')
 let people=[], current=0, source, original=false
 function view(isOriginal){
   const p=people[current]
   original=isOriginal
   img.src=original?source.src:p.full||p.photo
   img.alt=original?p.name+' до преображения':[p.name,p.role].filter(Boolean).join(' — ')
   compare.textContent=original?'Показать образ':'Показать оригинал'
   save.hidden=original
 }
 function show(n){
   current=(n+people.length)%people.length
   const person=people[current]
   const {name,role,kind,story,twist,relic,quote,aside}=person
   el('hero').textContent=name
   el('role').textContent=role
   el('kind').textContent=kind||''
   el('biography').textContent=story||''
   el('twist').textContent=twist||''
   el('relic').textContent=relic||''
   el('relic').parentElement.hidden=!relic
   el('quote').textContent=quote?'«'+quote+'»':''
   el('quote').parentElement.hidden=!quote
   el('aside').hidden=!aside
   el('aside').textContent=aside||''
   el('counter').textContent=String(current+1).padStart(2,'0')+' / '+people.length
   el('counter').parentElement.hidden=people.length<2
   view(false)
   save.href=img.src
   save.download=[name,role].filter(Boolean).join(' — ')+(person.full?'.jpg':'.png')
   compare.hidden=true
   source=null
   if(person.original){
     const probe=source=new Image()
     probe.onload=()=>{if(source===probe)compare.hidden=false}
     probe.src=person.original
   }
   if(!panel.open){
     document.documentElement.classList.add('viewing-portrait')
     panel.showModal()
   }
   panel.scrollTop=0
 }
 panel.addEventListener('close',()=>{
   if(panel.open)return
   document.documentElement.classList.remove('viewing-portrait')
   people=[]
   source=null
 })
 el('prev').onclick=()=>show(current-1)
 el('next').onclick=()=>show(current+1)
 compare.onclick=()=>view(!original)
 el('zoom').onclick=()=>{
   el('full').src=img.src
   el('full').alt=img.alt
   picture.showModal()
 }
 el('full').onclick=()=>picture.close()
 root.querySelectorAll('dialog').forEach(d=>{
   d.querySelector('.close').onclick=()=>d.close()
   d.addEventListener('click',e=>{
     if(e.target!==d)return
     const r=d.getBoundingClientRect()
     if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()
   })
 })
 panel.addEventListener('keydown',e=>{
   if(e.key==='ArrowLeft')show(current-1)
   if(e.key==='ArrowRight')show(current+1)
 })
 let start
 img.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true})
 img.addEventListener('touchend',e=>{
   if(!start)return
   const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
   start=null
   if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5)show(current+(dx>0?-1:1))
 },{passive:true})
 return {
   get active(){return panel.open},
   open(members,index){
     if(!members[index])return
     people=members
     show(index)
   }
 }
})()
