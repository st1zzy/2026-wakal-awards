'use strict';
const {DatabaseSync,backup} = require('node:sqlite');
const http = require('node:http');
const {readFileSync, readdirSync, createReadStream, rmSync} = require('node:fs');
const {join,dirname} = require('node:path');
const {pipeline} = require('node:stream/promises');
const {randomBytes, timingSafeEqual, createHash} = require('node:crypto');
const categories = require('./categories.js');
const {ADMIN_KEY, DB_PATH, PORT='8080', ADMIN_PORT='8081', LOCAL} = process.env;
if (!DB_PATH || !ADMIN_KEY || ADMIN_KEY.length < 32) throw Error('DB_PATH and ADMIN_KEY required');
const db = new DatabaseSync(DB_PATH);
db.exec(readFileSync(join(__dirname,'schema.sql'),'utf8'));
// Ballots cast before the name field was introduced have no recorded name.
if(!db.prepare('PRAGMA table_info(ballots)').all().some(column=>column.name==='voter_name')){
  db.exec('ALTER TABLE ballots ADD COLUMN voter_name TEXT CHECK(length(trim(voter_name)) BETWEEN 1 AND 60)');
}
db.exec(`CREATE TRIGGER IF NOT EXISTS require_ballot_name BEFORE INSERT ON ballots
  WHEN NEW.voter_name IS NULL BEGIN SELECT RAISE(ABORT,'Missing voter name'); END`);
const portraitDir = join(__dirname,LOCAL?'design/Dark-Fantasy/portraits':'assets/portraits');
const largeDir = LOCAL ? portraitDir : '/large';
const portraits = readdirSync(portraitDir).filter(f=>/^\d\d(-left)?\.(jpg|png)$/.test(f)).sort();
const voterCookie = LOCAL ? 'wakal' : '__Host-wakal';
const hash = value=>createHash('sha256').update(value).digest();
const keyHash = hash('Bearer '+ADMIN_KEY);
const admins = req=>timingSafeEqual(hash(req.headers.authorization || ''),keyHash);
const sql = statement=>db.prepare(statement);
const versions = new Map(portraits.map(file=>[file,hash(readFileSync(join(portraitDir,file))).toString('hex').slice(0,12)]));
// The offline edition holds the cast and its layout. Only nominated portraits
// get public URLs, and the local before/after comparison stays offline.
const gallery = readFileSync(join(__dirname,LOCAL?'design/Dark-Fantasy/index.html':'gallery.html'),'utf8')
  .replace('src="portrait.js"','src="/portrait.js"')
  .replace(/ *\/\/ local-preview-start[\s\S]*?\/\/ local-preview-end/,'');
const castTag = /<script type="application\/json" id="cast">([\s\S]*?)<\/script>/;
const cast = JSON.parse(gallery.match(castTag)[1]);
function publicCast(){
  const assigned = new Map(sql("SELECT photo,min(id) AS id FROM nominees WHERE photo<>'' AND photo NOT LIKE 'data:%' GROUP BY photo")
    .all().map(n=>[n.photo,n.id]));
  const members = [];
  for(const person of cast){
    const file=person.id+(LOCAL?'.png':'.jpg');
    const id=assigned.get(file);
    if(!id || !versions.has(file))continue;
    const url='/photo/'+id, version='?v='+versions.get(file);
    members.push({...person,photo:url+version,full:url+'/full'+version});
  }
  return members;
}
function publicGallery(){
  const members=publicCast();
  const data=JSON.stringify(members).replaceAll('<','\\u003c');
  const page=members.length===cast.length ? gallery : gallery.replace(
    /<div class="chronicle">[\s\S]*?<\/div>/,
    '<div class="chronicle"><p>В ночь кровавой луны Орден собирается в древнем соборе. Чтобы вернуть солнце, героям нужно ровно минуту хранить молчание.</p></div>');
  return Buffer.from(page.replace(castTag,()=>'<script type="application/json" id="cast">'+data+'</script>'));
}
function check(ok,message='Неверные данные',status=400) {
  if (!ok) throw Object.assign(Error(message),{status});
}
function send(res,body,type='application/json; charset=utf-8',code=200) {
  res.writeHead(code,{'Content-Type':type});
  res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function body(req,limit=250000) {
  check(req.headers['content-type']?.split(';')[0] === 'application/json');
  const chunks=[]; let size=0;
  for await (const b of req) {
    size+=b.length;
    check(size<=limit,'Файл слишком большой',413);
    chunks.push(b);
  }
  let data;
  try { data=JSON.parse(Buffer.concat(chunks).toString()); } catch {check(false);}
  check(data && typeof data==='object' && !Array.isArray(data));
  return data;
}
function voter(req,res) {
  let id = req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(voterCookie+'='))?.slice(voterCookie.length+1);
  if (!/^[a-f0-9]{64}$/.test(id||'')) {
    check(req.method==='GET','Разрешите cookie и обновите страницу.');
    id=randomBytes(32).toString('hex');
    res.setHeader('Set-Cookie',voterCookie+'='+id+'; Max-Age=31536000; HttpOnly; Path=/; SameSite=Lax'+(LOCAL?'':'; Secure'));
  }
  return hash(id).toString('hex');
}
function submit(uid,ids,voterName) {
  check(Array.isArray(ids) && ids.length>0 && ids.length<=categories.length && ids.every(Number.isSafeInteger));
  check(typeof voterName==='string','Укажите своё имя. Если поля для имени нет, обновите страницу.');
  const name=voterName.normalize('NFC').trim().replace(/\s+/gu,' ');
  check(name.length<=60 && /\p{L}/u.test(name) && !/[\p{Cc}\p{Cf}<>]/u.test(name),
    'Укажите своё имя буквами. Максимум 60 символов.');
  db.exec('BEGIN IMMEDIATE');
  try {
    check(!sql('SELECT 1 FROM ballots WHERE voter=?').get(uid),'Вы уже проголосовали',409);
    const seen=new Set();
    sql('INSERT INTO ballots(voter,voter_name) VALUES(?,?)').run(uid,name);
    for (const id of ids) {
      const person=sql('SELECT cat FROM nominees WHERE id=?').get(id);
      check(person && !seen.has(person.cat),'Проверьте выбор в каждой номинации.');
      seen.add(person.cat);
      sql('INSERT INTO votes(voter,cat,nominee) VALUES(?,?,?)').run(uid,person.cat,id);
    }
    db.exec('COMMIT');
  } catch(e) { db.exec('ROLLBACK'); throw e; }
}
const files = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/portrait.js',[LOCAL?'design/Dark-Fantasy/portrait.js':'portrait.js','text/javascript; charset=utf-8']],
  ['/categories.js',['categories.js','text/javascript; charset=utf-8']],
  ['/assets/bg-1000.jpg',['assets/bg-1000.jpg','image/jpeg']],
  ['/assets/bg-2000.jpg',['assets/bg-2000.jpg','image/jpeg']]
]);
function nominees() {
  return sql("SELECT id,cat,name,CASE WHEN photo LIKE 'data:%' THEN 'upload' ELSE photo END AS photo FROM nominees ORDER BY id").all().map(n=>{
    const v=versions.get(n.photo);
    return {...n,character:v?n.photo.split('.')[0]:undefined,photo:n.photo?'/photo/'+n.id+(v?'?v='+v:''):''};
  });
}
for(const file of portraits){
  sql("INSERT OR IGNORE INTO portraits(photo,name) VALUES(?,COALESCE((SELECT name FROM nominees WHERE photo=? LIMIT 1),''))").run(file,file);
}

function adminState(){
  const people = sql("SELECT photo,name FROM portraits ORDER BY photo").all().filter(p=>portraits.includes(p.photo));
  const nominees = sql(`SELECT n.id,n.cat,n.name,
    CASE WHEN n.photo LIKE 'data:%' THEN '' ELSE n.photo END AS photo,
    count(v.voter) AS votes FROM nominees n LEFT JOIN votes v ON n.id=v.nominee
    GROUP BY n.id ORDER BY votes DESC,n.id`).all();
  const version = hash(JSON.stringify([people,nominees.map(({id,cat,name,photo})=>[id,cat,name,photo]).sort((a,b)=>a[0]-b[0])])).toString('hex');
  return {categories,people,nominees,version,total:sql('SELECT count(*) AS n FROM ballots').get().n};
}

function saveRoster({version,people}){
  check(Array.isArray(people) && people.length===portraits.length);
  const desired=new Map();
  for(const p of people){
    check(p && portraits.includes(p.photo) && !desired.has(p.photo) && typeof p.name==='string' && p.name.trim().length<=60 && !/[\x00-\x1f]/.test(p.name));
    check(Array.isArray(p.cats) && p.cats.length<=categories.length && p.cats.every(c=>categories.includes(c)) && new Set(p.cats).size===p.cats.length);
    check(!p.cats.length || p.name.trim(),'Укажите имя для фото '+p.photo.split('.')[0]);
    desired.set(p.photo,{...p,name:p.name.trim()});
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const old=adminState();
    check(version===old.version,'Состав уже изменился. Обновите страницу и повторите выбор.',409);
    const names=new Set();
    function reserve(cat,name){
      const key=cat+'\0'+name.toLowerCase();
      check(!names.has(key),'Повтор имени «'+name+'» в номинации «'+cat+'».',409);
      names.add(key);
    }
    for(const n of old.nominees)if(!desired.has(n.photo))reserve(n.cat,n.name);
    for(const p of desired.values())for(const cat of p.cats)reserve(cat,p.name);
    for(const n of old.nominees){
      const p=desired.get(n.photo);
      if(!p)continue;
      if(!p.cats.includes(n.cat)){
        check(!n.votes,'За «'+n.name+'» уже проголосовали в номинации «'+n.cat+'». Снять кандидатуру нельзя.',409);
        sql('DELETE FROM nominees WHERE id=?').run(n.id);
      }else if(n.name!==p.name){
        // Temporary names allow two people to swap names without changing IDs.
        sql('UPDATE nominees SET name=? WHERE id=?').run(randomBytes(24).toString('hex'),n.id);
      }
    }
    for(const p of desired.values()){
      sql('UPDATE portraits SET name=? WHERE photo=?').run(p.name,p.photo);
      for(const cat of p.cats){
        const before=old.nominees.find(n=>n.cat===cat && n.photo===p.photo);
        if(!before)sql('INSERT INTO nominees(cat,name,photo) VALUES(?,?,?)').run(cat,p.name,p.photo);
        else if(before.name!==p.name)sql('UPDATE nominees SET name=? WHERE id=?').run(p.name,before.id);
      }
    }
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK'); throw e;}
}

const ballotQuery=`SELECT b.rowid AS id,b.voter,b.voter_name,b.submitted_at,
  json_group_object(v.cat,n.name ORDER BY v.cat) AS choices
  FROM ballots b JOIN votes v ON b.voter=v.voter JOIN nominees n ON n.id=v.nominee`;
// SQLite may reuse the largest rowid after deletion. Invalidate earlier
// confirmations even if the same browser resubmits within the same second.
let ballotEpoch=randomBytes(16).toString('hex');
function ballotRow({voter,...row}){
  const version=hash(JSON.stringify([ballotEpoch,voter,row])).toString('hex');
  return {...row,choices:JSON.parse(row.choices),version};
}
function deleteBallot({id,version}){
  check(Number.isSafeInteger(id) && id>0 && typeof version==='string' && /^[0-9a-f]{64}$/.test(version));
  db.exec('BEGIN IMMEDIATE');
  try{
    const row=sql(ballotQuery+' WHERE b.rowid=? GROUP BY b.rowid').get(id);
    check(row,'Бюллетень уже удалён. Обновите таблицу.',404);
    const current=ballotRow(row);
    check(current.version===version,'Таблица изменилась. Обновите её и заново выберите бюллетень.',409);
    const removed=sql('DELETE FROM votes WHERE voter=?').run(row.voter).changes;
    const deleted=sql('DELETE FROM ballots WHERE rowid=? AND voter=?').run(id,row.voter).changes;
    check(deleted===1 && removed===Object.keys(current.choices).length,
      'Не удалось удалить бюллетень. Изменения отменены.',409);
    const nextEpoch=randomBytes(16).toString('hex');
    db.exec('COMMIT');
    ballotEpoch=nextEpoch;
    return {id,removed};
  }catch(e){db.exec('ROLLBACK');throw e;}
}

const views=new Map([
  ['ballots',ballotQuery+' GROUP BY b.rowid ORDER BY b.rowid DESC'],
  ['votes','SELECT b.rowid AS ballot,b.voter_name,b.submitted_at,v.cat,v.nominee,n.name FROM votes v JOIN ballots b ON b.voter=v.voter JOIN nominees n ON n.id=v.nominee ORDER BY b.rowid DESC,v.cat'],
  ['nominees',"SELECT id,cat,name,CASE WHEN photo LIKE 'data:%' THEN 'Загрузка' ELSE photo END AS photo FROM nominees ORDER BY id"],
  ['portraits','SELECT photo,name FROM portraits ORDER BY photo']
]);
function viewRows(req){
  const params=new URLSearchParams(req.url.split('?')[1]);
  const table=params.get('table'),page=Number(params.get('page')||0);
  check(views.has(table) && Number.isSafeInteger(page) && page>=0 && page<1e7);
  const total=sql('SELECT count(*) AS n FROM '+table).get().n;
  const rows=sql(views.get(table)+' LIMIT 25 OFFSET ?').all(page*25);
  return {table,total,page,rows:table==='ballots'?rows.map(ballotRow):rows};
}

let savingCopy=false;
async function downloadCopy(res){
  check(!savingCopy,'Копия уже создаётся. Повторите через минуту.',409);
  savingCopy=true;
  const file=join(dirname(DB_PATH),'snapshot-'+randomBytes(16).toString('hex')+'.db');
  try{
    await backup(db,file);
    res.setHeader('Content-Disposition','attachment; filename="wakal-'+new Date().toISOString().slice(0,10)+'.db"');
    res.setHeader('Content-Type','application/vnd.sqlite3');
    await pipeline(createReadStream(file),res);
  }finally{
    savingCopy=false;
    rmSync(file,{force:true});
  }
}

const access=require('./auth.cjs')({DB_PATH,LOCAL,check,body,send,admins});
async function adminRequest(req,res,path,get){
  if(get && path==='/')return send(res,readFileSync(join(__dirname,'admin.html')),'text/html; charset=utf-8');
  if(get && path==='/admin.js')return send(res,readFileSync(join(__dirname,'admin.js')),'text/javascript; charset=utf-8');
  if(get && path==='/assets/bg-1000.jpg')return send(res,readFileSync(join(__dirname,'assets/bg-1000.jpg')),'image/jpeg');
  check(path.startsWith('/api/admin/'),'Не найдено',404);
  if(!await access.authorize(req,res,path))return;
  if(get && path==='/api/admin/list')return send(res,adminState());
  if(get && path==='/api/admin/table')return send(res,viewRows(req));
  if(req.method==='POST' && path==='/api/admin/ballots/delete'){
    return send(res,deleteBallot(await body(req,1024)));
  }
  if(req.method==='POST' && path==='/api/admin/backup')return downloadCopy(res);
  if(get && path.startsWith('/api/admin/preview/')){
    const file=path.slice('/api/admin/preview/'.length);
    check(portraits.includes(file),'Нет фото',404);
    return send(res,readFileSync(join(portraitDir,file)),file.endsWith('.png')?'image/png':'image/jpeg');
  }
  if(req.method==='POST' && path==='/api/admin/roster'){
    saveRoster(await body(req));
    return send(res,adminState());
  }
  if(req.method==='POST' && path==='/api/admin/add'){
    const {name,cat,photo=''}=await body(req);
    check(typeof name==='string' && name.trim().length>0 && name.trim().length<=60 && !/[\x00-\x1f]/.test(name) && categories.includes(cat));
    check(typeof photo==='string' && (!photo || /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(photo)));
    check(!sql('SELECT name FROM nominees WHERE cat=?').all(cat).some(n=>n.name.toLowerCase()===name.trim().toLowerCase()),'Такой номинант уже есть',409);
    sql('INSERT INTO nominees(cat,name,photo) VALUES(?,?,?)').run(cat,name.trim(),photo);
    return send(res,adminState());
  }
  if(req.method==='POST' && path==='/api/admin/delete'){
    const {id}=await body(req);
    check(Number.isSafeInteger(id));
    check(!sql('SELECT 1 FROM votes WHERE nominee=?').get(id),'У номинанта есть голоса. Удаление заблокировано.',409);
    check(sql('DELETE FROM nominees WHERE id=?').run(id).changes,'Номинант не найден',404);
    return send(res,adminState());
  }
  check(false,'Не найдено',404);
}

async function serve(req,res,isAdmin) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',isAdmin ?
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" :
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const path=req.url.split('?')[0], get=['GET','HEAD'].includes(req.method);
  if(get && path==='/healthz') return send(res,sql('SELECT 1 AS ok FROM nominees LIMIT 1').get()||{ok:1});
  if(isAdmin)return adminRequest(req,res,path,get);
  if(!LOCAL && req.headers.host?.split(':')[0]==='www.wakalawards.live'){
    res.writeHead(308,{location:'https://wakalawards.live'+(req.url.startsWith('/') ? req.url : '/')}); return res.end();
  }
  if(get && files.has(path)){
    const [file,type]=files.get(path);
    if(type==='image/jpeg')res.setHeader('Cache-Control','public, max-age=3600');
    return send(res,readFileSync(join(__dirname,file)),type);
  }
  if(get && (path==='/gallery'||path==='/gallery/')){
    return send(res,publicGallery(),'text/html; charset=utf-8');
  }
  const picture = /^\/photo\/([1-9]\d{0,14})(\/full)?$/.exec(path);
  if(get && picture){
    const photo=sql('SELECT photo FROM nominees WHERE id=?').get(Number(picture[1]))?.photo;
    check(photo,'Нет фото',404);
    res.setHeader('Cache-Control','private, max-age=120');
    if (portraits.includes(photo)) return send(res,readFileSync(join(picture[2]?largeDir:portraitDir,photo)),photo.endsWith('.png')?'image/png':'image/jpeg');
    check(photo.startsWith('data:image/jpeg;base64,'),'Нет фото',404);
    return send(res,Buffer.from(photo.split(',')[1],'base64'),'image/jpeg');
  }
  if(get && path==='/api/ballot'){
    const uid=voter(req,res);
    return send(res,{nominees:nominees(),characters:publicCast(),sent:!!sql('SELECT 1 FROM ballots WHERE voter=?').get(uid),
      votes:sql('SELECT cat,nominee FROM votes WHERE voter=?').all(uid)});
  }
  if(req.method==='POST' && path==='/api/votes'){
    const data=await body(req);
    submit(voter(req,res),data.nominees,data.voterName);
    return send(res,{ok:true});
  }
  check(false,'Не найдено',404);
}
function listener(isAdmin){
  return http.createServer((req,res)=>serve(req,res,isAdmin).catch(e=>{
    if (!e.status) console.error(e.code||'Exception');
    if (!res.headersSent) send(res,{error:e.status?e.message:'Ошибка сервера'},undefined,e.status||500);
    else res.end();
  }));
}
const web=listener(false), admin=listener(true), bind=LOCAL?'127.0.0.1':'0.0.0.0';
web.requestTimeout=admin.requestTimeout=15000;
web.listen(Number(PORT),bind,()=>admin.listen(Number(ADMIN_PORT),bind,()=>{
  console.log('Wakal ready on '+web.address().port+' '+admin.address().port);
}));
process.on('SIGTERM',()=>Promise.all([web,admin].map(s=>new Promise(done=>s.close(done)))).then(()=>{access.close();db.close()}));
