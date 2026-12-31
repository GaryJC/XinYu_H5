import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const code=ts.transpileModule(readFileSync('client/src/features/workbench/TodoOverview.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
async function render(canApprove,photoApprovalCount){
 let index=0;
 const exports={},opened=[],state=[],effects=[],requests=[];
 const document={addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(code,{exports,document,require(name){
  if(name==='react')return {
   useEffect(effect){effects.push(effect);},
   useState(value){
    const i=index++;
    if(!(i in state))state[i]=value;
    return [state[i],next=>{state[i]=next;}];
   }
  };
  if(name==='antd')return {Alert:'Alert',Button:'Button',Drawer:'Drawer'};
  if(name==='lucide-react')return new Proxy({},{get:()=> 'Icon'});
  if(name.includes('vehicleTripApi'))return {vehicleTripApi:{
   async page(page,status){requests.push([page,status]);return {total:2};}
  }};
  return require(name);
 }});
 const draw=()=>exports.TodoOverview({counters:[],canApprove,canApprovePhotos:true,photoApprovalCount,onTodo:v=>opened.push(v),onApprovals:()=>opened.push('vehicle')});
 draw();
 const cleanups=effects.map(effect=>effect());
 await new Promise(setImmediate);
 index=0;
 const tree=draw();
 for(const cleanup of cleanups)cleanup?.();
 assert.deepEqual(requests,canApprove?[[1,'pending']]:[]);
 const walk=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(walk):[node,...walk(node.props?.children)];
 return {nodes:walk(tree),opened};
}
test('manager overview sums vehicle and photo applications and links to the approval filter',async()=>{
 const h=await render(true,3);const metric=h.nodes.find(n=>n.props?.['aria-label']==='查看待审批事项');
 assert.equal(metric.props.children[1].props.children[0],5);
 h.nodes.find(n=>n.props?.['aria-label']==='查看无维修照片审批待审批事项').props.onClick();
 assert.deepEqual(h.opened,['无照片待审批']);
});
test('advisor overview exposes photo approvals without granting vehicle approval access',async()=>{
 const h=await render(false,3);
 assert.equal(h.nodes.find(n=>n.props?.['aria-label']==='查看待审批事项').props.children[1].props.children[0],3);
 assert.equal(h.nodes.some(n=>n.props?.['aria-label']==='查看出车申请待审批事项'),false);
});
test('an unavailable photo count is not displayed as zero',async()=>{
 const h=await render(true,undefined);
 assert.equal(h.nodes.find(n=>n.props?.['aria-label']==='查看待审批事项').props.children[1].props.children[0],'—');
});
