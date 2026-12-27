import { readFileSync, writeFileSync } from "node:fs";
import engine from "../../media/railway-programming-engine.js";
import { renderRailway, renderSVG } from "./render.mjs";
const [command,file,...args] = process.argv.slice(2);
try {
  if(!file || !["check","run","render","diagram"].includes(command)) throw Error("Usage: node railway-programming/src/cli.mjs check|run|render|diagram model.json [output.html] [events...]");
  const railway=engine.parseRailway(readFileSync(file,"utf8"));
  if(command==="check"){
    const report=railway.check();console.log(JSON.stringify(report,null,2));
    if(report.status!=="pass")process.exitCode=1;
  } else if(command==="run") console.log(JSON.stringify(railway.replay(args),null,2));
  else if(command==="diagram"){
    const [output]=args; if(!output || !output.endsWith(".svg") || args.length!==1)throw Error("Output .svg required");
    writeFileSync(output,renderSVG(railway),"utf8");console.log(output);
  } else {
    const [output,...events]=args;
    if(!output || !output.endsWith(".html"))throw Error("Output .html required");
    writeFileSync(output,renderRailway(railway,events),"utf8");console.log(output);
  }
} catch(error) { console.error(error.message);process.exitCode=1; }
