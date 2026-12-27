'use strict';
const $=id=>document.getElementById(id);
const node=(type,text,cls)=>{
  const el=document.createElement(type);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
let initial='',state,draft,current,dirty=false,noticeTimer,page=0,tableRequest=0;
const urls=new Map();
function message(text){
  clearTimeout(noticeTimer);
  $('status').textContent=text;
  noticeTimer=setTimeout(()=>$('status').textContent='',6500);
}
async function call(path,data,binary=false,key){
  const r=await fetch('/api/admin/'+path,{
    method:data?'POST':'GET',
    headers:{'X-Wakal-UI':'1','Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},
    body:data?JSON.stringify(data):undefined,cache:'no-store',redirect:'error'
  });
  if(!r.ok){
    if(r.status===401 && state && !['login','recover','logout'].includes(path)){
      dirty=false;
      location.reload();
    }
    const problem=await r.json().catch(()=>({}));
    throw Error(problem.error||'Не удалось получить данные. Обновите страницу.');
  }
  return binary?r.blob():r.json();
}
function action(fn){
  return async e=>{
    e.preventDefault();
    const target=e.currentTarget;
    if(target.dataset.busy)return;
    target.dataset.busy='1';
    try{
      $('authError').textContent='';
      message('');
      await fn();
    }catch(err){
      if($('accountDialog').open)$('passwordError').textContent=err.message;
      else if($('entry').hidden)message(err.message);
      else $('authError').textContent=err.message;
    }finally{delete target.dataset.busy;}
  };
}
function photoElement(file){
  const img=new Image();
  img.alt='Фото '+file.split('.')[0];
  if(!urls.has(file))urls.set(file,call('preview/'+file,undefined,true).then(blob=>URL.createObjectURL(blob)));
  urls.get(file).then(url=>img.src=url).catch(()=>{img.alt='Ошибка загрузки';urls.delete(file)});
  return img;
}
function applyState(next){
  state=next;
  draft=state.people.map(p=>({...p,cats:state.nominees.filter(n=>n.photo===p.photo).map(n=>n.cat)}));
  current=current||state.categories[0];
  dirty=false;
  $('categories').replaceChildren(...state.categories.map(cat=>{
    const b=node('button',cat);
    b.append(node('b'));
    b.onclick=()=>{current=cat;drawRoster()};
    return b;
  }));
  drawRoster();
}
function update(){
  const counts=state.categories.map((cat,i)=>{
    const count=draft.filter(p=>p.cats.includes(cat)).length+state.nominees.filter(n=>!n.photo&&n.cat===cat).length;
    const button=$('categories').children[i];
    button.lastChild.textContent=count;
    button.setAttribute('aria-pressed',cat===current);
    return count;
  });
  $('sectionTitle').textContent=current+' · Выбрано '+counts[state.categories.indexOf(current)];
  $('summary').textContent='Заполнено номинаций — '+counts.filter(Boolean).length+' из '+counts.length+(dirty?' · Есть изменения':'');
  $('save').disabled=!dirty;
}
function drawRoster(){
  $('cards').replaceChildren(...draft.map(p=>{
    const card=node('div',undefined,'face'), b=node('button'), input=node('input');
    const number=p.photo.split('.')[0];
    const locked=state.nominees.some(n=>n.photo===p.photo && n.cat===current && n.votes>0);
    const mark=node('span');
    const paint=()=>{
      const selected=p.cats.includes(current);
      mark.textContent=selected?'✓':'+';
      b.setAttribute('aria-label','Фото '+number+(p.name?' · '+p.name:''));
      b.setAttribute('aria-pressed',selected);
      b.title=locked?'Уже есть голоса':selected?'Снять отметку':'Выбрать';
    };
    b.disabled=locked;
    b.append(photoElement(p.photo),node('b',number),mark);
    b.onclick=()=>{
      if(p.cats.includes(current))p.cats=p.cats.filter(c=>c!==current);
      else p.cats.push(current);
      dirty=true;paint();update();
    };
    input.value=p.name;
    input.placeholder='Имя';
    input.maxLength=60;
    input.setAttribute('aria-label','Имя для фото '+number);
    input.oninput=()=>{p.name=input.value;dirty=true;paint();update()};
    card.append(b,input);
    paint();
    return card;
  }));
  $('extras').replaceChildren();
  for(const n of state.nominees.filter(n=>!n.photo && n.cat===current)){
    const line=node('div',undefined,'extra'),del=node('button','Удалить');
    del.disabled=!!n.votes;
    del.onclick=action(async()=>{
      if(dirty)throw Error('Сначала сохраните изменения в галерее.');
      if(confirm('Убрать «'+n.name+'» из номинации «'+n.cat+'»?')){
        await changeRoster('delete',{id:n.id});
      }
    });
    line.append(node('span',n.name),del);
    $('extras').append(line);
  }
  $('addto').textContent='Номинация «'+current+'»';
  update();
}
async function changeRoster(path,body){
  $('roster').inert=true;
  try{applyState(await call(path,body));}
  finally{$('roster').inert=false;}
}
$('save').onclick=action(async()=>{
  const missing=draft.findIndex(p=>p.cats.length&&!p.name.trim());
  if(missing!==-1){
    $('cards').children[missing].querySelector('input').focus();
    throw Error('Введите имя для фото '+draft[missing].photo.split('.')[0]);
  }
  await changeRoster('roster',{version:state.version,people:draft});
  message(state.nominees.length?'Состав сохранён. Выбор на сайте обновлён.':'Имена сохранены. Для публикации нажмите на фото в нужной номинации.');
});
$('add').onsubmit=action(async()=>{
  if(dirty)throw Error('Сначала сохраните изменения в галерее.');
  let photo='';
  const file=$('file').files[0],cat=current,name=$('name').value.trim();
  if(file){
    const img=await createImageBitmap(file),cv=document.createElement('canvas'),k=Math.min(1,480/Math.max(img.width,img.height));
    cv.width=Math.round(k*img.width);cv.height=Math.round(k*img.height);
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);img.close();
    photo=cv.toDataURL('image/jpeg',0.78);
  }
  if(dirty||cat!==current)throw Error('Выбор изменился. Проверьте номинацию.');
  await changeRoster('add',{name,cat,photo});
  $('add').reset();message('Номинант добавлен');
});

async function scores(){
  const latest=await call('list');
  const votes=latest.nominees.reduce((sum,n)=>sum+n.votes,0);
  $('total').textContent='Бюллетеней — '+latest.total+' · Голосов — '+votes+' · Обновлено в '+new Date().toLocaleTimeString('ru');
  $('scores').replaceChildren(...latest.categories.map(cat=>{
    const group=node('article'),people=latest.nominees.filter(n=>n.cat===cat);
    const total=people.reduce((s,n)=>s+n.votes,0);
    group.append(node('h3',cat));
    if(!people.length)group.append(node('p','Номинанты ещё не выбраны'));
    for(const n of people){
      const row=node('div',undefined,'result'),label=node('div',n.name),bar=node('progress');
      if(n.photo)row.append(photoElement(n.photo));
      bar.max=total||1;bar.value=n.votes;
      bar.setAttribute('aria-label',n.name);
      label.append(bar);
      const pct=total?Math.round(n.votes*1000/total)/10:0;
      row.append(label,node('b',n.votes+' · '+pct.toLocaleString('ru')+'%'));
      group.append(row);
    }
    return group;
  }));
}
const columns={
  ballots:{id:'№',voter_name:'Кто голосовал',remove:'Действие',submitted_at:'Отправлен'},
  votes:{ballot:'Бюллетень',voter_name:'Кто голосовал',submitted_at:'Отправлен',cat:'Номинация',nominee:'ID',name:'За кого'},
  nominees:{id:'ID',cat:'Номинация',name:'Имя',photo:'Фото'},
  portraits:{photo:'Фото',name:'Имя'}
};
function localTime(timestamp){
  return new Date(timestamp.replace(' ','T')+'Z').toLocaleString('ru');
}
let pendingBallot=null;
const removeDialog=$('removeDialog');
function askRemove(row){
  pendingBallot={id:row.id,version:row.version};
  $('removeTitle').textContent='Удалить бюллетень № '+row.id+'?';
  $('removeVoter').textContent=row.voter_name||'Имя не указано';
  $('removeTime').textContent=localTime(row.submitted_at);
  const choices=Object.entries(row.choices);
  $('removeChoices').replaceChildren(...choices.map(([cat,name])=>{
    const line=node('div');
    line.append(node('dt',cat),node('dd',name));
    return line;
  }));
  const count=choices.length;
  const votes=count===1?'1 голос':count+(count<5?' голоса':' голосов');
  $('removeWarning').textContent='Бюллетень и '+votes+' будут удалены без возможности отмены. Участник сможет снова проголосовать в том же браузере.';
  $('removeError').textContent='';
  removeDialog.showModal();
}
$('cancelRemove').onclick=()=>removeDialog.close();
removeDialog.oncancel=e=>{if($('confirmRemove').disabled)e.preventDefault();};
removeDialog.onclose=()=>{pendingBallot=null;};
$('confirmRemove').onclick=action(async()=>{
  if(!pendingBallot||!removeDialog.open)return;
  $('cancelRemove').disabled=$('confirmRemove').disabled=true;
  $('removeError').textContent='';
  let result;
  try{
    result=await call('ballots/delete',pendingBallot);
  }catch(error){
    $('removeError').textContent=error.message;
    return;
  }finally{
    $('cancelRemove').disabled=$('confirmRemove').disabled=false;
  }
  removeDialog.close();
  const notice='Бюллетень № '+result.id+' удалён. Удалено голосов — '+result.removed+'.';
  $('data').replaceChildren();
  try{
    const [latest]=await Promise.all([call('list'),showTable(page)]);
    if(!dirty)applyState(latest);
    else{
      // Keep unsaved edits to the roster and refresh only the vote locks.
      const counts=new Map(latest.nominees.map(n=>[n.id,n.votes]));
      for(const n of state.nominees)n.votes=counts.get(n.id)??n.votes;
      drawRoster();
    }
    message(notice);
  }catch{
    message(notice+' Обновите страницу, чтобы увидеть изменения.');
  }
});
async function showTable(index){
  const table=$('table').value, seq=++tableRequest;
  const {rows,total}=await call('table?table='+table+'&page='+index);
  if(seq!==tableRequest)return;
  if(index>0 && !rows.length)return showTable(Math.max(0,Math.ceil(total/25)-1));
  page=index;
  const header=node('tr'),head=node('thead'),tbody=node('tbody');
  const cats=table==='ballots'?state.categories:[];
  for(const title of [...Object.values(columns[table]),...cats])header.append(node('th',title));
  head.append(header);
  for(const data of rows){
    const tr=node('tr');
    for(const col of Object.keys(columns[table])){
      const td=node('td');
      if(col==='remove'){
        const remove=node('button','Удалить','removeBallot');
        remove.type='button';
        remove.setAttribute('aria-label','Удалить бюллетень № '+data.id);
        remove.setAttribute('aria-haspopup','dialog');
        remove.onclick=()=>askRemove(data);
        td.append(remove);
      }
      else if(col==='submitted_at')td.append(node('time',localTime(data[col])));
      else td.textContent=data[col]||'—';
      tr.append(td);
    }
    for(const cat of cats)tr.append(node('td',data.choices[cat]||'—'));
    tbody.append(tr);
  }
  $('data').replaceChildren(head,tbody);
  $('range').textContent=total?(page*25+1)+'–'+(page*25+rows.length)+' из '+total:'Пока нет записей';
  $('prev').disabled=!page;
  $('next').disabled=page*25+rows.length>=total;
}
$('backup').onclick=action(async()=>{
  $('backup').disabled=true;
  try{
    const blob=await call('backup',{},true);
    const link=node('a');
    link.href=URL.createObjectURL(blob);
    link.download='wakal-'+new Date().toISOString().replace(/[:.]/g,'-')+'.db';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }finally{$('backup').disabled=false;}
});
function selectView(id){
  for(const [key,view] of Object.entries({edit:'roster',tally:'results',browse:'database'})){
    $(key).setAttribute('aria-pressed',key===id);
    $(view).hidden=key!==id;
  }
}
$('edit').onclick=()=>selectView('edit');
$('tally').onclick=action(async()=>{selectView('tally');await scores()});
$('browse').onclick=action(async()=>{selectView('browse');await showTable(0)});
$('refresh').onclick=action(scores);
$('reload').onclick=action(()=>showTable(0));
$('table').onchange=action(()=>showTable(0));
$('prev').onclick=action(()=>showTable(page-1));
$('next').onclick=action(()=>showTable(page+1));
function loginMode(key){
  $('authError').textContent='';
  $('signin').hidden=key;
  $('recovery').hidden=!key;
  $('recovery').reset();$('signin').reset();
  if(key)$('key').focus();
}
function clearInitial(){
  initial='';
  $('credentials').hidden=true;
  $('initialValue').hidden=true;
  $('initialValue').textContent='';
}
function showPanel(next){
  applyState(next);
  document.body.classList.remove('locked');
  $('entry').hidden=true;
  $('panel').hidden=$('tools').hidden=$('nav').hidden=false;
  $('credentials').hidden=!initial;
  if(location.hash==='#recovery')history.replaceState({},'',location.pathname);
}
$('useKey').onclick=()=>loginMode(true);
$('usePassword').onclick=()=>loginMode(false);
$('reveal').onclick=()=>{
  const hide=$('password').type==='text';
  $('password').type=hide?'password':'text';
  $('reveal').textContent=hide?'Показать':'Скрыть';
};
$('signin').onsubmit=action(async()=>{
  const button=$('signin').querySelector('.primary');
  button.disabled=true;
  try{
    await call('login',{username:$('username').value.trim(),password:$('password').value});
    $('signin').reset();
    $('password').type='password';
    showPanel(await call('list'));
  }finally{button.disabled=false;}
});
$('recovery').onsubmit=action(async()=>{
  const key=$('key').value.trim();
  $('key').value='';
  const result=await call('recover',{},false,key);
  initial=result.initial||'';
  showPanel(await call('list'));
  if(!initial)message('Для смены пароля нажмите «Пароль».');
});
$('showInitial').onclick=()=>{
  const show=$('initialValue').hidden;
  $('initialValue').textContent=show?initial:'';
  $('initialValue').hidden=!show;
  $('showInitial').textContent=show?'Скрыть пароль':'Показать пароль';
};
$('account').onclick=$('changeInitial').onclick=action(async()=>{
  const session=await call('session');
  if(!session.loggedIn)throw Error('Войдите заново.');
  $('oldLabel').hidden=session.recovery;
  $('oldPassword').required=!session.recovery;
  $('passwordError').textContent='';
  $('accountDialog').showModal();
});
$('cancelPassword').onclick=()=>$('accountDialog').close();
$('accountDialog').onclose=()=>$('setPassword').reset();
$('setPassword').onsubmit=action(async()=>{
  if($('newPassword').value!==$('repeatPassword').value)throw Error('Пароли не совпадают.');
  await call('password',{current:$('oldPassword').value,password:$('newPassword').value});
  clearInitial();
  $('accountDialog').close();
  message('Пароль изменён. На остальных устройствах нужно войти заново.');
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
$('logout').onclick=action(async()=>{
  if(dirty && !confirm('Выйти без сохранения изменений?'))return;
  await call('logout',{});
  clearInitial();
  dirty=false;
  location.reload();
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function resume(){
  if(location.hash==='#recovery'){loginMode(true);return;}
  const session=await call('session');
  if(session.loggedIn && !state)showPanel(await call('list'));
}
resume().catch(err=>{$('authError').textContent=err.message});
