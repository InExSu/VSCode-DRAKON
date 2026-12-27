'use strict';
// Only an isolated test profile is exposed on a loopback CDP port.
// Never use the user's existing VS Code instance/settings/extensions.
const fs=require('node:fs/promises');
const os=require('node:os');
const net=require('node:net');
const path=require('node:path');
const {runTests}=require('@vscode/test-electron');

async function freePort(){
  const server=net.createServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port;
  await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  return port;
}
async function main(){
  const root=path.resolve(__dirname,'../..');
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'drakon-desktop-'));
  try{
    const workspace=path.join(profile,'workspace');
    const settings=path.join(profile,'userdata','User');
    const extensions=path.join(profile,'extensions');
    await Promise.all([workspace,settings,extensions].map(dir=>fs.mkdir(dir,{recursive:true})));
    await fs.writeFile(path.join(settings,'settings.json'),JSON.stringify({
      'telemetry.telemetryLevel':'off','update.mode':'none','extensions.autoUpdate':false,
      'extensions.autoCheckUpdates':false,'workbench.startupEditor':'none',
      'security.workspace.trust.enabled':false,'files.autoSave':'off','files.simpleDialog.enable':true
    }));
    const port=await freePort();
    const version=process.env.VSCODE_VERSION||'stable';
    if(version!=='stable'&&!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid VS Code test version');
    const result=await runTests({
      version,reuseMachineInstall:false,extensionDevelopmentPath:root,
      extensionTestsPath:path.join(__dirname,'suite.cjs'),
      extensionTestsEnv:{DRAKON_E2E_PORT:String(port),DRAKON_E2E_WORKSPACE:workspace,DRAKON_E2E_NODE:process.execPath},
      launchArgs:[workspace,'--user-data-dir',path.join(profile,'userdata'),'--extensions-dir',extensions,
        '--disable-extensions','--skip-welcome','--skip-release-notes','--disable-workspace-trust',
        '--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1',
        ...(process.getuid?.()===0?['--no-sandbox']:[])]
    });
    if(result!==0)throw Error('Desktop test failed: '+result);
  }finally{
    await fs.rm(profile,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
