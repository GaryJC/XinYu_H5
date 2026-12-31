import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import {validatePartsRequirement} from '../server/domain/partsRequirement.mjs';
const require=createRequire(import.meta.url);
const code=ts.transpileModule(readFileSync(new URL('../client/src/features/dispatch/PartsRequirementDialog.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
const parts=()=>({mode:'list',items:[{name:'机油',quantity:1,unit:'桶'},{name:'滤芯',quantity:2,unit:'个'}],photoIds:[],referencePhotoIds:['reference']});
function setup(requirement=parts(),repairItems=[]) {
 let nextId=0,cursor=0,closed=0,checks=0;const slots=[],calls=[],warnings=[];
 const c={busy:false,detail:{task:{orderId:'order',stage:'维修中',technicianIds:['t'],partsRequirement:requirement},files:[]},async act(input){validatePartsRequirement(input.partsRequirement);calls.push(structuredClone(input));return true;}};
 const exports={};
 vm.runInNewContext(code,{exports,require(name){
  if(name.endsWith('/requestId'))return {createRequestId:()=>String(++nextId)};
  if(name==='react')return {useState(initial){const index=cursor++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return [slots[index],next=>{slots[index]=typeof next==='function'?next(slots[index]):next;}];},useEffect(){}};
  if(name==='react/jsx-runtime')return require(name);
  if(name.endsWith('/useActionFeedback'))return {useActionFeedback:()=>({warning:text=>warnings.push(text)})};
  if(name.endsWith('/BusinessForm'))return {FormDialog:'FormDialog'};
  if(name==='antd')return {Alert:'Alert',Button:'Button',Collapse:'Collapse',Input:'Input',InputNumber:'InputNumber',Radio:{Group:'Radio'},Table:'Table'};
  if(name==='@ant-design/icons')return {DeleteOutlined:'Delete',PlusOutlined:'Plus',CheckOutlined:'Check'};
  if(name.endsWith('.css'))return {};
  if(name==='./VehicleNameplatePhotos')return {VehicleNameplatePhotos:'Nameplate',useVehicleNameplateUpload:()=>({async check(){checks++;return true;}})};
  if(name==='./usePartsPhotoAttachments')return {usePartsPhotoAttachments:()=>({uploads:[],uploading:false})};
  if(name==='./dispatchApi')return {dispatchApi:{}};
  const key=name.split('/').at(-1);return {[key]:key};
 }});
 function nodes(node){return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
 const render=()=>{cursor=0;return nodes(exports.PartsRequirementDialog({controller:c,repairItems,accepting:false,onClose(){closed++;}}));};
 const find=type=>render().find(node=>node.type===type);
 const remove=index=>{const table=find('Table');const button=table.props.columns.at(-1).render(null,table.props.dataSource[index]);return button;};
 return {c,calls,warnings,find,render,remove,closed:()=>closed,checks:()=>checks,async save(){find('FormDialog').props.onOk();await new Promise(setImmediate);}};
}
test('removing one pending line submits the other line unchanged',async()=>{
 const h=setup();h.remove(0).props.onClick();await h.save();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].action,'record-parts');
 assert.deepEqual(h.calls[0].partsRequirement,{...parts(),items:[parts().items[1]]});
 assert.equal(h.checks(),1);assert.equal(h.closed(),1);
});
test('removing the last line preserves list mode until no-parts is explicitly selected',async()=>{
 const h=setup({...parts(),items:[parts().items[0]]});h.remove(0).props.onClick();
 assert.equal(h.find('Radio').props.value,'list');
 assert.equal(h.render().filter(node=>node.props?.['aria-label']==='手动添加'&&!node.props.disabled).length,1);
 await h.save();
 assert.equal(h.calls.length,0);
 h.find('Radio').props.onChange({target:{value:'none'}});
 await h.save();
 assert.deepEqual(h.calls[0].partsRequirement,{mode:'none',items:[],photoIds:[],referencePhotoIds:[]});
 assert.equal(h.checks(),0);assert.equal(h.closed(),1);
});
test('handled lines cannot be removed while a pending line can be removed',async()=>{
 for(const flag of ['preparedAt','issuedAt']) {
  const original=parts();original.items[0][flag]='handled';
  const h=setup(original);assert.equal(h.remove(0).props.disabled,true);h.remove(0).props.onClick();
  assert.equal(h.find('Table').props.dataSource.length,2);
  h.remove(1).props.onClick();await h.save();
  assert.deepEqual(h.calls[0].partsRequirement.items,[original.items[0]]);
  assert.equal(h.calls[0].partsRequirement.mode,'list');
 }
});
test('new empty forms still require a choice; stale edits never submit',async()=>{
 const fresh=setup(null);await fresh.save();assert.equal(fresh.calls.length,0);
 assert.deepEqual(fresh.warnings,['请填写配件名称、数量和单位']);
 assert.ok(!fresh.render().some(node=>node.type==='Alert'&&/请填写配件/.test(node.props.title)));
 fresh.find('Radio').props.onChange({target:{value:'photo'}});
 await fresh.save();
 assert.equal(fresh.calls.length,0);
 assert.equal(fresh.warnings.at(-1),'请拍摄手写配件清单，或从相册选择');
 const stale=setup();stale.remove(0).props.onClick();stale.c.detail.task.partsRequirement={...parts(),revision:2};
 assert.equal(stale.find('FormDialog').props.okButtonProps.disabled,true);await stale.save();assert.equal(stale.calls.length,0);
});

test('the supplemental request lists the supplied repair projects at the top',()=>{
 const h=setup({...parts(),preparedAt:'prepared'},[{id:1,name:'更换机油滤芯'},{id:2,name:'检查制动系统'}]);
 const list=h.render().find(node=>node.props?.className==='parts-dialog-projects');
 assert.ok(list);
 assert.deepEqual(h.render().filter(node=>node.type==='li').map(node=>node.props.children),['更换机油滤芯','检查制动系统']);
 assert.equal(h.find('FormDialog').props.title,'追加配件申请');
});

test('one full-width manual add button appends rows and focuses the new part name',()=>{
 const h=setup(null);
 const buttons=()=>h.render().filter(node=>node.type==='Button'&&node.props.children==='手动添加');
 assert.equal(buttons().length,1);
 assert.equal(buttons()[0].props.className,'parts-manual-add');
 h.c.busy=true;
 assert.equal(buttons()[0].props.disabled,true);
 h.c.busy=false;
 buttons()[0].props.onClick();
 const table=h.find('Table').props;
 const first=table.dataSource[0];
 table.columns[0].render(null,first).props.onChange({target:{value:'滤芯'}});
 assert.equal(buttons().length,1);
 buttons()[0].props.onClick();
 const updated=h.find('Table').props;
 assert.equal(updated.dataSource.length,2);
 assert.equal(updated.dataSource[0].name,'滤芯');
 assert.equal(updated.dataSource[0].rowId,first.rowId);
 assert.equal(updated.dataSource[1].name,'');
 assert.equal(updated.columns[0].render(null,updated.dataSource[1]).props.autoFocus,true);
 assert.equal(buttons().length,1);
 assert.equal(updated.expandable,undefined);
});

test('common parts toggle in list mode and handled parts stay locked',()=>{
 const h=setup(null);
 const catalog=()=>h.find('Collapse').props;
 const button=name=>catalog().items.flatMap(group=>group.children.props.children).find(b=>b.props.children===name).props;
 assert.deepEqual([...catalog().defaultActiveKey],['保养与耗材','冷却与空调','制动与动力']);
 button('小水泵').onClick();
 assert.equal(button('小水泵')['aria-pressed'],true);
 assert.equal(button('小水泵').disabled,false);
 button('小水泵').onClick();
 assert.equal(button('小水泵')['aria-pressed'],false);
 assert.equal(h.find('Table'),undefined);
 assert.equal(h.find('Radio').props.value,'list');
 for(const flag of ['preparedAt','issuedAt']){
  const original=parts();original.items[0][flag]='handled';
  const locked=setup(original);
  const oil=locked.find('Collapse').props.items[0].children.props.children[0].props;
  assert.equal(oil.disabled,true);
  oil.onClick();
  assert.equal(locked.find('Table').props.dataSource.length,2);
 }
});

test('editing parts previews three projects and can show the full list without the old hint',()=>{
 const h=setup(parts(),Array.from({length:9},(_,id)=>({id,name:'维修项目'+id})));
 const count=()=>h.render().filter(node=>node.type==='li').length;
 const toggle=()=>h.render().find(node=>node.props?.['aria-expanded']!==undefined);
 assert.equal(count(),3);
 assert.ok(!h.render().some(node=>node.type==='p'&&String(node.props.children).includes('可修改待备料配件')));
 toggle().props.onClick();
 assert.equal(count(),9);
 toggle().props.onClick();
 assert.equal(count(),3);
});
