import ExcelJS from 'exceljs';

const shanghaiTime = new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});

function formatTime(value) {
  const timestamp=Date.parse(value);
  return Number.isFinite(timestamp)?shanghaiTime.format(timestamp):'';
}

function addTable(book,name,columns,rows) {
  const sheet=book.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
  sheet.columns=columns.map(([header,width])=>({header,width}));
  sheet.addRows(rows);
  sheet.autoFilter={from:{row:1,column:1},to:{row:sheet.rowCount,column:columns.length}};
  const header=sheet.getRow(1);
  header.font={bold:true,color:{argb:'FFFFFFFF'}};
  header.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF264363'}};
  header.height=23;
}

export async function writeWorkloadWorkbook({month,completed,dashboard}) {
  const book=new ExcelJS.Workbook();
  const workers=new Map(dashboard.workers.map(person=>[person.id,person.name]));
  const generatedAt=formatTime(dashboard.generatedAt);
  addTable(book,'维修工汇总',[
    ['维修工',24],['当月进厂在手',16],['维修中',12],['未开工',12],['暂停',12],['待检验',12],
    ['当月进厂超期',16],['当月已完工',16],['统计月份',14],['统计时间（北京时间）',26]
  ],dashboard.workers.map(({name,counts})=>[
    name,counts.unfinished,counts.working,counts.waiting,counts.paused,counts.inspection,
    counts.overdue,counts.completed,month,generatedAt
  ]));
  const projectColumns=[['维修工',24],['车牌',16],['派工号',20],['委托单号',28],['维修项目',48]];
  addTable(book,'当月进厂项目明细',[
    ...projectColumns,['项目状态',14],['是否超期',13],['预计完工（北京时间）',26],['备注',36]
  ],dashboard.projects.filter(project=>workers.has(project.ownerId)).map(project=>[
    workers.get(project.ownerId),project.plate,project.dispatchNo,project.orderId,project.name,
    project.status,project.flags.includes('overdue')?'是':'否',formatTime(project.dueAt),project.note
  ]));
  addTable(book,'当月完工明细',[
    ...projectColumns,['维修轮次',13],['完工时间（北京时间）',26]
  ],completed.map(project=>[
    workers.get(project.ownerId),project.plate,project.dispatchNo,project.orderId,project.name,
    project.round || '初次维修',formatTime(project.completedAt)
  ]));
  return book.xlsx.writeBuffer();
}
