import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import {canChangeProjectContractor} from '../shared/repairProgress.mjs';

function setup(mode='internal') {
  let cursor=0;
  const state=[],calls=[],warnings=[],people=[{id:'one',name:'员工一'},{id:'two',name:'员工二'}];
  const react={useState(initial){const index=cursor++;if(!(index in state))state[index]=initial;return [state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];},
    useRef(initial){const index=cursor++;return state[index]??={current:initial};}};
  const rows=[{id:1,name:'检查',executionMode:mode},{id:2,name:'维修',executionMode:mode}];
  const task={version:1,stage:'待派工',executionMode:mode,contractor:'测试承包方',items:rows,technicianIds:['old-team-member']};
  const draft={rows,change(next){draft.rows=next;},stale:false};
  const modules={
    '../../shared/ui/useActionFeedback':{useActionFeedback:()=>({warning:text=>warnings.push(text)})},
    react,'react/jsx-runtime':jsx,
    '../../../../shared/repairProgress.mjs':{canChangeProjectContractor},
    '../../../../shared/inspectionEligibility.mjs':{allowsInspectionParticipation:()=>true},
    antd:{Alert:'Alert',Button:'Button',Checkbox:'Checkbox',Form:Object.assign('Form',{Item:'FormItem'}),Input:Object.assign(()=>null,{TextArea:'TextArea'}),InputNumber:'InputNumber',Radio:{Group:'RadioGroup'},Select:'Select'},
    './useDispatchProjectDraft':{useDispatchProjectDraft:()=>draft},
    './useProjectReassignment':{useProjectReassignment:()=>({})},
    './inspectionReview':{summarizeInspection:()=>({rejectedItemIds:[],deferredItemIds:[]})},
    './dispatchLabels':{actionLabels:{assign:'指派维修工'},localDateTime:()=> '2026-12-31T18:00',personDisplayName:p=>p.name},
    '../../shared/ui/BusinessForm':{FormDialog:'FormDialog',FormSection:'FormSection'},
    './InspectionItems':{InspectionItems:'InspectionItems'},
    './RepairItemsEditor':{RepairItemsEditor:'RepairItemsEditor'},
    './ProjectReassignmentFields':{ProjectReassignmentFields:'ProjectReassignmentFields'},
    './ProjectExecutionFields':{ProjectExecutionFields:'ProjectExecutionFields'},
    './DispatchExecutionFields':{DispatchExecutionFields:'DispatchExecutionFields'},
    './dispatch.css':{}
  };
  function load(name) {
    const exports={};
    const source=readFileSync(new URL(`../client/src/features/dispatch/${name}`,import.meta.url),'utf8');
    const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    vm.runInNewContext(compiled,{exports,require:name=>{assert.ok(name in modules,name);return modules[name];}});
    return exports;
  }
  modules['./useInlineDispatch']=load('useInlineDispatch.ts');
  const exports=load('DispatchActionDialog.tsx');
  const controller={people:{technicians:people,contractors:[],inspectors:[]},summaries:[],act:async input=>{calls.push(input);return true;}};
  function render(action='assign',currentTask=task){cursor=0;return exports.DispatchActionDialog({action,task:currentTask,controller,onClose(){}});}
  function find(tree,predicate){if(!tree)return [];if(Array.isArray(tree))return tree.flatMap(n=>find(n,predicate));if(typeof tree!=='object')return [];return [...(predicate(tree)?[tree]:[]),...find(tree.props?.children,predicate)];}
  return {render,find,draft,calls,warnings,people,task};
}
test('initial assignment directly offers all technicians and submits only unique project owners',async()=>{
  const h=setup();let tree=h.render();
  assert.equal(h.find(tree,n=>n.props?.['aria-label']==='维修工').length,0);
  const editor=h.find(tree,n=>n.type==='RepairItemsEditor')[0];
  assert.deepEqual(editor.props.technicians,h.people);
  editor.props.onChange([{id:1,name:'检查',responsibleId:'two'},{id:2,name:'维修',responsibleId:'one'},{name:'增修',responsibleId:'two'}]);
  tree=h.render();tree.props.onOk();await Promise.resolve();
  assert.equal(h.calls.length,1);
  assert.deepEqual(Array.from(h.calls[0].technicianIds),['two','one']);
  assert.equal(h.calls[0].repairItems.length,3);
  h.draft.change([{id:1,name:'检查',responsibleId:'one'}]);
  h.render().props.onOk();await Promise.resolve();
  assert.deepEqual(Array.from(h.calls[1].technicianIds),['one']);
});
test('initial assignment rejects a missing project owner without using the old team',()=>{
  const h=setup();h.render().props.onOk();assert.equal(h.calls.length,0);
  assert.match(h.warnings[0],/负责人/);
});
test('outsourced initial assignment does not require internal project owners',()=>{
  const h=setup('outsourced');const tree=h.render();
  assert.equal(h.find(tree,n=>n.type==='RepairItemsEditor')[0].props.selectExecution,true);
  tree.props.onOk();assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].technicianIds.length,0);
});
test('an open schedule dialog cannot overwrite a newer contractor arrangement',()=>{
  const h=setup();
  const original={...h.task,items:[{id:1,name:'检修'},{id:2,name:'喷漆',executionMode:'outsourced'}],
    projectExecutions:{outsourced:{contractor:'原厂'}}};
  h.render('update',original);
  const latest={...original,version:2,projectExecutions:{outsourced:{contractor:'新厂'}}};
  h.render('update',latest).props.onOk();
  assert.equal(h.calls.length,0);
  assert.match(h.warnings[0],/工单已更新/);
});
