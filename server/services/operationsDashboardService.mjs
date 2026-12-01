import {listDispatchTasks,readDispatchPeople} from '../repositories/dispatchRepository.mjs';
import {buildOperationsDashboard,buildMonthlyOperationsDashboard,addCompletedWorkload} from '../domain/operationsDashboard.mjs';
import {requireAnyRole} from '../domain/accessPolicy.mjs';
import {completedProjectMonth,technicianCompletedProjects} from '../domain/technicianCompletedProjects.mjs';
import {readCompletedProjectSnapshots} from '../repositories/technicianCompletedProjectsRepository.mjs';
export async function operationsDashboard(actor){
 requireAnyRole(actor,['manager']);
 return readWorkload(actor);
}
export async function dispatchWorkload(actor,month){
 const {dashboard}=await readDispatchWorkload(actor,month);
 return dashboard;
}
export async function exportDispatchWorkload(actor,month){
 const workload=await readDispatchWorkload(actor,month);
 const {writeWorkloadWorkbook}=await import('./workloadWorkbook.mjs');
 return {fileName:`维修工项目追踪-${workload.month}.xlsx`,buffer:await writeWorkloadWorkbook(workload)};
}
async function readDispatchWorkload(actor,month){
 requireAnyRole(actor,['manager','advisor']);
 const selectedMonth=completedProjectMonth(month);
 const [tasks,people,snapshots]=await Promise.all([
  listDispatchTasks(actor),readDispatchPeople(actor),readCompletedProjectSnapshots(actor.shopId)
 ]);
 const dashboard=buildMonthlyOperationsDashboard(tasks,people,selectedMonth);
 const completed=technicianCompletedProjects(snapshots,undefined,selectedMonth);
 return {month:selectedMonth,completed,dashboard:{...dashboard,workers:addCompletedWorkload(dashboard.workers,people,completed)}};
}
async function readWorkload(actor){
 const [tasks,people]=await Promise.all([listDispatchTasks(actor),readDispatchPeople(actor)]);
 return buildOperationsDashboard(tasks,people);
}
