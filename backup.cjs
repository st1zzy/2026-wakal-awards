const fs = require("node:fs");
const { DatabaseSync } = require("node:sqlite");
const src = new DatabaseSync(process.env.DB_PATH, {readOnly:true});
const target = "/data/votes-"+process.pid+".backup";
try {
  src.prepare("VACUUM INTO ?").run(target);
  const copy = new DatabaseSync(target,{readOnly:true});
  if(copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw Error("integrity_check");
  copy.close();
  process.stdout.write(fs.readFileSync(target).toString("base64"));
} finally { src.close(); fs.rmSync(target,{force:true}); }
