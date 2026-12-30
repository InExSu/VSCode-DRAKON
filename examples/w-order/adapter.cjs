'use strict';
// Independent implementation of the demo's public test interface. No
// import of the DRAKON interpreter, expected outputs or test plan.
let mode,reserved,available;
function snapshot(){return {mode,data:{reserved},terminal:mode==='DONE'||mode==='REFUSED'};}
exports.reset=input=>{
 available=input.available;reserved=false;mode='NEW';return snapshot();
};
exports.step=event=>{
 if(event!=='step')throw Error('Unknown event');
 switch(mode){
  case 'NEW':mode=available?'RESERVE':'REFUSED';break;
  case 'RESERVE':reserved=true;mode='DONE';break;
  case 'DONE':case 'REFUSED':break;
  default:throw Error('Invalid state');
 }
 return snapshot();
};
