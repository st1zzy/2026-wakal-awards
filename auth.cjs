'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,randomInt,createHash,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const {join,dirname}=require('node:path');
const derive=promisify(scrypt);
const user='admin';
const now=()=>Math.floor(Date.now()/1000);
const lifetime=30*86400;
const digest=value=>createHash('sha256').update(value).digest('hex');
const hashPassword=(pass,salt)=>derive(pass,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024});

module.exports=function adminAccess({DB_PATH,LOCAL,check,body,send,admins}){
  // Account data must never be part of a downloadable voting database.
  const db=new DatabaseSync(DB_PATH===':memory:'?DB_PATH:join(dirname(DB_PATH),'access.db'));
  db.exec("PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;");
  db.exec("CREATE TABLE IF NOT EXISTS account (id INTEGER PRIMARY KEY CHECK(id=1), salt BLOB NOT NULL, verifier BLOB NOT NULL) STRICT");
  db.exec("CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL, recovery_until INTEGER NOT NULL) STRICT");
  const cookie=LOCAL?'wakal-admin':'__Host-wakal-admin';
  const account=()=>db.prepare('SELECT * FROM account WHERE id=1').get();
  function token(req){
    const value=req.headers.cookie?.split(/;\s*/).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1);
    return /^[a-f0-9]{64}$/.test(value||'')?digest(value):'';
  }
  function session(req){
    return db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').get(token(req),now());
  }
  function setCookie(res,id,maxAge){
    res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(LOCAL?'':'; Secure'));
  }
  function issue(req,res,recovery=false){
    const id=randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now(),token(req));
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(id),now()+lifetime,recovery?now()+900:0);
    setCookie(res,id,lifetime);
  }

  // One password derivation at a time bounds memory on the shared 512 MiB pod.
  let busy=false;
  const attempts=new Map();
  function throttle(req){
    const chain=(req.headers['x-forwarded-for']||'').split(',');
    const client=(!LOCAL && chain.length>=2 && chain.at(-2).trim())||req.socket.remoteAddress;
    for(const [key,stamp] of attempts)if(stamp.until<=now())attempts.delete(key);
    for(const [key,limit] of [['all',60],[client,8]]){
      const entry=attempts.get(key)||{count:0,until:now()+300};
      check(entry.count<limit,'Слишком много попыток. Попробуйте через пять минут.',429);
      entry.count++;
      attempts.set(key,entry);
    }
    return client;
  }
  function browserRequest(req){
    const origin=req.headers.origin;
    const expected=LOCAL?'http://'+req.headers.host:'https://admin.2026.wakalawards.live';
    const loopback=/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host||'');
    check(req.headers['x-wakal-ui']==='1' && (!origin || origin===expected || (loopback && origin==='http://'+req.headers.host)) &&
      (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site']==='same-origin'),'Недопустимый источник запроса',403);
  }
  async function verify(pass,row){
    const valid=typeof pass==='string' && pass.length<=256;
    const computed=await hashPassword(valid?pass:'',row?.salt||Buffer.alloc(16));
    return !!row && valid && timingSafeEqual(computed,row.verifier);
  }
  async function replacePassword(password){
    const salt=randomBytes(16),verifier=await hashPassword(password,salt);
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare('INSERT OR REPLACE INTO account VALUES(1,?,?)').run(salt,verifier);
      db.exec('DELETE FROM sessions; COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  async function authorize(req,res,path){
    const keyValid=admins(req);
    const active=session(req);
    if(path==='/api/admin/session' && req.method==='GET'){
      send(res,{loggedIn:!!active,recovery:!!active && active.recovery_until>now()});
      return false;
    }
    const op=path.slice('/api/admin/'.length);
    if(req.method==='POST' && ['login','recover','logout','password'].includes(op)){
      browserRequest(req);
      if(op==='logout'){
        db.prepare('DELETE FROM sessions WHERE token=?').run(token(req));
        setCookie(res,'',0);
        send(res,{ok:true});
        return false;
      }
      const data=await body(req,4096);
      check(!busy,'Повторите попытку через несколько секунд.',429);
      busy=true;
      try{
        if(op==='recover'){
          check(keyValid,'Неверный резервный ключ',401);
          let initial;
          if(!account()){
            // Only the first authenticated organizer receives this once.
            const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
            initial=Array.from({length:4},()=>Array.from({length:5},()=>alphabet[randomInt(alphabet.length)]).join('')).join('-');
            await replacePassword(initial);
          }
          issue(req,res,true);
          send(res,{user,initial,recovery:true});
        }else if(op==='login'){
          const client=throttle(req);
          const correct=await verify(data.password,account());
          check(correct && data.username===user,'Проверьте логин и пароль.',401);
          attempts.delete(client);
          issue(req,res);
          send(res,{user});
        }else{
          const current=session(req);
          check(current,'Войдите заново.',401);
          const pass=data.password;
          check(typeof pass==='string' && pass.trim().length>=12 && pass.length<=256,'Нужно от 12 до 256 символов.');
          if(current.recovery_until<=now()){
            const client=throttle(req);
            check(await verify(data.current,account()),'Текущий пароль неверный.',403);
            attempts.delete(client);
          }
          check(session(req),'Войдите заново.',401);
          await replacePassword(pass);
          issue(req,res);
          attempts.clear();
          send(res,{ok:true});
        }
      }finally{busy=false;}
      return false;
    }
    if(keyValid)return true;
    check(active,'Войдите в панель организатора.',401);
    if(req.method!=='GET' && req.method!=='HEAD')browserRequest(req);
    return true;
  }
  return {authorize,close:()=>db.close()};
};
