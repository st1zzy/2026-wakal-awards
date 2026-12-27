const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {randomBytes} = require('node:crypto');
const key=randomBytes(32).toString('hex');
test('Управление, выдача фото, атомарность и сохранность бюллетеней',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wakal-test-'));
  let proc,url,adminUrl;
  async function start(){
    proc=spawn(process.execPath,['server.cjs'],{cwd:__dirname,env:{...process.env,
      ADMIN_KEY:key,DB_PATH:path.join(dir,'test.db'),PORT:'0',ADMIN_PORT:'0',LOCAL:'1'},stdio:['ignore','pipe','inherit']});
    const [data]=await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('startup failed')})]);
    [url,adminUrl]=String(data).trim().split(' ').slice(-2).map(port=>'http://127.0.0.1:'+port);
  }
  async function stop(){
    if(!proc || proc.exitCode!==null || proc.signalCode) return;
    const done=once(proc,'exit');proc.kill();await done;
  }
  t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true})});
  await start();
  const admin={Authorization:'Bearer '+key};
  const read=(p,headers={})=>fetch((p.startsWith('/api/admin/')?adminUrl:url)+p,{headers});
  const post=(p,body,headers={})=>fetch((p.startsWith('/api/admin/')?adminUrl:url)+p,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  const overview=async()=> (await read('/api/admin/list',admin)).json();
  assert.doesNotMatch(await (await read('/')).text(),/Админка|supabase|id="adm"/);
  assert.equal((await read('/api/admin/list')).status,401);
  assert.equal((await read('/_backup/portrait-originals/00.png')).status,404);
  assert.equal((await read('/server.cjs')).status,404);
  for(const p of ['/admin','/admin.js','/api/admin/list','/api/admin/table','/api/admin/backup']){
    assert.equal((await fetch(url+p,{headers:admin})).status,404);
  }
  assert.equal((await fetch(adminUrl+'/api/ballot')).status,404);
  assert.match(await (await fetch(adminUrl+'/')).text(), /Wakal Awards/);
  const ui={'X-Wakal-UI':'1'};
  const authPost=(op,fields={},h={})=>post('/api/admin/'+op,fields,{...ui,...h});
  const sid=r=>({Cookie:r.headers.get('set-cookie').split(';')[0]});
  assert.equal((await fetch(url+'/api/admin/login')).status,404);
  assert.equal((await authPost('recover')).status,401);
  assert.equal((await authPost('recover',{}, {...admin,Origin:'https://other.example'})).status,403);
  const owner=await authPost('recover',{},admin);
  assert.equal(owner.status,200);
  const recovery=sid(owner);
  const {initial}=await owner.json();
  assert.ok(initial && initial.length>=20);
  assert.equal((await (await authPost('recover',{},admin)).json()).initial,undefined);
  assert.equal((await read('/api/admin/list',recovery)).status,200);
  assert.equal((await post('/api/admin/login',{username:'admin',password:initial})).status,403);
  assert.equal((await authPost('login',{username:'admin',password:'bad'})).status,401);
  const credentials={username:'admin',password:initial};
  const mobileLogin=await authPost('login',credentials);
  assert.equal(mobileLogin.status,200);
  assert.match(mobileLogin.headers.get('set-cookie'),/HttpOnly; SameSite=Strict; Max-Age=2592000/);
  const mobile=sid(mobileLogin);
  assert.equal((await read('/api/admin/list',mobile)).status,200);
  assert.equal((await post('/api/admin/backup',{},mobile)).status,403);
  assert.equal((await authPost('password',{password:'short'},recovery)).status,400);
  assert.equal((await authPost('password',{password:initial,current:'wrong'},mobile)).status,403);
  const replacement=randomBytes(24).toString('hex');
  const change=await authPost('password',{password:replacement,current:initial},mobile);
  assert.equal(change.status,200);
  assert.equal((await read('/api/admin/list',recovery)).status,401);
  assert.equal((await read('/api/admin/list',mobile)).status,401);
  assert.equal((await authPost('login',credentials)).status,401);
  const again=await authPost('login',{username:'admin',password:replacement});
  assert.equal(again.status,200);
  const renewed=sid(again);
  assert.equal((await authPost('logout',{},sid(change))).status,200);
  assert.equal((await read('/api/admin/list',sid(change))).status,401);
  const state=await overview();
  const {categories,people}=state;
  assert.equal(people.length,11);
  assert.deepEqual(people.map(p=>p.photo.split('.')[0]),['00','01','02-left','03','04','05','08','09','10','11','12']);
  assert.equal((await read('/api/admin/preview/'+people[0].photo)).status,401);
  assert.ok((await (await read('/api/admin/preview/'+people[0].photo,admin)).arrayBuffer()).byteLength>3000);
  assert.equal((await read('/api/admin/table?table=votes')).status,401);
  assert.equal((await read('/api/admin/table?table=sqlite_master',admin)).status,400);
  assert.equal((await post('/api/admin/backup',{})).status,401);
  assert.deepEqual((await (await read('/api/ballot')).json()).nominees,[]);
  assert.match(await (await read('/')).text(),/href="\/gallery"/);
  const gallery=async()=>{
    const res=await read('/gallery');
    assert.equal(res.status,200);
    const page=await res.text();
    assert.doesNotMatch(page,/_backup|assets\/portraits|local-preview-start/);
    assert.doesNotMatch(page,/class="card[ "]/);
    assert.doesNotMatch(page,/Амирлан/);
    return JSON.parse(page.match(/<script type="application\/json" id="cast">([\s\S]*?)<\/script>/)[1]);
  };
  assert.deepEqual(await gallery(),[]);
  assert.deepEqual((await (await read('/api/ballot')).json()).characters,[]);
  assert.match(await (await read('/')).text(),/src="\/portrait\.js"/);
  assert.match(await (await read('/gallery/')).text(),/src="\/portrait\.js"/);
  assert.match((await read('/portrait.js')).headers.get('content-type'),/javascript/);
  assert.equal((await read('/gallery/portraits/09.png')).status,404);
  assert.equal((await read('/photo/1/full')).status,404);
  const roster=(version=state.version)=>post('/api/admin/roster',{version,people},admin);
  people.forEach(p=>p.cats=[]);
  people[0].cats=[categories[0],categories[1]];
  assert.equal((await roster()).status,400);
  people[0].name='A';
  people[1].name='A'; people[1].cats=[categories[0]];
  assert.equal((await roster()).status,409);
  assert.deepEqual((await overview()).nominees,[]);
  people[1].name='B';
  people[2].name='Private';
  assert.equal((await roster()).status,200);
  assert.equal((await roster()).status,409);
  assert.equal((await overview()).nominees.length,3);
  const characters=await gallery();
  assert.deepEqual(characters.map(p=>p.id),['00','01']);
  for (const p of characters) {
    assert.match(p.photo,/^\/photo\/\d+\?v=[a-f0-9]{12}$/);
    assert.match(p.full,/^\/photo\/\d+\/full\?v=[a-f0-9]{12}$/);
    assert.equal((await read(p.full)).headers.get('content-type'),'image/png');
  }
  assert.doesNotMatch(await (await read('/api/ballot')).text(),/Private|\.png|\.jpg/);
  assert.equal(categories.length,6);
  const add=(name,i=0)=>post('/api/admin/add',{name,cat:categories[i]},admin);
  for (const [n,i] of [['D',1]])assert.equal((await add(n,i)).status,200);
  assert.equal((await add('A')).status,409);
  const startVote=await read('/api/ballot');
  const browser={Cookie:startVote.headers.get('set-cookie').split(';')[0]};
  const {nominees,characters:ballotCharacters}=await startVote.json();
  assert.deepEqual(ballotCharacters,characters);
  assert.deepEqual(nominees.filter(n=>n.name==='A').map(n=>n.character),['00','00']);
  assert.equal(nominees.find(n=>n.name==='B').character,'01');
  assert.equal(nominees.find(n=>n.name==='D').character,undefined);
  assert.equal(nominees.length,4);
  assert.ok((await (await read(nominees[0].photo)).arrayBuffer()).byteLength>3000);
  const vote=nominees=>post('/api/votes',{nominees,voterName:'  Әли   Жан-Омар  '},browser);
  for(const voterName of [undefined,null,1,[],{},'','   ','\u200b','123','<i>name</i>','A'.repeat(61)]){
    assert.equal((await post('/api/votes',{nominees:[1],voterName},browser)).status,400);
  }
  for(const ids of [[],[1,3],[1,888]])assert.equal((await vote(ids)).status,400);
  assert.equal((await overview()).total,0);
  assert.deepEqual((await Promise.all([vote([1,2]),vote([1,2])])).map(r=>r.status).sort(),[200,409]);
  await stop();await start();
  assert.equal((await read('/api/admin/list',renewed)).status,200);
  assert.equal((await authPost('login',{username:'admin',password:replacement})).status,200);
  assert.equal((await vote([2])).status,409);
  const after=await (await read('/api/ballot',browser)).json();
  assert.equal(after.sent,true);
  assert.equal(after.votes.length,2);
  assert.doesNotMatch(JSON.stringify(after),/Әли|voter_name|voterName/);
  assert.doesNotMatch(await (await read('/api/ballot')).text(),/Әли|voter_name|voterName/);
  assert.equal((await (await read('/api/ballot')).json()).votes.length,0);
  assert.equal((await overview()).total,1);
  const next=await overview();
  assert.equal(next.people[2].name,'Private');
  people[0].cats=[categories[1]];
  assert.equal((await roster(next.version)).status,409);
  assert.equal((await overview()).nominees.length,4);
  people[0].cats=[categories[0],categories[1]];
  people[0].name='B';people[1].name='A';
  assert.equal((await roster(next.version)).status,200);
  assert.equal((await overview()).nominees.find(n=>n.id===1).votes,1);
  const table=async name=>(await read('/api/admin/table?table='+name,admin)).json();
  assert.deepEqual((await table('ballots')).rows[0].choices,{[categories[0]]:'B',[categories[1]]:'B'});
  assert.equal((await table('ballots')).rows[0].voter_name,'Әли Жан-Омар');
  assert.deepEqual((await table('votes')).rows.map(row=>row.voter_name),['Әли Жан-Омар','Әли Жан-Омар']);
  assert.equal((await table('votes')).total,2);
  assert.equal((await table('nominees')).total,4);
  assert.equal((await table('portraits')).total,11);
  const copy=await post('/api/admin/backup',{},admin);
  assert.equal(copy.status,200);
  const file=path.join(dir,'copy.db');
  fs.writeFileSync(file,Buffer.from(await copy.arrayBuffer()));
  const snapshot=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true});
  assert.equal(snapshot.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(snapshot.prepare('SELECT count(*) AS n FROM votes').get().n,2);
  assert.equal(snapshot.prepare('SELECT voter_name FROM ballots').get().voter_name,'Әли Жан-Омар');
  assert.equal(snapshot.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('sessions','account')").get().n,0);
  snapshot.close();
  for(let i=0;i<8;i++)assert.equal((await authPost('login',{username:'admin',password:'invalid'})).status,401);
  assert.equal((await authPost('login',credentials)).status,429);
  assert.equal((await post('/api/admin/delete',{id:1},admin)).status,409);
  assert.equal((await post('/api/admin/delete',{id:4},admin)).status,200);

  // A ballot is a single unit in the admin UI, even when it has several votes.
  const other=sid(await read('/api/ballot'));
  assert.equal((await post('/api/votes',{nominees:[3],voterName:'Другой'},other)).status,200);
  const [keep,target]=(await table('ballots')).rows;
  const endpoint='/api/admin/ballots/delete';
  const remove=(data,h=renewed)=>authPost('ballots/delete',data,h);
  const choice={id:target.id,version:target.version};
  assert.ok(!('voter' in target));
  assert.equal((await fetch(url+endpoint,{method:'POST',headers:admin})).status,404);
  assert.equal((await read(endpoint,admin)).status,404);
  assert.equal((await remove(choice,{})).status,401);
  assert.equal((await post(endpoint,choice,renewed)).status,403);
  assert.equal((await remove(choice,{...renewed,Origin:'https://other.example'})).status,403);
  assert.equal((await remove({id:1})).status,400);
  assert.equal((await remove({...choice,id:'1'})).status,400);
  assert.equal((await remove({...choice,id:keep.id})).status,409);
  assert.equal((await remove({...choice,id:999})).status,404);
  assert.equal((await table('votes')).total,3);
  // Simulate failure of the second delete after the votes have been removed.
  const fixture=new (require('node:sqlite').DatabaseSync)(path.join(dir,'test.db'));
  try{
    fixture.exec('CREATE TRIGGER keep_ballot BEFORE DELETE ON ballots BEGIN SELECT RAISE(IGNORE); END');
    assert.equal((await remove(choice)).status,409);
    assert.equal((await table('votes')).total,3);
    assert.equal((await table('ballots')).total,2);
  }finally{
    fixture.exec('DROP TRIGGER IF EXISTS keep_ballot');
    fixture.close();
  }
  const deleted=await remove(choice);
  assert.equal(deleted.status,200);
  assert.deepEqual(await deleted.json(),{id:target.id,removed:2});
  assert.equal((await remove(choice)).status,404);
  assert.equal((await table('votes')).total,1);
  assert.deepEqual((await table('ballots')).rows.map(b=>b.id),[keep.id]);
  const scores=await overview();
  assert.equal(scores.total,1);
  assert.deepEqual(scores.nominees.filter(n=>n.votes).map(n=>n.id),[3]);
  assert.equal((await (await read('/api/ballot',other)).json()).sent,true);
  const reset=await (await read('/api/ballot',browser)).json();
  assert.equal(reset.sent,false);
  assert.deepEqual(reset.votes,[]);
  assert.equal((await vote([1])).status,200);
  const newest=(await table('ballots')).rows[0];
  const stale={id:newest.id,version:newest.version};
  assert.equal((await remove(stale)).status,200);
  assert.equal((await vote([1])).status,200);
  assert.equal((await table('ballots')).rows[0].id,stale.id);
  assert.equal((await remove(stale)).status,409);
  await stop();await start();
  assert.equal((await overview()).total,2);
  assert.equal((await table('votes')).total,2);
});

test('Старые бюллетени остаются без имени, новые требуют имя',async t=>{
  const {DatabaseSync}=require('node:sqlite');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wakal-legacy-'));
  const file=path.join(dir,'old.db');
  const db=new DatabaseSync(file);
  db.exec(`CREATE TABLE ballots (voter TEXT PRIMARY KEY,submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) STRICT;
    INSERT INTO ballots (voter) VALUES ('legacy');`);
  db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
  db.prepare("INSERT INTO nominees(cat,name) VALUES (?,'A')").run(require('./categories.js')[0]);
  db.exec("INSERT INTO votes SELECT 'legacy',cat,id FROM nominees");
  db.close();
  const proc=spawn(process.execPath,['server.cjs'],{cwd:__dirname,env:{...process.env,
    ADMIN_KEY:key,DB_PATH:file,PORT:'0',ADMIN_PORT:'0',LOCAL:'1'},stdio:['ignore','pipe','inherit']});
  t.after(async()=>{
    if(proc.exitCode===null && !proc.signalCode){const done=once(proc,'exit');proc.kill();await done;}
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const [data]=await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(()=>{throw Error('startup failed')})]);
  const [url,adminUrl]=String(data).trim().split(' ').slice(-2).map(port=>'http://127.0.0.1:'+port);
  const headers={Authorization:'Bearer '+key};
  const view=async()=> (await (await fetch(adminUrl+'/api/admin/table?table=ballots',{headers})).json()).rows;
  assert.equal((await view())[0].voter_name,null);
  for(let i=0;i<2;i++){
    const cookie=(await fetch(url+'/api/ballot')).headers.get('set-cookie').split(';')[0];
    const post=voterName=>fetch(url+'/api/votes',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},
      body:JSON.stringify({nominees:[1],voterName})});
    assert.equal((await post('   ')).status,400);
    assert.equal((await post('Алексей')).status,200);
    assert.equal((await post('Другое имя')).status,409);
  }
  const rows=await view();
  assert.deepEqual(rows.map(row=>row.voter_name),['Алексей','Алексей',null]);
  assert.deepEqual(rows.map(row=>Object.values(row.choices)),[['A'],['A'],['A']]);
  const legacy=rows[2];
  const result=await fetch(adminUrl+'/api/admin/ballots/delete',{method:'POST',
    headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({id:legacy.id,version:legacy.version})});
  assert.equal(result.status,200);
  assert.deepEqual((await view()).map(row=>row.id),[rows[0].id,rows[1].id]);
});
