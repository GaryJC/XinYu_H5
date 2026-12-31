# Engineering Handoff

## 客户签字页部署包体 — 2026-11-26

- Windows 发布日志中签字页 gzip 为 225,554 字节，超过 225,273 字节预算。本地上次通过时余量仅 200 字节。验收以应用入口和签字路由的全部静态依赖合计，单看签字页面组件大小会漏掉公共入口。
- 将全局主题与业务表单组件拆为两个模块，入口仍按原顺序引入表单样式。此次本地完整检查签字页共 17 个 JS/CSS 文件，gzip 为 219,188 字节，低于原预算 6,085 字节。Windows 部署待验证。

## 数据看板手机与桌面布局 — 2026-11-26

- 现场运营将四类工单集中在一个总览面板。手机明细同一行显示车牌、阶段和等待时长，项目、负责人和时间在下方换行；桌面按列对齐，右侧显示本月用车与人员负荷。每类按工单去重的说明可从列表右上角查看。经营复盘将月份和统计期间放在表头，四项指标共用一组分隔线，主图用蓝柱区分开单、深色线区分首次完工。
- 手机开发页曾把角色显示两次，缩短身份选择器后又截断了“切换身份”。看板页保留一次身份显示，并给选择器留足宽度。自定义下划线视图切换中隐藏 Ant Design 的滑块会让动画过程丢失选中样式；现用原生单选按钮驱动下划线和键盘焦点，已检查方向键切换后图标、文字、下划线一致。
- 360 和 390 像素 Chrome 检查了长车牌、长项目和负责人；两个宽度项目均折为 5 行、负责人 2 行，工单行上下留 12px，左右留 15px，无横向溢出。390 像素示例下首条工单从页面顶部约 435px 处开始。另核对了 820 和 1440 像素布局、原单返回、按人查看用车/维修明细及首屏单条业务请求。截图保存在 `output/playwright/dashboard-redesign/`。

## 管理员数据看板的现场运营和经营复盘 — 2026-11-26

- 现场卡片与分页列表使用同一份本店工单集合。建单超过 7 天包含待签字、待派工。超期要求仍有未完成项目，待料按与负责人相关的未备齐申请计时，同一项目同时暂停时仍取申请时间。待检展示每个项目自己的提检时间。同车牌可有多张单，一个工单在多个类别出现时各计一次。
- 月报以北京时间自然日计算。本月截至昨天，上月较短时完整本期计入主指标，环比仅使用共同天数。月初首日直接提供上月入口。首次完工跨事件、轮次和旧派工记录取建单后的最早有效时间。工单照片、联系人和签字数据不进入月报查询。历史派工的工单编号和门店必须同时匹配，防止错绑阶段或完工时间进入统计。
- 卡片默认每页 5 单，人员负荷和通知用量在展开时查询。开发环境 React 严格模式会重放首次效果，首屏在发起请求前检查是否已取消。系统用量的宽表限定在自己的滚动容器内，避免展开后撑宽整页。原单抽屉覆盖在明细之上，浏览原单保留已选月份、排序、页码和滚动位置。用车原单代登记后，包括他人已代登记引起的冲突，会同步刷新当前明细和本月计数。
- 本地示例门店 68 张工单，旧版 HEAD 的两条并发接口对照新现场首屏的 5 单分页。各预热 5 次，交错采样 40 次，业务请求 2 → 1，JSON 正文 39,028 → 1,409 字节，本机 HTTP P95 10.00 → 6.59 ms。数据含鉴权、数据库查询和回环传输，采用开发通讯录，不含渲染耗时。
- Chrome 在 360 和 390 像素下验证从现场第二页、人员负荷、新建明细打开原单再返回，以及从用车排序进入漏还车原单。390 像素另查了 10 月整月的首次完工明细和原单。模拟长车牌、长项目、长人员姓名时，项目行分别折为 7 行和 6 行，内边距 12px，页面无横向溢出。截图在 `output/playwright/management-dashboard/`。
- 另用模拟出车接口在 390 像素宽度从第 21 条用车明细进入原单。代登记成功和其他管理员抢先登记返回 409 两种情况下，返回后都保留 21 条已加载明细，人员与现场的漏还车次数都随之更新。
- `npm run check` 通过，1176 项测试通过、42 项按环境跳过，类型、构建和包体预算通过。本地 PostgreSQL 发布集成套件 243 项全部通过。两组检查覆盖跨门店、跨月首次完工、短月、重复项目及代还车。未部署。

## 钉钉内打开本地新版，复制到钉钉聊天 — 2026-11-26

- 在 Mac 钉钉内从本机局域网 HTTP 地址打开 5173 完整工作台，使用本地开发账号和示例工单 WT-MOCK-PHOTO-01。开发环境缺少钉钉免登 Client ID，通过单独的本地登录页使用已有开发登录接口，正式工作台自行恢复会话。实际验收在原工作台入口进行，没有修改 UA、剪贴板能力或数据接口，临时登录与格式对照页面已删除。
- 第一轮的实际右键已有「拷贝图像」，但在同一钉钉的「文件小助手」按 ⌘V 时提示「粘贴的文本过长，是否转为文档发送到当前会话？」。失败前的大图 src 是 data URL。之前从钉钉复制到浏览器、从 Chrome 复制到钉钉的两段结果不能代替这个端到端用例。钉钉内同张 JPEG 改用短 blob URL 后，输入框出现图片附件。实测 HTTP 下 isSecureContext 为 false、navigator.clipboard.write 不可用、ClipboardItem 存在。
- 桌面钉钉走原生复制时，预览直接从已鉴权原图 Blob 创建当前图片的 object URL，换图或退出时释放。原图请求、下载和手机分享沿用现有流程。本机复测前先把剪贴板设为普通文字，再从同一示例工单打开同一张「行驶证占位图（非真实证件）」，在图像中央右键一次点「拷贝图像」，粘贴到钉钉文件小助手的空白草稿，确认出现图像附件。已清空草稿，没有发送消息。另在离线核对页测得 1000×666 PNG，缩采样 RGB 与同一示例原图平均偏差 0.24/255。仅 Mac 真机实测，未部署。
- 针对短地址、原图未就绪和换图释放的回归在修复前可复现问题。修复后 `npm run check` 通过，1169 项测试通过、40 项按环境跳过，类型、构建与包体预算通过。360×780 的移动端 Chromium 验证预览继续使用 data URL，模拟系统分享收到原图，长提示两行、两侧各留 16px、内距 8/12px，无横向溢出。

## 电脑钉钉首次右键复制原图 — 2026-11-26

- 原图就绪后，缺少网页 PNG 剪贴板能力的桌面端会直接把第一次右键交给真实图片。Mac 钉钉原生命令显示为「拷贝图像」。支持网页写入的客户端保留「复制图片」和「下载图片」。若实际写入被拒，提示原因，本次预览后续右键自动走客户端菜单。仅有缩略图时，桌面复制和下载仍禁用。派工接车、维修过程及历史轮次改用共享预览组，复用原图按需加载，不预取整组大图。
- 在本机 Mac 钉钉用原生「拷贝图像」复制现有预览照片，在离线输入框收到 1600×1200 PNG。另用新版相册和合成图模拟缺网页接口，实点首个原生复制项，将 384×192 PNG 粘贴进真实钉钉「文件小助手」，出现图像附件；已清空草稿，未发送，已返回原工作台预览。没有在 Windows 钉钉真机验证，无生产发布。
- 本地 Chrome 两个入口核对原图右键事件、正常写入、原图失败、缺接口及写入拒绝；360px 下提示折两行、无横向溢出。全量检查首次因技师详情测试替身缺新组组件失败，补齐导出后，`npm run check` 1169 项通过、40 项按环境跳过，类型、构建与资源预算通过。

## 电脑钉钉照片复制排查 — 2026-11-26

- 派工单接车照片、维修过程照片、历次维修记录外层的默认 Ant Design 预览组会接管大图，子级 AuthenticatedImage 的右键菜单不会渲染。排查时应检查实际打开大图的组件，只看子级是否有复制代码容易误判。工单相册使用共享预览组，在大图上右键才有系统自己的「复制图片」。
- 工单相册从原图取复制数据，原图加载失败仍会显示缩略图。若复制和下载同时灰掉，先查原图请求；若下载可用而复制灰掉，再查安全上下文和图片剪贴板接口。本机桌面 Chrome 对实际派工单接车照片、工单相册组件做了同图对照，并复现原图请求失败和缺少 ClipboardItem 两种灰态。复制工具的 6 项模拟测试通过。用户电脑的钉钉版本、具体照片入口和粘贴结果未核实。分析见 outputs/dingtalk-desktop-photo-copy-20261126.html。

## 出车申请按月统计用车与漏还车 — 2026-11-26

- 人员汇总支持按用车次数、漏还车次数分别升降序。本店合计固定，排序保存在报表层，切月、刷新或从明细返回时仍沿用；切换排序直接使用已加载的人员数据。390px 手机 Chrome 下，180px 的选择框会截断“漏还车次数从多到少”，已加宽并按长姓名换行复核。

- 「用车统计」按北京时间的出车月份和本店用车人账号汇总。每条有出车时间的行程计一次用车（含用车中），其中管理员代登记的行程同时计一次漏还车。原漏登记查询带有仅代登记的过滤条件，不能直接作为用车总数。新汇总一次读取两项计数，原漏还车接口保留。个人用车、漏还车各自分页查原单。
- 新索引 `202611260002_vehicle_trip_usage_month.sql` 已应用于 5173 对应的本地开发库。专项使用独立临时数据库验证跨月、同名、正常归还、零漏还、用车中、待审批和门店权限；原异步服务改造时须保留权限失败返回 rejected Promise 的行为。手机 Chrome 验证长姓名换行及两项次数分别打开明细。

## 本地工作台数据加载恢复 — 2026-11-26

- 5173 的工作台已显示管理员身份和未读数，但待办数量报错、归档显示 0 张。实际 API 在 8788，连接本机 54322 开发库。缺少 202611160001、202611190001、202611190002、202611260001 四项迁移；其中工作台工单查询依赖 `work_orders.advisor_user_id`。用仅加载 `.env.local` 的迁移脚本按顺序补齐后，刷新同一浏览器会话，归档恢复 68 张、待派工 7 单、待检验 4 单，无需重新登录。排查时应核对实际预览库的 `schema_migrations`，隔离库回归不代表预览库已升级。

## 管理员代登记还车与月底统计 — 2026-11-26

- 车辆仍占用会同时拦截新申请和批准已有申请，处理入口放在上一笔“用车中”的原单。管理员在待审批单遇到占用时可跳原单处理，再返回继续审批。同店管理员仅能为他人代登记，普通还车仍要求本人本轮的公里数照片。
- 原单按用车人留痕，代登记人和操作时间另存，照片选填。选图时必须按实际上传的管理员、本单、本轮校验。本人和管理员的还车操作共用原单行锁，同一趟只按首次成功的操作计数。普通还车、旧收车审核、无照片的历史单均不推算为漏登记。
- 漏登记统计按本店、原用车人账号和北京时间的实际出车月份查询。11 月 30 日出车、12 月 1 日补登记会增加 11 月次数，明细保留 12 月的操作时间。上线时先应用 `202611260001_vehicle_trip_proxy_returns.sql`；正常列表及申请/审批没有新增查询往返，统计仅在打开时查询，使用仅覆盖代登记单的部分索引。
- 通过隔离 PG 17 和 Chrome，从受阻的待审批单跳原单、无照片代登记、返回批准下一单，再从个人统计点回原单。360/390 像素下检查了长姓名、确认说明、面板内边距与按钮间距；截图在 `output/playwright/trip-proxy-return/`。占用错误已有跳转提示时，额外的 toast 会在跳转后遮挡弹窗，已针对这种冲突移除重复提示。界面截图须等弹窗完成缩放并把统计卡滚至底部导航上方。
- `npm run check` 通过（1165 项通过、40 项按环境跳过，类型、构建与资源预算通过）。车辆专项 22 项全过，隔离 PG 17 的 `check:release` 共 35 套、241 项全过、零跳过。首次跨宿主验证时 Docker 数据库时钟快约 2.8 秒，采购一秒过期夹具在未改代码的基线也会失败；最终把 Node 和数据库放在同一虚拟机验证。日志 `/private/tmp/vehicle-proxy-sameclock-final-20261126.log`。此次没有应用生产迁移或部署。

## 待开工客户确认项目删除 — 2026-11-24

- 「保存维修项目」原先会拦截全部已安排的客户确认项目。现在按被删项目的状态和开工记录判断，兼容早期没有 source 的客户确认记录。检验待定项目沿用专用撤销入口。
- 删除须在同一派工事务中更新维修清单、客户确认清单与版本，并把原确认记录保存到派工事件。遗留的确认记录会让润丰写回重新带出已删项目。数据库回归覆盖一项已完工加一项待开工、重复保存，以及开工后拒绝删除。

## 代码复审与修复 — 2026-11-19

- 归档切为摘要后，展开详情会另调 GET。详情必须复用列表的可读范围，包括跨店纸质收件人、已分配技师、已领取检验员。写入仍按本店负责人或管理员校验，跨店只读响应剔除签字令牌。通用文件上传显式摘取公开字段，车辆铭牌走维修任务的人员、轮次与状态校验。仓管岗位共享铭牌/配件照片要求照片已归属有效业务工单。
- 单项识别车牌或 VIN、行驶证 OCR 缺少其中一项时，润丰查档要带齐表单中已有的另一项。异步保存 OCR 记录时保留人工修正，OCR 无单位时保留已选单位编码。签字预览只列正式项目会让全为待确认项目的单据展示空清单。现场与远程共用项目投影，明确客户后续决定，公开接口不返回内部原因和人员记录。
- 配件待办须按申请人保留跳转目标，兼任仓管在配件列表沿用仓管筛选。个人待办不能仅按原单结算状态排除仍有活跃派工的追加轮次，也不需要把仓管全店所有已结束的历史记录传给 Node。后续 submit-order/submit-review 按当前领取人的检验通知资格入队。待定项目安排给兼任检验员时不会自动释放有效领取，撤权或停用才移交。35 组 PostgreSQL 套件含上述通知、领取、待办与重试情形。
- 首轮数据库验证发现旧检验测试仍期望取消兼任者的领取，已按角色政策更正并补反向用例。行驶证历史排序首轮出现一次不同结果，随后的 18 次单独运行及全套复跑均通过，首次差异的确切原因未证实。历史照片用例现显式设置上一趟进厂的选择时间，还核对再次保存旧单不会重写该时间，最终该用例再次通过。
- 新单经办人以服务端登录账号 ID 为准，更新草稿时不接受客户端换人。现场签字、远程签字确认、附件、客户资料、润丰操作、纸单接手、待办、站内信与推送按同一规则识别本人。纸单由其他顾问接手时应同时更新姓名与 ID。上线需先按顺序应用 202611190001 和 202611190002 两项迁移。前者新增可空外键，后者更新通知触发器，无存量工单回填或新增定时任务。
- 业务方已确认同店经办人不会重名。仅存经办人姓名的历史工单继续按同店姓名匹配，已记录员工账号 ID 的工单按 ID 匹配。
- 多人提检用例必须像真实服务一样携带全店人员。只在领取步骤提供检验员、最后一名技师提交时漏传，会把仍在职的检验员错误模拟成已调店。覆盖有效领取人、纯管理员保留领取与停用或撤权后重新开放领取。
- 本地 npm run check 共 1205 项，1165 通过，40 项按环境条件跳过，类型、构建和包体预算通过。隔离 PostgreSQL 17 下 npm run check:release 共 237 项全过、零跳过。Chrome 手机宽度下复核现场和远程签字页（360/390 像素，长项目名四行/三行、列表行内距 12 像素、无横向溢出）以及按申请人打开仓管待办（390 像素）。钉钉和润丰未真实投递或写入。生产负载未实测，已有 Vite 大块提醒仍存在。复审报告见 outputs/code-review-20261119.html。

## 检验参与规则复审与补漏 — 2026-11-16

- 复审发现并修复两处遗漏：①站内消息capture_inspection_inbox仍按旧参与名单过滤，新增202611160001迁移替换函数，不改已应用008；②回审新增项目reviewAssignment直接因检验员进入technicianIds清空领取，现传入统一canInspect，仅权限失效才清空。有效角色优先roles/role兜底与shared一致；新迁移不补发历史消息、不更改已读。
- 真正执行外包登记/完工→追加店内维修→工人完工→通知→原外包经办兼检验员领取/检验，全程保留历史参与记录。补充实际DispatchTaskDetail/useInspectionDraft五项组件回归（其他视觉组件替身），覆盖检验员/管理员领取并打开提交弹窗、纯顾问/技师不可检验、错误领取人与撤权不允许提交。无布局改动，无本轮浏览器验收。
- 全量npm run check1177项：1137通过、40环境跳过、0失败，类型/构建/包体通过。一次性PG17 dispatch集成50项零跳过通过，personalInbox集成1组通过，日志/tmp/inspection-review-check.log、/tmp/inspection-review-pg.log、/tmp/inspection-inbox-review.log。首轮PG发现回审领取清除遗漏；外包none材料登记已自动开工，夹具重复start-order应删除，并非产品无法开工。
- 性能：没有增加SQL/定时器/OpenAPI调用，通知触发器移除参与JSON遍历；仍在事务内按同店启用检验角色生成消息，不声称生产性能实测。迁移仅在隔离测试库执行，开发与生产未应用；上线必须包含新迁移。没有修改生产工单、发送真实通知、提交、推送或部署。
- 已有边界：纯检验员可发起返工/追加或处理本人检验待定派工，但普通assign/reassign和外包进度登记仍需manager/advisor。用户最新澄清重点是外包旧操作记录不能影响后续检验，并未明确授权本轮新增普通派工权限；报告单列此边界，不把纯检验员可做全部外包操作当成事实。报告outputs/inspection-eligibility-review-20261116.html。

## 维修参与限制按角色收窄 — 2026-11-16

- 用户明确“不能自检”只对普通维修工（外派除外）生效，其后列管理员/顾问/检验员开放权限。已将shared参与判断改为三类角色豁免，兼任维修工也豁免；外派field与非technician同样不受参与限制。独立检验权限仍由canInspect判定，纯顾问/纯维修工并不会因此新增检验权；门店、停用、当前领取人及版本校验不变。
- 用户最后“开放这个权限”紧接谁能派工的问答，可能指取消参与限制，也可能指给检验员新增派工改派；已用异步问题明确区分，等待答复。当前没有增加检验员派工权限，scheduling仍manager/advisor，不应按首条进度口头假设误认为已新增。
- npm run check 1172项，1132通过、40环境跳过、0失败，类型/构建/包体预算通过；日志/tmp/participation-role-check.log。管理员参与后仍可检验的反向旧断言已更新，普通顾问无检验权及跨店/停用保持原测试。未推送、未部署、未修改生产数据。

## 检验员不再受维修参与限制 — 2026-11-16

- 用户明确取消检验员的维修参与/自检限制。新增shared/inspectionEligibility统一参与判断：有效inspector角色直接允许，不因负责人、开完工操作人、technicianIds或participantIds排除；无检验角色的管理员仍保持既有参与限制。停用、跨店、角色撤销、状态/版本、普通检验员须领取与当前检验人校验继续生效。
- 前端领取/检验/回审、指定检验员列表与服务端claim/reassign/inspect共用规则；通知、待办、照片读取沿用canInspect自动一致，修改无候选通知提示和旧禁止自检说明。参与记录保留，不删除或伪造旧历史；现有检验员加入维修不再仅因此撤销领取。无新增schema、SQL、定时器或远程调用。
- npm run check通过：1171项，1131通过、40环境跳过，类型/构建/包体预算通过；其后追加HB11035同类旧外包操作人场景，wholeRepairPolicy四项通过。更新相反的旧测试预期，保留禁用/跨店/撤权、未领取、错误领取人、过期版本回归；数据库dispatch集成场景已更新但本轮未运行独立数据库。日志/tmp/inspector-rule-check.log、/tmp/inspector-extra-test.log。未做手机端新条件渲染验收。
- 当前main未提交，保留此前UI/配件统计改动；未推送、未部署、未修改生产数据，生产HB11035需发布后才生效。用户追问的历史事件是11月9日16:07对上一轮“加装倒车影像”登记开工/完工，仅证明操作进度，不证明亲自维修。

## HB11035检验受阻只读核查 — 2026-11-16

- 生产HB11035是车牌，派工号A67673，工单WT-20261028-F8DDB176ED9A。当前repairRound=1，三个项目待检验，inspector_id空、needsReview=false。当前负责人李富强/马靖，但participantIds仍含牟禹臻；本店当前唯一启用且带inspector角色/成员标记的人员是牟禹臻，因此独立检验名单为空。其他管理员可执行检验，与用户截图“开始检验”一致，不可把通知名单为空说成所有管理员无检验权限。
- 历史事件证实牟禹臻11月9日16:07操作旧外包项目“加装倒车影像”的开工、完工；11月13日新追加轮次、15日转内部派工后，旧参与ID仍在当前任务。当前3项目无牟禹臻负责/开完工记录，阻拦来自跨轮保留的参与名单；未删除数据或代为检验，尚未修复。
- DMS注册404，使用既有SSH xinyu_new及生产配置，只读事务/5秒statement_timeout、单工单和有限18事件，无业务写入或常驻开销。Windows默认PowerShell不接受&&/cd /d，改EncodedCommand；dispatch_events时间列是at而不是created_at。根目录旧代码存在但部分新模块缺失，不能将根目录文件当成已核实当前release；结论以生产数据和截图为主。

## 配件待办按申请统一统计 — 2026-11-16

- 个人配件待备齐改按warehouseRequests拆分个人/旧共同申请，复用matchesPartsStatus待备料或部分备齐，独立ID及申请人说明；页面显示“待处理19份申请”。仓管查询不提前排除完成状态的候选，最终由同一备料条件筛选，避免活跃维修轮次遗漏。
- 七项个人待办/排序回归和类型检查通过，覆盖多人申请、部分备齐、备齐/none排除及未接单/回审锁定/待检验排除。IAB501px实测列表14+5=19、我的待办配件19一致，总待办22另含报价2、采购1；卡片留白正常，未修改业务数据。改动main未提交推送。

## 询价刷新移入搜索栏 — 2026-11-16

- 询价记录刷新移至搜索右侧，复用search-refresh-toolbar，保持原load/run及busy行为；供应商/分析页保留刷新入口，避免随移动丢失。501px手机实测按钮同排、卡片14px内边距、列表间距正常；类型及diff检查通过，未提交推送。顺带确认配件申请页面默认最新在前和重复标题移除已实际显示，补足上轮502时未完成的页面复验。

## 配件竞价重复信息精简 — 2026-11-16

- 按用户连续反馈移除页面内重复标题及“更新于”时间，保留顶部主标题；工具栏只显示刷新和新建配件询价，局部procurement-toolbar去除多余padding，不影响供应商门户标题。
- 类型与diff检查通过；IAB当前501px手机布局确认标题/时间已移除、按钮同排、卡片内边距及相邻区块间距正常。没有点击业务按钮或改变数据。改动保留main，未推送部署。

## 配件申请标题与默认排序 — 2026-11-16

- 移除页面内重复h2，保留顶部主标题、待处理数量与区域无障碍名称。前端初始筛选、页面兜底和共享服务端排序默认均改newest，按各申请recordedAt降序，缺失/非法时间仍在末尾；其他手动排序保留。注意只改下拉默认文字不会改变首次请求，必须同步controller及共享函数。
- 类型检查、两项既有排序测试通过。当前IAB用户已切至维修技师页面并显示API 502，未操作其身份或当前页面，手机渲染复验未完成；此次未改CSS。当前main上未提交改动，未推送或部署。

## 移除进货单快捷入口 — 2026-11-15

- 仅在工作台快捷入口过滤“进货单生成”，保留主导航/更多菜单、权限与页面。管理员快捷入口现为委托开单、派工台、检验任务、出车申请。
- 类型/diff检查通过；独立IAB页确认主导航仍有进货单生成，360px快捷区为两行两列、间距正常、无横向溢出，截图output/playwright/shortcuts-updated.jpg。用户原页正在委托开单，未切换或操作该表单；临时页已关闭、视口恢复。未部署、未推送。

## 工作台搜索与刷新排列 — 2026-11-15

- 刷新列表移至搜索框右侧，共用一行并保留原回调、加载状态及无障碍名称。待客户确认跟进和润丰更新统一边框按钮，操作区左右排列、8px间距并允许换行。未触发润丰更新或修改业务数据。
- IAB当前页面500px及360px核对：搜索/刷新同排、卡片16px内边距、按钮间距、状态长文换行和筛选换行正常，360px无横向溢出；临时视口已恢复。类型检查及diff检查通过，未部署、未推送。
- 编辑注意refreshReport在列表和详情弹窗各出现一次，移动列表工具栏时须定位列表位置，避免全局替换误插入详情；本次类型检查发现后已修正。

## 换牌及 VIN 档案冲突提示 — 2026-11-15

- VIN 命中但当前车牌与润丰旧车牌不同，返回 conflict 并显示两边车牌、核对行驶证及先到润丰更新车牌/VIN 后重新查询的指引，禁止旧档案静默回填覆盖当前车牌。确认候选车牌不能绕过真实换牌冲突；空格/分隔符候选规则保留。只有车牌命中但档案 VIN 与输入不同也返回明确冲突，不再覆盖输入 VIN。
- 既有候选 VIN 冲突补润丰更新指引，普通冲突及关闭候选弹窗后均提供重新查询。移动端长文与按钮并排会挤窄正文，故普通冲突按钮放正文下方；IAB 360px 真实组件夹具验证换行、内边距、无横向溢出、点击回调，临时夹具已清理，无业务写入。
- 截图可见 VIN 为17位，但截图不足以确定当时校验失败原因；没有把格式校验错误一律归因于润丰。保留原格式校验与员工输入。未查询或修改润丰真实档案。
- 类型检查、31项定向回归、diff检查通过；覆盖旧牌/新牌、单车牌不同VIN、更新档案后恢复匹配、原文候选、多车型/单位。无新增数据库请求/轮询/schema，仅处理已有查询结果；未部署、未推送。保留本聊天此前应用更名修改。

## 应用更名 — 2026-11-15

- 应用 HTML 标题由“机动车修理委托书数字化管理系统”改为“鑫裕数字化平台”。全仓检索确认运行代码仅此一处旧名称，没有动态 document.title 或钉钉 setTitle 覆盖。仅修改浏览器/WebView 文档标题，不涉及页面布局和业务行为。
- 钉钉工作台入口名称由钉钉后台单独配置，修改 HTML 不会自动同步该名称。本轮未操作钉钉后台、未部署、未推送。

## 本地维修工未读消息演示 — 2026-11-11

- 按用户要求，给本机 `u_dev_technician`（李富强）创建 5 条站内未读消息，关联现有 `WT-DUMMY-MULTI-20261104-01` 至 `05`。只插入 `personal_inbox`，不创建钉钉发送任务、不改变维修阶段；创建前通过 `getDispatchTask` 校验每个目标的访问权限，事务内用未读列表和汇总确认共 5 条未读，消息 ID 5–9。
- 演示事件键前缀 `local-unread-demo-20261111:` 可用于精确识别；重跑同键只重置这些测试消息。不要插入 `dispatch_notifications` 模拟站内未读，否则可能触发推送。点击消息卡片会标为已读，因此核验只读 repository，保留用户可查看的未读状态。未访问生产、未发送真实消息。

## 车辆卡片样式微调 — 2026-11-11

- 后续按批注将车型段落下方 margin 从 24px 缩为 12px；浏览器计算样式核对生效。用户正在编辑车辆弹窗，未关闭或干扰表单。

- 按页面批注为保险信息增加 14px/16px 内边距、8px 行间距及浅底色；用 flex 间距替代 br，保留长文字自动换行。编辑按钮加装饰性 Pencil 图标并保留文字，停用按钮使用 Ant Design danger，启用按钮保持正常样式。
- 类型检查与 diff 检查通过；在用户当前 533×679 浏览器核对保险区留白、图标和红色停用按钮。未点击停用或改动车辆数据，未部署。

## 公司车辆保险及 Excel 导入 — 2026-11-10

- 用户要求车辆管理维护保险、过期不能出车、Excel 批量更新，确认提前 30/7/1 天及到期当天通知管理员和服务顾问。实现另含过期一次提醒，首次导入或恢复服务只补当前阶段。按北京时间自然日，到期当天有效、次日过期；未录入／未生效也禁止申请、审批及旧确认出车，已出车可还车。服务端在车辆行锁内复查，不只依赖前端禁选。
- 新迁移 `202611100002_company_vehicle_insurance.sql` 新增起止日期、明细 JSON、去重通知表及到期索引。本地开发库已应用，生产未应用。上传原 Excel（实际验证解析 10 辆）按新车牌匹配，预览后整批事务保存；保留现有 ID、品牌、启停状态，表外车辆不删。新车品牌暂取车型列；原车牌只留备注，不按多个历史牌号猜测匹配。年审原文保留，保险列拆起止日期。3 MB/500 行/16 MB 展开上限，重复牌号及无效日期拒绝，重传不重复建车。
- 提醒沿用现有钉钉发送及结果查询，按车／保险到期日／阶段／接收人唯一键去重，发送前复查当前保险和用户岗位；已续保或阶段过时取消旧待发消息。发送前校验失败可重试，发送结果未知不盲目重发；lease 防重复领取。每小时扫描一次，每分钟最多处理 10 条，按门店合并管理员与顾问岗位同步；无新增客户端轮询或业务请求扫描。真实钉钉送达未验收，未发送真实消息。
- `npm run check`：1079 通过、35 环境跳过，类型／构建／包体预算通过；隔离库测试覆盖过期阻止申请和审批、恢复、导入权限／幂等／保留停用、提醒去重／续保取消／发送前故障重试。Chrome 390 px 导入预览及长文字卡片通过，原用车 360/390 px 流程仍通过。日志 `/tmp/insurance-final-check.log`、`/tmp/insurance-integration.log`、`/tmp/insurance-worker-check.log`；截图 `output/playwright/trip-approval-correction/insurance-*-mobile.png`。
- 测试注意：已关闭 Ant Design Modal 仍可能保留 DOM，同文案应限定车辆卡片选择器；截图前滚动到预览卡片等待定位稳定。部署先迁移再同步代码，并及时导入保险，旧车缺保险会被拦截；未部署、未推送、未导入生产车辆。操作说明 `docs/vehicle-insurance.md`。

## 指定生产单删除及 SSH 通道 — 2026-11-10

- 用户授权删除 `WT-20261026-8A6A8D6A7724`。通过现有 SSH 别名 `xinyu_new`、`C:\apps\XinYu_H5` 的生产配置及 `delete-production-test-orders.mjs` 先预览后精确删除。预览为待处理纸质委托书、无车牌／派工号／润丰关联；执行返回唯一 deletedPostgresOrderIds，润丰 found=false。删除后再次只读预览明确两库均无此单；脚本此时返回 1 属于“不存在”校验，不是删除失败。
- DMS 插件 `/register` 404 与 SSH 无关，不应直接判断所有生产访问不可用。先检查已有 SSH 配置；该 Windows SSH 默认 shell 是 PowerShell，多条命令用分号，不能用 cmd 的单个 `&`。精确主键删除未重启服务、未修改其他单据或车辆主数据，无持续运行开销。

## Windows 部署锁冲突 — 2026-11-10

- 用户提供的部署日志在 `deploy-windows.ps1` 获取 `.deployment.lock` 的 `File.Open` 处失败；尚未安装、迁移或切换。文件存在不等于锁残留，异常说明有活跃句柄占用，仅凭日志不能确定具体进程。先检查同一 AppPath 的上一轮云效部署，等待完成或确认卡住后取消该部署，勿删除锁或停止业务 PM2。
- 新增 `DeploymentLockTimeoutSeconds`（默认 300、范围 0–3600），只重试 Windows sharing/lock violation 32/33，每 2 秒尝试、每 15 秒提示；超时停止，其他 IO 错误立即抛出。继续持有排他锁至 finally 释放。无竞争时无等待，无业务请求开销；流水线总超时需计入等待上限。
- `npm run check` 通过；新增 Windows 子进程锁测试覆盖占用超时、释放后继续及成功后句柄释放，本机 macOS 跳过，尚未在 Windows 实跑。部署包须重新生成，旧包重试不会获得新逻辑。未连接服务器、未清锁、未推送或重新部署。

## 申请凭证改回公里数照片 — 2026-11-10

- 用户再次明确：申请上传**公里数照片**，不是行驶证。本节覆盖下方“用车流程最终更正”的凭证类型；审批通过即出车、收车交照片直接完成的状态流程不变。
- 新申请恢复 `departurePhotos`，服务端必填校验及新记录 `departure_evidence=mileage`；前端恢复仪表盘示例、公里数预览与驳回提示，保留仅拍照入口。已存历史 `license` 类型不重新标注；已应用迁移不改写，本次不需新增迁移。
- 全量 `npm run check` 通过（1049 通过、32 环境依赖跳过，类型、构建及资源预算通过）。临时数据库 + Chrome 完整申请／审批／还车测试通过，包含 360/390 px 页面。UI 集成读取 `dist`，必须先等构建结束再运行；与构建并发会读到旧文案。日志 `/tmp/mileage-correction-check.log`、`/tmp/mileage-correction-integration.log`，截图 `output/playwright/trip-approval-correction/`。未部署、未推送。

## 本地工作台加载失败 — 2026-11-10

- `localhost:5175` 显示“无法完成登录或加载数据／服务器处理失败”时，用户身份和统计仍能显示，实际失败的是列表查询。只读复现 PostgreSQL `42703: column wo.legacy_approved does not exist`，本地数据库缺 7 项迁移；隔离测试库已应用全部迁移，不能据此认为日常开发库也已更新。
- 确认 `.env.local` 数据库地址为本机后，用现有迁移脚本补齐缺失迁移（至 `202611100001`），未访问生产数据库。列表查询恢复：共 68 条，首批 20 条；浏览器刷新后错误提示消失、无号单据按创建时间降序展示。无需修改登录或排序代码。

## 无派工号单据置顶 — 2026-11-10

- 用户要求替代旧“空派工号最后”规则：按派工号排序时，无派工号单据始终置顶，组内按工单创建时间晚→早；有派工号继续按既有数字尾号及完整号码规则排序。派工号升／降序均适用；显式创建／更新／派工／完工时间排序保持原有规则。
- 共用比较器优先使用 `createdAtIso`，再使用 `createdAt`；无有效时间的旧数据排在无号组末尾。SQL 必须在 LIMIT/OFFSET 前应用同一规则，不能只重排当前页。派工任务、完工项目、运营项目和待定跟进补传原工单创建时间，不以派工或完工时间冒充创建时间。
- 注意 `work_orders.dispatch_no` 为 NOT NULL，数据库无号测试应使用空字符串／空格；共享比较器另覆盖 null／缺失值。新增分页回归覆盖无号跨页、两个派工号方向、保留创建时间排序；无新增数据库查询或迁移。
- 验证：`npm run check` 通过（1049 通过、32 项环境依赖跳过，类型、构建、资源预算通过）；本机临时数据库分页集成通过，测试库已清理。日志 `/tmp/unnumbered-sort-check.log`、`/tmp/unnumbered-sort-integration.log`。本次未改布局、未部署、未推送。

## 用车流程最终更正 — 2026-11-10

- 用户明确更正：申请时上传的是**行驶证**；出车仍须人工审批，通过即自动出车，不是申请即出车。收车提交公里数照片后直接完成，不再人工审核。本节替代下面 11 月 9 日的自动出车／收车审核规则，不得仅凭“自动出车”省略审批。
- 新申请改传 `licensePhotos`，保存为待审批，审批事务同时记录审批人与出车时间；待审批禁止调用 depart 绕过审批。旧缺照片待审批可补拍，补拍立即确认供审批人查看；旧待出车兼容入口保留，不能批量出车造成车辆冲突。
- 新迁移 `202611100001_vehicle_trip_approval_departure.sql` 区分 `departure_evidence=license/mileage`，旧公里数照片不重标为行驶证；将已有还车时间的待收车审核记录转为已还车，保留时间且不伪造审核人。历史审核字段／轮次／照片保留，旧审核接口停止推进状态。部署先顺序应用迁移，再同步更新前后端与通知 worker。
- 工作台待办、筛选与通知恢复出车待审批；批准消息明确已出车，收车消息明确已归还。旧“申请即出车”和“收车待审核”消息载荷不在新状态下复活。新申请使用行驶证拍照入口，不再展示仪表盘示例；还车保留公里数拍照。无新依赖、轮询或列表关联查询，继续使用车辆行锁及占用索引，未做大规模性能基准。
- 验证：最终全量检查通过，1047 项通过、32 环境依赖跳过，类型／构建／资源预算通过；隔离数据库申请流程及并发占用共 7 项通过；最终 Chrome + 临时数据库流程通过，含旧待收车审核迁移、旧待审批补拍、行驶证真实预览、审批即出车、直接还车、待办跳转、360/390 px 换行与间距。照片懒加载须滚动到整个照片容器，只有标题可见时图片可能仍在视口外。
- 日志 `/tmp/trip-correction-final-check.log`、`/tmp/trip-correction-integration.log`、`/tmp/trip-correction-ui-final.log`；截图 `output/playwright/trip-approval-correction/`。未部署、未推送、未改现有业务库、未发送真实通知；钉钉真机相机仍未验证。保留其他并行工作区修改。

## 自动出车、人工收车审核 — 2026-11-09

- 本节替代下节的“出车前审批／本人再次确认”规则。新申请拍照后提交即进入用车中，出车时间由服务端记录，不伪造审批人。还车先提交本次照片进入待收车审核，本店其他管理员通过后才进入已还车并释放占用；退回须填写原因，回到用车中重新拍照。管理员不能审核自己的还车。
- 新增 `202611090002_vehicle_trip_return_review.sql`，部署前须应用并一起更新前后端和通知 worker。迁移只增加状态、审核字段、轮次及占用索引，不批量改变历史申请状态。当天 `202611090001` 已用于其他迁移，不复用其版本号。旧待审批／待出车可由本人补拍并确认出车或取消，旧已完成申请保留原记录；旧 approve API 仍校验照片、启用与占用并直接出车。
- 收车审核前继续占用车辆。新申请与历史出车都在车辆行锁下检查用车中和待收车审核两种状态，新增非唯一部分索引支持查询；不添加可能被历史数据阻塞的唯一约束。普通列表不增加关联查询，无新依赖、轮询或后台进程；未进行大规模性能基准。
- 还车照片和申请均保存 `returnRound`。退回递增轮次，旧照片和操作快照保留，不能重用于新提交；审核必须携带当前轮次。上传幂等键也包括轮次，否则同一图片再次拍传可能返回上一轮附件。通知发送／接收人解析同样核对轮次，旧待审核通知不会在重提后复活；旧 create 通知的待审批载荷不能变成“自动出车”通知。
- 工作台 TodoOverview 的统计、分类文案和 WorkbenchPage 跳转一起改为 `return-review`，否则新审核虽然在申请详情可操作，却不会出现在管理员待办。历史 `pending` 查询仍保留。
- 最终 `npm run check` 全部通过（999 通过、30 环境依赖跳过，类型／构建／资源预算均通过）；隔离 PostgreSQL 的完整流程与并发占用 7 项通过；最终 Chrome + 临时库 UI 全流程通过，含360/390 px长文字、退回弹窗及提示间距、照片真实加载、两轮还车、桌面和工作台待办跳转。日志 `/tmp/auto-trip-final-check.log`、`/tmp/auto-trip-integration.log`、`/tmp/auto-trip-ui-final.log`；截图 `output/playwright/trip-return-review/`。
- 初次全量检查遇到并行工作区的 workbench 资源预算超限；隔离快照还原本次用车前端修改后仍超限，未通过放宽预算解决。随后最新工作区的最终全量检查已通过。浏览器检查需先滚动到照片区再等待懒加载实际图片，不应先定位尚未生成的图片角色；不要用临时 toast 的自动消失作为业务完成条件。
- 未部署、未推送、未修改现有业务数据库或发送真实钉钉消息；未验证钉钉真机相机。保留工作区其他并行修改。

## 申请用车时拍摄公里数照片 — 2026-11-09

- 新申请必须带 1–9 张 `departurePhotos`，照片、附件确认、申请、操作及通知在同一数据库事务内保存。提交后照片即为已确认凭证，审批人可查看；不能等到出车时才确认附件，否则审批人看不到。出车仍须由本人确认，保留车辆停用、同车占用、审批与时间记录规则。
- 已有申请照片时，出车从服务端读取已确认照片，拒绝重复上传。历史无照片申请仍可在批准后补拍，不能直接移除旧上传 API 或旧申请的入口。还车继续独立拍照并确认。
- 申请及出还车共用 `TripCameraInput`，仅保留 `capture="environment"` 拍照入口；桌面／各钉钉 WebView 对原生 capture 的实现不同，Chrome 自动化只验证入口属性和照片处理，没有验证手机实际相机。不要将其描述为服务端能证明照片来自实时拍摄。
- 图片沿用客户端压缩；Base64 合计限制 12 MiB，为现有 16 MiB HTTP 请求上限留余量，不新增依赖或迁移。操作幂等指纹包括申请照片，相同请求重试不会重复建立申请或附件。存储对象与数据库事务不共用回滚机制，失败事务不会留下业务记录，但仍可能遗留未引用的存储对象，和原上传路径一致。
- 验证：`npm run check` 通过（988 通过、30 项环境依赖跳过，类型与构建通过）；本机隔离 PostgreSQL 的申请流程与车辆并发占用测试全部 7 项通过。最终 Chrome + 隔离数据库流程验证通过，覆盖缺照片、损坏照片／多图中途失败、超量／超大、重复请求、审批前预览、批准后无上传控件、拍照预览及移除后提交、360/390 px 换行与间距、桌面布局及权限隔离。截图在 `output/playwright/trip-notifications/`，日志在 `/tmp/vehicle-trip-{check,integration,ui}.log`。
- 浏览器测试注意：Ant Design Form 的 name 渲染为表单 id；虚拟 Select 用键盘选择；必填标签含星号，提交按钮过渡期可能带 loading 可访问名称。使用稳定的控件定位和视口截图，避免 fullPage 截图的移动端固定层重复。现有大包警告仍在；未部署、未推送、未修改现有业务数据。

## UI review — 2026-11-04

- Keep page titles, actions, counts, and layout responsible for orientation. Avoid adding slogans, repeated navigation explanations, role summaries, or repeated photo-preview instructions.
- Keep information that changes a user's decision: required photo angles, signature-link invalidation, deletion consequences, permission restrictions, synchronization failures, and analytics definitions. Do not remove accessibility labels when simplifying visible copy.
- Do not derive a comparison metric from a current total. The old `MetricCard` displayed its current value as a fabricated increase over yesterday; it now displays only the supplied value.
- Use `CopyTextButton` for text and links. Direct Clipboard API calls can fail in older DingTalk WebViews and insecure contexts; the shared copy utility handles the fallback and restores focus inside dialogs.
- Keep procurement API mutations in `useProcurement`; page components compose forms and close drawers after successful saves. Preserve the existing refresh order and error handling.
- Remove styles and configuration that become unused when removing explanatory UI. Check both mobile and desktop layouts after doing so.
- The root handoff file did not exist before this review. The separate `docs/runfeng-integration-handoff.md` covers the Runfeng integration.

## Verification

- `npm run check`: tests, TypeScript checking, and production build passed (798 passed, 21 skipped).
- Browser checks covered the mobile technician list, mobile/desktop workbench, and desktop procurement list using the local development server.
- Actual DingTalk device testing and deployment were not performed. The build still reports chunks over 500 kB for the existing chart/PDF bundles.

## Company vehicle search — 2026-11-04

- Vehicle management filters the complete loaded list by plate, brand, or model in `useCompanyVehicles`, ignoring case and surrounding whitespace. If the list API becomes paginated, move search to the server to avoid searching only the loaded page.
- Adding a hook while the development page is open can leave React hot reload with the previous hook order and a blank page. Reload once before diagnosing this as a persistent runtime issue; a fresh load passed the browser checks.
- `npm run check` passed (798 passed, 21 skipped). Browser checks verified model search, case/whitespace handling, no matches, and clearing back to all eight local vehicles.

## All-employee order entry — 2026-11-04

- All supported employee roles can create orders, upload opening documents, use vehicle recognition/reference lookup, edit their own unsigned orders, and initiate customer signatures. Existing same-shop and responsible-person checks still apply. Ownership follows the existing `advisor` name field; creating an order sets it from the authenticated employee.
- `server/domain/orderEntryAccess.mjs` explicitly lists opening dependencies that do not require a technician's Runfeng employee binding. Do not extend this exception to dispatch, inspection, settlement, administration, or signature review.
- Direct dispatch still requires advisor/manager permissions. Remote customer signatures still require the existing advisor/manager review. Paper-order processing by other employee roles is limited to their own orders.
- When checking file ownership, require a nonempty user ID/name before comparing; two missing values must never grant access.
- `npm run check` passed: 806 passed, 21 skipped. New tests cover opening endpoint access for employee roles and ownership/cross-shop rejection. Browser verification was unavailable in this turn because the browser connection failed; no deployment was performed.

## Archive toolbar — 2026-11-04

- Search has its own full-width row. Date shortcuts use a compact selected state and an equal-width mobile layout; reset appears only when filters or sorting differ from the defaults.
- Bulk Runfeng refresh now shows its scope and preservation notice in a confirmation popover before starting. Keep this notice available even when reducing persistent helper text.
- Automated checks passed; browser preview remains unavailable because the browser connection failed. Verify the mobile toolbar and confirmation placement on a device before deployment.
- Follow-up: removed the workbench's “归档查询” heading and left-aligned the action row; the separate overview page retains its “工单全览” heading. Set the header's column alignment explicitly: `align-items: center` centers mobile titles/actions when the global `.panel-header` switches to a column.
- Mobile “自定义” and “更多筛选” opened the same drawer. Keep only four date shortcuts on mobile and put custom dates in the drawer; include an active custom date range in the “更多筛选” count. Desktop retains its separate date editor.
- Follow-up browser verification succeeded: the mobile toolbar has four date shortcuts, and “更多筛选” → “创建日期” → “自定义” exposes both date fields. All 18 archive tests and the production build passed.

## Code and permission review — 2026-11-04

- Opening-photo authorization must match `GET /api/files/:id/content`; thumbnails use the same path with `?size=thumbnail`. The former `/api/files/:id` and `/thumbnail` whitelist did not match the real route, so ordinary employees and unbound technicians could upload photos but could not preview them. Keep the downstream file ownership/shop checks in place.
- Technician and inspector work-order lists must include their own orders as well as assigned tasks. Preserve the shop predicate around the entire union, and cover both paginated and unpaginated queries. Empty identity fields must not establish ownership.
- Paper-order notifications intentionally permit some cross-shop reads. Those reads must never return `signatureToken` or `signatureTokenUsed`, including for managers and employees with the same name. Same-shop authorization uses all current role memberships.
- `replaceSignatures` runs during unrelated order saves, workflow transitions and synchronization. Its conflict update must not rewrite `signed_at` when the signer name is unchanged; preserve the existing signature file reference too.
- Every production Runfeng reference lookup/code-check must reject missing configuration instead of returning mock reference data. Keep development/test fixtures available only outside production.
- JSON API bodies are objects. Reject `null`, arrays and primitives with 400 before route handlers destructure them. Empty bodies remain `{}`. Unexpected exceptions are logged on the server and return a generic 500 message; explicit `HttpError` messages remain actionable.
- The older paper-order integration test used the owner's name with a technician role and expected rejection. That expectation became invalid after all-employee opening; it also mutated shared fixtures and caused misleading downstream failures. Use an unrelated employee for rejection checks and a separate fixture for owner success.
- Verification: `npm run check` with `REVIEW_TEST_ADMIN_URL`, `WORKFLOW_TEST_ADMIN_URL`, `PAPER_ORDER_TEST_ADMIN_URL` and `PAGINATION_TEST_ADMIN_URL` pointed at the local test PostgreSQL server passed: 847 tests passed, 18 skipped, zero failures; TypeScript and production build passed. These suites create/drop their own temporary databases and use temporary uploads. No existing business database, production service, or Git remote was modified. No browser/device test was performed in this review.
- Performance: no additional per-request database round trips, dependencies, background workers or schema changes. List queries add the existing advisor ownership condition; signature persistence avoids unnecessary timestamp updates. Large-volume query latency was not benchmarked. The existing chart/PDF chunks still exceed 500 kB.
- Online dependency advisory scanning was not completed: automatic approval rejected the dependency-metadata transfer, and the user chose local code review only. Do not retry it without new authorization. `answer-me-with-html` was not installed; the review report is a self-contained HTML file at `docs/code-review-2026-11-04.html`.

## Role navigation priority — 2026-11-04

- Keep role priorities in `primaryNavByRole`: technician/outsourcing → 我的维修, warehouse → 配件申请, inspector → 检验任务, advisor → 委托开单, employee → 出车申请, manager → 工作台. Use the primary role for ordering and all role memberships for visibility.
- Filter unauthorized/disabled entries before moving the primary entry to the front. Move only the filtered array so shared configuration and the remaining navigation order stay intact. Desktop, the mobile drawer, and the bottom bar all consume `visibleNavItems`; adding a generally available entry must not displace role-specific work from the first position.
- TypeScript checking and production build passed. Browser checks verified the first bottom-nav entry for technician, warehouse, inspector, employee, advisor, and manager, plus the technician's full menu. Restored the original technician test identity afterward.

## Task detail simplification — 2026-11-04

- Keep assignment and start-work instructions out of persistent task-detail paragraphs. Project cards, owner controls, selection state and action buttons provide the structure; retain conditional validation and conflict messages. Removed the repeated assignment, outsourced workflow and parts/start-work explanations.
- Render additional-repair/rework reasons as a full-width field in the existing overview definition list. A standalone paragraph inherited oversized body text; using the shared 12 px label / 14 px value styles keeps the reason consistent with other fields while preserving line breaks and wrapping.
- Verification: TypeScript and production build passed; `git diff --check` passed. Browser checks covered desktop and the reported 527 × 679 viewport, verified the reason typography and absence of the removed copy, and confirmed the project/owner controls remain visible. No business data was changed. The existing large-bundle build warning remains.

## Single-shop follow-up review — 2026-11-04

- The user currently operates one shop and asked to prioritize other defects. Keep existing shop isolation; do not remove checks or expand cross-shop functionality. Continue local-only review without online dependency advisory scanning.
- Dispatch mutations can commit before an HTTP 408/5xx response reaches the client. Preserve the original request ID, body and expected version across ambiguous failures; only definitive rejections clear the pending request. Generate the request ID inside the action's try/finally so WebView random-source failures cannot leave the busy flag locked.
- Pending project names used to accept 200 characters while repair editing and local writeback validation accept 100. The shared limit is now 96, reserving four characters for the 【待定】 prefix. Both draft and registration inputs use it. Existing stored names are not truncated or rewritten; historical overlong entries need explicit correction. The actual Runfeng varchar encoding/byte limits still require its existing server validation and were not verified against a live SQL Server.
- Reject malformed draft pending rows and duplicate IDs before writing. Two rows with the same ID previously duplicated one stable repair item and confirmation history. Same-name rows with distinct IDs remain valid.
- Removed the complete 润丰同步说明 disclosure and its unused icon/styles. 查看维修项目 now uses #1677ff and retains its accessible label and 44 px click area. Browser checks verified the removal and that the blue action scrolls to the matching project without modifying business data.
- Regression evidence: 9 of 11 new cases failed before fixes; the targeted 40-case suite passes afterward. Final `npm run check`: 822 passed, 22 environment-dependent tests skipped, zero failures; TypeScript and build passed. Separately, the dispatch, pending-repair and inspection-deferred PostgreSQL suites passed all 42 cases in temporary local databases; the pending suite passed again after the final name-limit change. `git diff --check` passed. No deployment or push was performed.

## Repair lifecycle follow-up — 2026-11-04

- Personal parts transitions replace the task's shared request with the worker's request while running the scoped policy. Carry the original shared request into start checks, preserving per-person material allocation. The initial full-preparation requirement was superseded by the user's explicit partial-start rule below. Record the actual item owner as the starter and preserve personal pauses. A blocked start must not fabricate start timestamps or participants.
- Accepting a reassignment may have no pending items because existing work is already in progress. Preserve that progress and its original timestamps/actors; do not leave the accepted task in 待接单 merely because no new item starts.
- `reopenRepairTask` must allocate IDs below `repairItemIdFloor`, current/catalog IDs and deferred IDs. Looking only at the current catalog reuses deleted negative IDs across rounds and conflates historical project identities. Persist the new floor with the round.
- Additional project names accepted by `reopen-repair` now have the same 100-character limit as editing, completion submission and local writeback validation. The dialog uses the same limit. Existing stored names are not silently truncated. Pending-repair names still use their separate 96-character limit to reserve the 【待定】 prefix.
- When scheduler deletion leaves only previously inspected projects, restore 维修完成 and enqueue the final writeback snapshot in the same transaction. Otherwise a cancelled settlement addition strands the task in 维修中 with nothing left to submit. Keep completed/submitted items immutable; removal must never mark an uninspected remaining item complete. Replay retains the same event and writeback rather than duplicating them. Writeback validation failures are recorded for handling rather than blocking the local cancellation.
- PostgreSQL integration cleanup can race with connection shutdown: `pool.end()` may resolve before every client emits `end`; an immediate forced database drop then produces “terminating connection due to administrator command”. The deferred-inspection suite now awaits client shutdown, following the existing dispatch/repair-round suites.
- Verification: the new lifecycle regression file passes all 14 cases, including both shared/personal preparation orders, preparation vs issue, acceptance/registration, pauses, history, ID allocation, length boundaries and deletion guards. The four local PostgreSQL suites (dispatch, repair rounds, pending repairs, deferred inspection) pass all 44 cases, with temporary databases automatically removed. The detailed results are in `docs/code-review-repair-lifecycle-2026-11-04.html`. Review remains local-only; no dependency advisory upload, production write, deployment or push.
- Final `npm run check`: 836 passed, 22 environment-dependent tests skipped, zero failures; TypeScript and production build passed. The existing chart/PDF chunk-size warning remains. `git diff --check` passed.

## Runfeng field sizes and independent worker progress — 2026-11-04

- The user explicitly authorized read-only verification of Runfeng column metadata after questioning the earlier 100-character explanation. Actual `dbo.qxwxmxb.hh` is `varchar(200)` and `wxr` remains `varchar(100)`. Fixed-text conversion checks show a Chinese character uses 2 bytes and 【待定】 uses 8. Do not describe 200 bytes as 200 Chinese characters or assume both columns were enlarged.
- The SQL writeback/preflight still used 100 bytes for both strings and converted project names through varchar(100), so 51–100 Chinese characters could be rejected despite fitting the enlarged name field. Project names now use 200 bytes for preflight, transaction validation and conversion; employee strings remain 100 bytes. H5 repair editing/reopen/completion retains 100 characters and pending names retain 96. No Runfeng schema or business rows were changed; actual write integration tests remain gated off without separate authorization.
- Personal parts requests must advance each worker independently. Regression covers A's request becoming ready, A starting and submitting while B still waits, then B becoming ready and completing their own submission without altering A's evidence. Whole-order stage may be 维修中 while individual items remain 待开工. Do not wait for all workers' requests or restart completed/submitted coworkers when another request becomes ready.
- The user clarified: **本人部分备齐即可开工**. Internal repairs now start when any line in that worker's request is prepared/issued; shared requests start only the designated recipient of prepared lines. A legacy whole-batch confirmation with no recipient allocation cannot bypass someone else's separate unprepared request. Keep all pending lines in the warehouse's 部分备齐/待备料 lists. Preparation arriving while another worker is already working must still start the newly ready worker. Started items retain their original timestamps and actors; pauses retain their state with an updated resume stage. Photo-only requests still require whole-request confirmation because they have no per-line readiness.
- Start availability is shared by the server and client through `canStartRepairWithParts`. Completion remains gated on fully prepared own/shared requests; outsourced workflows retain the previous full-preparation rule. Do not reuse `hasUnpreparedParts` as an internal start gate or hide the start button merely because remaining personal lines are pending.
- Authorized SQL verification used metadata and fixed-text conversions only: 100 Chinese project characters passed; employee strings over 100 bytes and unsupported characters were rejected. No actual Runfeng writeback was executed.
- Final verification after the partial-start change: `npm run check` passed (841 passed, 22 environment-dependent tests skipped, 0 failures), including TypeScript and production build; all 44 cases in the four local PostgreSQL suites passed. The 17-case lifecycle file includes the new warehouse visibility/pause/timestamp scenarios, and the primary-action tests exercise partial readiness without permitting early completion. `git diff --check` passed. No browser/device test, deployment or push was performed; the pre-existing bundle-size warning remains.

## Partial preparation labels — 2026-11-04

- Technician cards already use shared `partsStatus`, which distinguishes 部分备齐 when some lines are prepared/issued but the batch is not complete. The selected WT-DEMO-REPAIR-01 had one wholly pending oil line, so its 待备料 label was correct. Do not fabricate a partial state to match an example screenshot.
- Parts summaries and the technician detail notice now use that same partial-state predicate, avoiding 待仓库备料/等待仓库备料 when some material is already ready. Preserve line-level 已备齐/待备料 and completed/issued labels; no extra helper copy was added.
- Verified real components with isolated mock props at 527 × 679 and 1280 × 800, without modifying business records. Removed the temporary preview page and reset the viewport. Screenshot: `/tmp/parts-status-preview-mobile.png`. The 23 relevant tests, TypeScript/production build, and `git diff --check` passed; the existing bundle-size warning remains.

## Role-state explanation and remaining UI gaps — 2026-11-04

- While answering the user's request for the current role views, a local simulation of the real domain and client functions confirmed that `personalTask` filters items and personal parts but retains the whole-task stage (except individual pauses). Thus A partially ready and working / B unprepared leaves B's projects 待开工 and start disallowed, but B's card/detail header incorrectly suggests 正在维修. This presentation gap remains unfixed in the explanation turn; do not report it as already solved.
- Internal `DispatchTaskDetail` shows `task.partsRequirement` only; it maps personal `partsRequests` only for outsourced history. Manager/inspector details therefore lack a per-worker parts summary and can show 尚未登记 despite personal requests. Also unfixed in this explanation turn.
- The model has one `responsibleId` per project. It supports multiple workers on one order, not independent progress for multiple workers on one project. Material lines are not mapped to repair-item IDs; partial personal readiness starts the worker's eligible pending projects together.
- A submitted personal batch can be inspected before coworkers finish: `hasPendingInspection` and the 待检验 filter include mixed-progress orders. Whole-task stage remains 维修中 until the remaining submissions/completion permit a transition. The role comparison is documented in `docs/multi-technician-role-status-2026-11-04.html`.

## Role-state display fixes — 2026-11-04

- The user clarified that parts must be judged by each technician's own request; part-to-project binding is neither needed nor a missing feature. Keep the existing personal partial-preparation start rule.
- Resolved both display gaps above. `technicianTaskStatus` derives the card/detail header from the worker's actual items and submission record. A working / B waiting now renders 正在维修 / 待开工; A submitted or inspected renders 待检验 / 维修完成 while the whole order may remain 维修中. Preserve pause, acceptance, review, empty-item, outsourced and legacy unsubmitted-item semantics. This is a label projection: do not overwrite `personalTask.stage`, which also drives editing and submission actions. Task category filters/counts still use the existing whole-order rules.
- Removed the redundant “等待其他项目/维修工完成” text; a submitted batch may already be inspected. The existing inspection notice now follows the personal status.
- `TaskPartsSummary` renders personal requests under owner names and retains shared material separately. Dispatch detail, order overview and repair-round history reuse it; do not show an empty shared placeholder when personal requests exist or omit shared parts when personal requests are present. Outsourced inherited requests retain their historical label.
- Verification: 58 targeted tests passed, including real domain transitions, personal status rendering, action gates and shared/personal material rendering. TypeScript and production build passed; existing large-chunk warning remains. Browser checks covered 527 × 679 and 1280 × 800 with isolated mock props, plus a read-only existing technician detail. Screenshot: `/tmp/repair-role-status-verified.jpg`. Temporary preview files were removed and viewport reset. No business records were changed; no deployment or push.

## Interactive multi-worker dummy data — 2026-11-04

- User requested runnable dummy data. `npm run mock:multi-repair` created six local orders `WT-DUMMY-MULTI-20261104-01` through `-06`, plates `鲁B测料01`–`06`, dispatch numbers `DUMMY-MP-01`–`06`. Search `DUMMY-MP` with the all-results filter to find every scenario. Stable IDs plus a transaction advisory lock make reruns skip existing orders and preserve testing progress.
- Scenarios: both waiting; A partially ready/B waiting; A fully ready/B partially ready; A submitted/B waiting; A inspected/B partially ready; A personally paused with some material ready/B waiting. A is 李富强 (`u_dev_technician`), B is 维修工乙（模拟） (`u_demo_parts_technician_b`). Each order has two A projects, one B project, three material lines per worker, a clearly labeled local nameplate placeholder and one repair-evidence placeholder per worker.
- The development persona dropdown previously could not log in as B. Added `technician-peer` under the existing development-auth guard. The local fixture script supplies only this mock account's missing binding with synthetic code `DM002`, labeled 本地测试（非润丰员工）; it never overwrites an existing binding or queries Runfeng. Do not use this mock identity/binding in production.
- Entry script rejects nonlocal/production databases, real repair writeback and real DingTalk notification mode. Domain transitions and repositories create consistent task items/history without queueing external messages or syncs. Real writeback was disabled and notifications were mock in the local environment. Browser verification only changed login/navigation, not test-order progress.
- Created 6 orders successfully; reruns skipped all 6. Verified A/B status lists, B login, all three placeholder images loading, and inspector visibility of A's pending batch on 04 while B waits. For the mixed-progress order 04 (whole stage 维修中), the existing file policy requires the inspector to claim inspection before reading repair images; start with “开始检验”. Five authenticated-role tests, syntax checks, TypeScript/build and diff whitespace checks passed; the existing large-chunk warning remains. Restored 李富强 and left the page filtered to `DUMMY-MP`; screenshot: `/tmp/repair-dummy-data-created.jpg`. Local PostgreSQL required sandbox escalation; no production access, deployment or push.

## Multi-worker review and warehouse verification — 2026-11-04

- A personal `edit-repair-items` scope inherits the whole order's working stage. New projects must also pass `canStartRepairWithParts` before inheriting a started state; otherwise an unprepared coworker can bypass the gate by adding a project. Preserve existing started items, partial preparation, personal pauses and later warehouse-triggered starts.
- Resolved the previously documented personal category/count gap. `personalRepairStage` is shared by labels and explicit `personal=true` list queries. Bind that scope to the authenticated worker; never infer it from `technicianId`, since managers/inspectors use that filter for whole-order work. Return original tasks, and do not overwrite `personalTask.stage` used by mutation controls. Personal completion dates use the worker's inspected items. A warehouse+technician membership must not bypass personal date filtering via the warehouse's ordinary history exception.
- Mixed-progress pending inspection now grants eligible independent inspectors the same photo preview as whole-order pending inspection. Reuse `hasPendingInspection` and `canInspect`; read execution mode/review flags in the existing file query. Keep shop, active-role, self-inspection and file-modification restrictions. The previous dummy-data note requiring claim before photo preview is superseded. Removed the inaccurate all-workers-must-finish submission paragraph.
- Warehouse tests cover personal and shared preparation, issue, grouped preparation, remaining pending material after a coworker's submission/inspection, pause preservation, duplicate lines, stale versions and idempotent recipient notifications. Browser verification confirmed DUMMY-MP's 12 requests (5 pending, 4 partial, 3 ready) and order 02's five remaining selectable lines. No dummy order progress was changed.
- New integration regression persists/reloads a mixed order, verifies unprepared new projects, personal lists/counts, unclaimed inspector photo access, continued warehouse preparation after coworker submission/inspection, and replay without duplicate pickup notifications. Three PostgreSQL suites passed all 44 cases in temporary local databases and cleaned them up.
- Pitfall: passing all of `.env.local` into isolated tests leaks development Runfeng simulation/allowlist switches. This changed a stubbed worker test's path and caused a misleading failure. The successful runner retained the local PostgreSQL URL but stripped RUNFENG_/SQLSERVER_/LEGACY_/DINGTALK_ variables, explicitly disabled real repair writeback and used mock notifications. Never enable real writeback to repair a test fixture.
- Details: `docs/multi-repair-review-2026-11-04.html`; updated the earlier role comparison to reflect the now-fixed personal filters. Review remains local only; no deployment, remote dependency scan, production writes or push.
- Final verification: `npm run check` passed (853 passed, 22 environment-dependent tests skipped, zero failures), including TypeScript/build; `git diff --check` passed. Existing chart/PDF chunk warnings remain. Browser A's six dummy tasks classified as 4 in progress / 1 inspection / 1 completed; B's same six classified as 6 in progress / 0 inspection / 0 completed. A's inspection tab showed only 04. All three photos on unclaimed 04 loaded for the inspector. Restored the initial manager identity and order 02 detail after read-only browser checks.

## Continued review: review additions and inspection handover — 2026-11-04

- The review adapter reuses the ordinary edit transition with stage 维修中 and then restores 回审. A redundant post-edit loop forcibly started every new item, overriding the personal material gate added in the previous review. Removed that loop; unprepared personal additions stay 待开工 with no fabricated start time. No-parts/partially ready additions retain their existing valid behavior. After partial warehouse preparation, a review worker can explicitly start pending work; submission still waits for complete preparation. The ordinary 回审 scheduling behavior was not broadened.
- During mixed-progress inspection, a dual inspector/technician can be assigned unfinished repair work by selective reassignment or ordinary project editing. Previously their active inspection claim remained even though self-inspection checks correctly blocked them, preventing another inspector from claiming. Release the claim after these scheduling changes when the claimed inspector no longer qualifies. Keep completed item evidence and historical inspector attribution; unrelated edits retain a still-valid claim.
- Queue a new inspection job whenever an active pending inspection loses its claim, including the existing review-addition path. The consumer previously recognized only submission/retry event types and would mark a scheduling-triggered job obsolete. Derive the newest relevant event from actual inspection jobs instead; use the existing per-order event lookup and the queue's primary key, with no additional database round trip or schema change. A later unrelated edit must not invalidate the notice; newer inspection jobs still supersede older jobs. Existing recipient checks exclude repair participants and request replay remains idempotent.
- Before fixes, four of five targeted domain cases failed; a database regression then reproduced the replacement job being marked obsolete. The integration fixture must supply all four binding fields (code, name, department, bound_at) to satisfy `users_legacy_employee_binding_complete`, even for a synthetic dual-role user in an isolated test database.
- Final verification: `npm run check` passed (859 passed, 22 environment-dependent tests skipped, zero failures), including TypeScript and build. All 46 cases in the dispatch, deferred-inspection and repair-round PostgreSQL suites passed in automatically cleaned local test databases. Tests cover review editing/preparation/start/submission, selective reassignment, inline editing, review additions, replacement-recipient fanout, unrelated later edits, replay and preservation of valid/historical claims. `git diff --check` passed; existing chart/PDF large-chunk warnings remain.
- Report: `docs/repair-review-followup-2026-11-04.html`. No existing dummy progress, external notifications, Runfeng data, deployment or Git remote was changed. Browser/device interaction was not needed for these server-side fixes; actual DingTalk delivery was not tested. Local-only review remains in force.

## Continued review: delayed notices, signing and personal states — 2026-11-04

- A queued pickup notice can cover multiple lines or applications. Partial issuance used to invalidate the whole notice via `every`, losing reminders for remaining ready lines. `currentPartsNotification` now resolves the delivery payload from the original notification scope, matching request revision, recording time, repair round, line index, preparation time and recipient; it removes issued/stale lines and rebuilds the summary. It never adds subsequently prepared lines or mutates stored notification evidence. Keep the Boolean validator API for other callers. The worker delivers the resolved payload without another database query or queue write. Legacy whole-batch/photo requests retain their behavior, and an empty remaining scope cancels delivery.
- Upcoming-deadline reminders now reuse `hasSubmittedPersonalWork` to exclude workers whose own work has been submitted or inspected while coworkers remain active. Apply the same exclusion inside the existing candidate SQL before its 100-row limit; otherwise already handled coworkers can keep inactive candidates at the front and starve later actionable orders. Preserve old per-item completion that still needs formal submission, unfinished additions, pauses, role checks and outsourced exclusions. A temporary-table regression verifies 110 already-finished orders cannot occupy the candidate batch.
- Reject a personal `pause` after submission or inspection completion, even if the whole order remains 维修中. Otherwise stale requests can create a personal pause after the UI has hidden the resume controls. A worker with a new/returned unfinished item may still pause; do not confuse an old workerSubmissions entry with completed current work.
- The inspection-deferred scheduling service bypasses the normal edit transition. Mirror the active inspection-claim reconciliation there: when the claimed inspector becomes a repair worker and pending inspection remains, clear only the invalid claim and enqueue one replacement-inspection job in the same transaction. Preserve valid claims, historical inspected items, and the deferred entry's original inspector. Replay must not queue twice. Database regression covers both conflicting and unrelated scheduling plus actual replacement-recipient resolution and later inspection.
- `signWorkOrderByToken` accepted missing, blank or non-string signer values. `replaceSignatures` could omit the customer row while the token was still consumed and onsite confirmation advanced the order. Validate the signer/file ID and require exactly one persisted customer signature when binding the file before consuming the token. Invalid requests roll back and can retry the original session. Remote signatures still derive the signer server-side and await staff review; supplemental signatures preserve active repair status. Existing dispatch integration fixtures used object signers despite the client API's `signature: string` contract; update those fixture calls instead of preserving invalid input.
- Test pitfalls: a synthetic legacy employee code must fit varchar(5); supply separate SQL parameters for text/varchar fixture columns to avoid PostgreSQL's inconsistent inferred parameter types. The pending-repair integration suite also needed the previously documented `connectionsClosed` wait after `pool.end()` and before dropping its temporary database. Its sporadic forced-disconnect failure was a test teardown race, not a workflow failure. The workflow recovery suite's old partial-preparation expectation was updated to the user's established partial-start rule, while retaining the full-preparation submission guard.
- Final verification: `npm run check` passed (874 passed, 24 environment-dependent tests skipped, zero failures), including TypeScript/build. Seven regression files run with local PostgreSQL passed all 87 cases with zero skips/failures: dispatch, deferred inspection, repair rounds, pending repairs, workflow recovery, access follow-up and notification follow-up. Temporary databases were removed; reminder-query temporary tables were rolled back. Logs: `/tmp/repair-continued-check.log` and `/tmp/repair-continued-integration.log`. `git diff --check` passed; existing chart/PDF chunk-size warnings remain.
- Report: `docs/continued-review-notifications-signatures-2026-11-04.html`. No existing dummy progress, production/Runfeng data, real notifications, deployment or push. No browser interaction was needed for these server-side fixes. Local-only review remains in force.

## Other modules: fleet, order entry, signatures and mock recovery — 2026-11-04

- After rechecking the previous notification/signature fixes, review moved to other modules. A vehicle row lock alone did not prevent two different trip applications from both departing: after acquiring the existing vehicle lock, query for another 用车中 request and reject with 409. Multiple pending/approved applications remain allowed. Real concurrent tests verify one winner, atomic rejection (no attachment confirmation/operation/notification), other vehicles remaining usable, and retry after the first vehicle is returned. No schema change or historical-row cleanup was performed.
- Customer/vehicle corrections on formal orders did not invalidate an already opened supplemental-signature page. Revoke unused signature tokens inside the same correction transaction, before the outbox commit. No-op updates retain the current session; an outbox failure rolls back both data and token revocation. Existing used tokens, signature images/timestamps/review records and signed historical long project names remain intact. Old public pages are rejected before image storage; a fresh session displays the corrected data.
- Both onsite-signature callers now use `saveOnsiteSignature`. If upload/signing loses its response, read the same token and require the expected order ID, a consumed token, a persisted signature file and a pending/confirmed review state before recovering success. No mutation is retried by the recovery read, and normal successful signing adds no lookup. Preserve the original error if recovery is unavailable or the order is unsigned/foreign. A subsequent archive-list refresh failure must not turn a committed signature into a submission failure; show a separate refresh error.
- Saving a signature is not the same as staff confirmation. A second device can switch the same reusable token from onsite to remote mode while the original onsite dialog remains open. Both ordinary successful responses and recovered responses can therefore have review.state=pending. The dialog now uses the returned review state for confirmation copy, marks the saved signature complete to stop repeat submission, and accurately displays 待核对确认. The same result logic handles the sharing panel's update. Tests execute the real dialog click handler and assert that pending signatures never display 已确认/已提交润丰.
- Opening input still allowed 200-character ordinary repair names, while editing/submission accepted only 100. A real database reproduction created, signed, dispatched and accepted a 101-character project, then its unchanged edit failed. New/create/save input uses shared server `normalizeDraftRepairItems` with a 100-character bound; unsigned historical long projects are stopped before signing and require explicit correction. The editor and draft validator use 100 for ordinary work and the existing `pendingRepairNameMaxLength` (96) for pending work. Existing signed/history paths do not run this new draft validation, and no stored name is truncated. Runfeng's verified 200-byte field limit remains unchanged. Update test import stubs when adding a shared constant; do not route business imports through unrelated modules solely to satisfy test stubs.
- Mock repair-writeback retry previously reset its queue while retaining a structurally invalid snapshot with missing employee bindings. Extracted recovery returns a validated repaired snapshot; the real path keeps its prior persistence behavior. In mock mode, save the result only to `repair_writeback_simulations.snapshot`, and let the simulator reuse that isolated snapshot. Never change real task status/error/attempts/snapshot or perform SQL Server/dispatch-number preflight during mock recovery. Valid original or simulated snapshots remain immutable despite later employee-binding changes; synced/manual real jobs remain ineligible. Five new stub regressions plus existing real-path stub tests verify these boundaries. Updated `docs/repair-inspection-writeback.md` with the isolated recovery behavior.
- Test maintenance: the older vehicle-trip integration still expected employee and unbound-technician order-entry routes to return 403, contradicting the established all-employee opening policy. Updated those expectations to 200 and added assertions that dispatch remains 403. Its temporary database cleanup now awaits all pool connection end events before dropping the database. Local integration runners must point business connections at newly created temporary databases, not the existing URL used only for administrative database creation; keep real Runfeng writes and external notification delivery disabled.
- Final verification: `npm run check` passed (894 passed, 26 environment-dependent skips, zero failures), including TypeScript and build. Ten regression files with local PostgreSQL passed all 100 cases with no skips/failures: new opening/signature correction, new fleet occupancy, existing vehicle trips, customer/vehicle corrections, workflow recovery, signature access, dispatch, repair rounds, pending repairs and contact/signature migration. Temporary databases were removed. Logs: `/tmp/other-modules-check.log`, `/tmp/other-modules-integration.log`; signature before/after reproduction is `/tmp/other-review-signature-before.log` and `/tmp/other-review-signature-after.log` (the final targeted run passes 23 cases). `git diff --check` passed; existing large chart/PDF chunk warnings remain.
- Report: `docs/other-modules-review-2026-11-04.html`. No existing dummy progress, real Runfeng data, real messages, online advisory scan, deployment or push. Browser/device interaction was not performed in this round; frontend recovery and displayed outcome were checked with real client functions/dialog handlers under controlled responses. Review conclusions apply to the covered paths, not a guarantee that every project module is defect-free.

## Procurement, exports and workload follow-up — 2026-11-04

- A stale award modal could settle newly amended quantities/prices after another purchaser reopened and closed the tender. `settle` now requires the displayed `expectedVersion`, checked after the existing tender row lock and before lazy deadline freezing. This ordering lets an already elapsed deadline, displayed as closed, settle using the version the user actually read. Invalidation changes increment the parent tender version in the same transaction; repeating the same reason is a no-op. An explicit winner selection must never silently become a failed tender after every offer becomes invalid. The client captures the displayed version in the confirmation callback; missing/stale versions return 409 and require a fresh confirmation.
- Quote idempotency must compare original normalized request fields before calculating a new total from current tender quantities. `quoteRequestInput` excludes only derived totals, retaining terms version, prices, freight, delivery time, compliance, decline state and note. A committed replay returns success without creating another quote/notice or changing the historical amount; genuinely new requests still validate current terms and deadlines. Do not treat an old successful request as a new quote: the supplier hook retires its request ID immediately after a successful response, before refreshing portal data. Only ambiguous responses retain the ID for retry. Regression includes another device declining between two identical deliberate quotes and a failed refresh after successful saving.
- The documented Nginx proxy connects from loopback and appends the actual client address to X-Forwarded-For. Using the socket address alone made all suppliers share the same verification limit. `localProxyClientAddress` trusts only the documented loopback forms and a fully valid IP chain, selecting its last address. Public direct callers cannot choose their limiter key using forwarded headers; absent/malformed headers fall back to the socket. Scope is procurement verification only, not unrelated audit metadata. Tests cover independent clients, a shared actual client despite forged prefix addresses, invalid chains, public spoofing and IPv6 loopback forms. Parsing adds no database/network request.
- PDF and photo-DOCX cache replacement used to delete the user's prior valid handoff before checking global capacity. Calculate retained capacity excluding that user's prior file, and only revoke old links after successful preparation. Capacity rejection preserves all old files; exact-budget replacement still succeeds. Tests use bounded stores or fake document lengths rather than allocating large documents. Download capabilities retain their existing short lifetime and random tokens.
- Ordinary employees/unbound technicians could open their own order but mobile PDF preparation was rejected by the global role gate. Only POST `/api/work-orders/:id/print-pdf` joins the existing order-entry exemption. Downstream same-shop/owner checks remain required; foreign orders, dispatch and photo-document export are not added. Tests execute the real API route with database stubs and verify authorized preparation, foreign-owner/shop rejection, opaque downloads and continued authentication for business endpoints.
- Workload statistics still used whole-batch readiness and applied all shared material to every worker. Derive waiting/outbound flags from relevant lines: personal requests follow their applicant owner, shared lines their recipient, and unallocated legacy material remains shared. Partial readiness can count both waiting preparation and pending outbound; issued lines count neither. Outsourced tasks include inherited personal requests. Project progress remains the source of working/waiting/inspection state, and no material-to-project binding is introduced. Four new tests failed before the fix and pass afterwards; another reviewer checked the rule boundaries.
- Local pagination integration passed, covering stable ordering/counts, search/date/status/person filters, role visibility and shared warehouse request pagination. No additional pagination or business-analytics defect was reproduced in this pass.
- Final verification: `npm run check` passed with 909 passes, 27 environment-dependent skips and zero failures; TypeScript and production build passed. Local isolated PostgreSQL procurement suites passed all 21 cases and pagination integration passed its additional case (22 total, zero skips/failures). Temporary databases were removed. Independent reviewers checked procurement version/idempotency and workload ownership boundaries. `git diff --check` passed. Logs: `/tmp/procurement-export-check.log` and `/tmp/procurement-export-pagination.log`; report: `docs/procurement-export-review-2026-11-04.html`. Existing chart/PDF bundle-size warnings remain. Browser/device interaction was not performed; local real-hook/route tests used controlled responses. No existing dummy progress, real Runfeng data, real messages, online advisory scan, deployment or push.

## Technician monthly project reconciliation — 2026-11-05

- Added the independent 完工核对 page to technician/outsourcing navigation, including a direct mobile bottom-nav entry. Default to the current Shanghai calendar month and allow month selection. Show individual completed projects, vehicle, dispatch/order number, completion date and project count. The user explicitly excluded labor-hour calculations and ultimately removed the proposed 正在维修 category.
- Completion uses an item's 已完工 status and inspectedAt, with task.completedAt only as a legacy fallback. Include the user's completed items while coworkers remain active. Preserve archived repair rounds and exclude the archived copy of the current round. Attribute unowned legacy items only when a single technician is unambiguous. Unknown completion dates cannot be assigned to a month and are excluded.
- Keep queries in a dedicated repository, ownership/month logic in a domain module, actor authorization and pagination in a service, and the response contract in shared/types.ts. The endpoint is scoped to the authenticated user and shop. It returns twenty projects per page. Historical rows are independent of current assignment for reconciliation, while opening the existing task detail continues to enforce existing dispatch access permissions.
- Cards open the existing technician detail in a drawer within the reconciliation page. Preserve the mounted list and selected month on close, then refresh the loaded pages. Do not navigate to 我的维修 for this entry point, as that loses the reconciliation context. Honor busy/photo-upload close guards.
- Verification passed with npm run check (956 passed, 29 environment-dependent skips, zero failures), TypeScript and production build. Five focused domain cases cover month boundaries, per-item completion, ownership, archived rounds and ambiguous legacy records. A local transaction with temporary tables verified the repository's current-round deduplication, shop isolation and owner isolation, then rolled back. Mobile browser verified two completed dummy projects, opening the correct repair order, and closing back to 完工核对 with the month and list retained. Existing chart/PDF chunk warnings remain. The initial browser request during a server hot restart returned 502 and succeeded on refresh.

## Completed-project reconciliation review — 2026-11-05

- Explicit user requirement verified in SQL and domain regressions: individual 已完工 projects count even while coworkers remain active and the whole order is still 维修中. Never add whole-task completion, current technician membership, or order settlement as a prerequisite for historical personal project counts.
- Reproduced two date defects before fixing. prepareSettlementAssignment clears whole-task completedAt when adding pre-settlement work. Legacy already-completed projects lacking inspectedAt consequently disappeared and later inherited the new month's whole-task completion. Preserve their known former date as item.completionRecordedAt before clearing the task field. This is JSON metadata using the existing storage schema, not an invented inspection timestamp. Clear it alongside inspection evidence on send-review. Date selection now uses inspectedAt, preserved legacy completion, outsourced item finishAt, then the task fallback. Outsourced partial completions previously waited for or inherited the whole-order completion month.
- Reproduced a SQL/domain mismatch with technicianIds JSON null. Domain nullish fallback resolves the single technicianId, while SQL IS NULL only matched absent keys. Normalize JSON null using nullif before the fallback predicate. The repository regression verifies foreign shop and unrelated worker exclusion.
- Extended actual repair-round integration to query monthly lists after a second reopen and reassignment. Original technician retains both round-zero completions, the new technician retains both round-one completions, and the current round's archived copy is excluded. Same-name projects and reused item IDs in distinct rounds remain distinct work. An isolated SQL fixture verifies mixed-progress A=2/B=0 and 27 records across two pages without duplicate keys.
- Verification: npm run check passed with 959 passes, 30 environment-dependent skips and zero failures, including TypeScript/build. The two separately enabled PostgreSQL suites passed with zero skips/failures and cleaned up their temporary resources. Their final run also verifies updated expectations for preserved legacy metadata after cancelling an addition and reopening. git diff --check passed. Existing chart/PDF bundle warnings remain. Logs are /tmp/monthly-review-before.log, /tmp/monthly-review-sql-before.log, /tmp/monthly-review-sql-after.log and /tmp/monthly-review-check.log. Report is docs/completed-project-review-2026-11-05.html.
- Unknown historical dates still cannot be assigned to a month. Previously lost dates are not fabricated. Historical detail access retains existing dispatch authorization even though monthly counts preserve former owners. This pass changed backend date preservation/query compatibility and tested them locally; no browser layout changes were made.

## Reconciliation cards grouped by dispatch order — 2026-11-05

- User requested prominent dispatch numbers and all projects for the same dispatch order in one card. The card now uses a large blue dispatch number, secondary vehicle plate, and per-project completion dates/repair rounds. Missing dispatch numbers use the order ID. Group by stable order ID so unrelated orders with identical or empty display numbers cannot merge.
- Group on the server before pagination via groupBy=order. Paginating raw projects first would split one dispatch card between pages, especially on desktop. The existing ungrouped endpoint response remains available for callers without the grouping option. Grouped results return order total for paging and counts.projects for the month-wide project total. Same-order projects from distinct rounds retain their distinct keys within one card.
- Regression verifies 26 projects across two rounds stay together while 20 other orders paginate separately, preserving all 46 projects. npm run check passed with 960 tests passing, 30 environment-dependent skips and zero failures, plus typecheck/build and git diff --check. Existing chart/PDF bundle warnings remain. Mobile browser verified DUMMY-MP-05 appears once with both completed projects, a prominent number, and the overall total still shows 2 projects. Log is /tmp/completed-project-group-check.log.

## Technician priority category and assignment dates — 2026-11-05

- 我的维修 now defaults to the first 待处理 category, containing personal 维修中 and 回审 only. Keep 进行中 unchanged (待开工/维修中/暂停), and classify multi-worker tasks using personalRepairStage before matching. Filtering and badge counting run on the server before pagination.
- 派工日期 uses independent assignedFrom/assignedTo filters against assignedAt; do not reuse from/to, which represent completion dates elsewhere. Dates include the entire selected Shanghai calendar day, allow open bounds, and exclude missing assignment dates only while a range is active. Search and category switching preserve the selected assignment dates.
- Added regressions for personal priority membership/counts, assignment day boundaries, open/empty ranges, invalid dates and completed orders whose completion month differs. npm run check passed, including TypeScript/build; existing large-bundle warnings remain. Browser verified default 待处理 (19 local tasks, including 回审), the mobile tab layout and opening/closing the date drawer. IAB automation did not successfully populate native date inputs; actual picker selection remains a device/manual check, while server range behavior is covered by tests. No deployment or push.

## Larger technician categories — 2026-11-05

- Enlarged category text to 18 px, counts to 17 px and hit areas to 60 px high. Mobile uses three equal columns (two below 361 px); desktop uses six. All six categories stay visible without horizontal scrolling. Selected state uses blue fill/outline as well as text color.
- Ant Segmented items retain content widths inside CSS grid unless width:100% is explicit; verified equal approximately 124 × 60 px targets in the current mobile browser. Keep technician-scoped selectors stronger than dispatch.css mobile overrides. Search's extra 全部 category wraps naturally.
- TypeScript/build passed; git diff --check passed. Browser visually checked all six enlarged categories and measured equal target sizes. Existing large-bundle warnings remain. No deployment or push.
- Follow-up preference: reduced categories to 46 px high, 16 px labels and 15 px counts. Added stable key-based pastel colors (blue/amber/teal/purple/coral/green); selected outline matches category color and keyboard focus remains visible. Keep labels and outlines so color is not the sole indicator. Mobile browser visual check and TypeScript/build passed; existing bundle warnings unchanged.
- 待处理 now partitions filtered tasks into 回审 then 维修中 before server pagination, preserving existing order within each group and leaving other categories unchanged. Use personalRepairStage for personal queries. Linear partition adds no database queries. Targeted filter/count/workload tests passed (13), including a review task originally beyond page one, stable within-group order and no input mutation; git diff --check passed.
- 派工日期 now provides workbench-style 全部/今天/昨天/近7天/自定义 shortcuts. Seven days includes today and the preceding six Shanghai calendar days; selecting 全部 clears both date bounds. Custom range drawer remains available and other filters are preserved. TypeScript/build, Shanghai midnight/month-boundary checks and git diff --check passed. Mobile browser verified 近7天 narrows 待处理 from 19 to 2 with matching counts. Existing bundle warnings remain; no deployment or push.
- Updated user requirement: 待处理 includes 回审 plus all 进行中 states (待开工/维修中/暂停). Stable pre-pagination priority is 回审 → 返工 → 其他. Rework classification matches card badges: repairRound with roundKind other than additional, or legacy rework flag without a round; additional repair is not rework. Personal pauses are included, own completed/inspection work remains excluded. Targeted personal/count/workload suite passed all 14 tests, covering group order, membership, counts and pagination. No deployment or push.
- Completed-project total now identifies user.name + selected YYYY年M月 + 已完工项目. The label wraps on narrow screens while the total stays intact. TypeScript and diff checks passed; mobile browser verified 李富强 · 2026年11月 · 已完工项目 with 2 项.

## Technician list sort — 2026-11-05

- 我的维修 now defaults to assignedAt ascending; the sort control belongs inside the date/filter panel (not beside the separate refresh button). Supports assignedAt and dueAt in both directions. Search, date changes and category switches preserve sort; restoring default category after clearing search must merge filters rather than discard date/sort.
- Apply sorting in queryDispatchTasks before pagination, separate from count calculation. Only personal lists change their default; existing management/warehouse defaults remain. 待处理 retains 回审 → 返工 → 其他 ahead of chosen time ordering. Missing/invalid timestamps remain last in both directions; ties preserve prior stable order. No new DB queries; one timestamp parse per filtered task and an in-memory sort.
- npm run check passed: 966 passed, 30 skipped, zero failures plus TypeScript/build. Regression checks cover all four sorts, missing timestamps, urgent not overriding assignment time, unchanged non-personal defaults, input immutability, grouping and page-one priority. Subsequent filter-panel placement build and diff checks passed. Mobile browser verified dropdown choices and switching assignment direction, then restored earliest first. Existing bundle warnings remain. No deployment or push.

## Completed-project filters — 2026-11-05

- Added 所选月份/今天/昨天/近7天/自定义 completion-date shortcuts and completion-time ascending/descending sorting inside the reconciliation filter panel. Month selection clears date bounds while retaining sort. Explicit date ranges override month so cross-month weeks are not truncated; summary shows the actual active range and filtered project count.
- Filter and sort personal completed projects before order grouping and pagination. Preserve shop/owner checks and round deduplication; completed dates use the existing per-item fallback rules. Missing explicit dates retain monthly endpoint behavior. Shared CompletedProjectFilters carries range/sort fields.
- npm run check passed (966 passes, 30 skips), then all 10 completed-project domain tests passed including new inclusive Shanghai-day bounds, open ranges, sorting/group order and invalid inputs. Mobile browser verified filter layout and monthly total. Existing bundle warnings remain; no deployment or push.

## Completion filter reset and technician deferred badge — 2026-11-05

- URLSearchParams stringifies explicit undefined fields as "undefined". Returning from date shortcuts to 所选月份 and open-ended custom ranges triggered 日期无效. Omit empty/undefined request parameters at dispatchApi.myCompletedProjects. Two actual API-serialization regressions failed before the fix and passed afterward; all 12 API/domain cases pass. TypeScript/build and diff checks passed. On request failure show — rather than a misleading zero project total.
- Removed the technician card's 待定 count: inspectionDeferredCount deliberately includes both pending and scheduled inspection-deferred entries for inspector tracking. Scheduled items already appear as normal repair work for technicians, so the aggregate badge was misleading. Preserve inspection workflows and tracking data.

## Detailed technician categories — 2026-11-05

- Replaced the technician 进行中 tab with 待开工/维修中/暂停 and added 返工, retaining 待处理/待接单/待检验/回审/已完成 in a three-column grid. Existing backend 进行中 API semantics stay available. Badges use server personal-stage counts under current filters.
- 返工 is an overlapping active-work filter: legacy rework or non-additional repair round, in 待接单/待开工/维修中/暂停/待检验/回审. Exclude personally completed work and additional repairs; keep its ordinary stage tab membership. Default 待处理 grouping/order is unchanged.
- npm run check passed: 970 passes, 30 skips, no failures plus TypeScript/build; git diff --check passed. Regressions cover stages, rework/additional/complete boundaries, personal pause and search counts. Mobile browser shows 7 waiting, 18 working, 2 paused and 5 rework in the current local fixture. Existing bundle warnings remain; no deployment or push.

## Current-code review findings — 2026-11-05

- Review only: no business-code changes. npm run check passed (970 passes, 30 skips, zero failures, TypeScript/build); environment-dependent database suites were not enabled. Two pure-memory reproductions using actual applyDispatchAction inspection transitions confirmed missing coverage: (1) rejected additional round retains roundKind=additional and rework=true but is excluded from 返工 and its priority; (2) A-only rejection marks unrelated working B as personal rework because filters retain whole-task flags. Future fixes should share a personal rework predicate across filters/counts/sorting and retain the user's reverted decision: rework may still overlap ordinary status tabs.
- Nonblocking performance cleanup: completed-project detail creates a full dispatch controller with hidden list and unused myCounts requests/30-second refresh. No timing benchmark performed. Report: docs/current-code-review-2026-11-05.html. answer-me-with-html skill was not found; generated standalone HTML instead. No deployment or push.

## Multi-worker follow-up review — 2026-11-05

- Review only; no business-code changes. User clarified that multi-worker repair has no whole-order primary technician. Treat members equally and keep individual project/progress/material scopes; do not interpret technicianIds[0] or the legacy technicianId field as elevated authority. The reviewed permission paths do not grant the first member extra rights. Whole-order DispatchSheetSummary and WarehouseVehicleInfo still label the team “主修人”; record this as stale terminology rather than a demonstrated permission defect.
- Three new issues reproduced with actual domain functions and pure-memory fixtures: (1) selective and whole-order reassignment retain the old worker's unprepared personal parts request, but the new worker's start/submission gate finds no matching request and can bypass the outstanding material requirement; (2) personalRepairStage returns whole-order 回审 before checking own submitted/completed items, so A remains in 待处理/回审 even after personal submission or inspection while B still reviews; (3) cancelInspectionDeferred removes a worker who lost their last item but leaves workerPauses, causing a later new assignment to that worker to inherit the obsolete pause. Existing normal reassign/edit paths already prune departed workers' pauses.
- Do not describe the first issue as a warehouse deadlock: while the task is active, warehouse staff can still prepare the former worker's request and designate the new recipient. Do not fix it by making every coworker's request block everyone. The review-status issue affects 我的维修 categories/counts/display; it does not prove completed-project reconciliation data is missing. Preserve whole-task workflow stages when correcting personal display projections.
- Verification: 17 related test files passed all 163 cases with no failures/skips; log /tmp/multiworker-review-existing-tests.log. Additional scripts /tmp/multiworker-parts-reassignment-review.mjs, /tmp/multiworker-review-status-repro.mjs and /tmp/multiworker-cancel-pause-repro.mjs reproduced the new gaps; corresponding .log files contain results. No database integration, browser/device check, full build, production access, external message, deployment or push in this pass. Report: docs/multiworker-followup-review-2026-11-05.html. Prior two rework classification findings remain open and were not counted again.

## Completed-project inspection principle review — 2026-11-05

- User reiterated the central rule: personal projects completed AND passed inspection within the selected/current month. Use the individual inspection-pass date in Shanghai time, independent of whole-order completion, coworkers' unfinished projects, current roster membership or any supposed primary technician. Previously authorized explicit date ranges still override the selected month; do not treat the existence of historical/custom queries as a new defect.
- Review only, no business-code changes. Confirmed one new mismatch with the strict inspection rule: internal A submits (待检验), the mixed team is reassigned to outsourced, and complete-outsourced turns A's still-owned project into 已完工 without inspectedAt/inspectedBy. technicianCompletedProjects accepts its outsourced finishAt and counts it for A. Reproduced using actual domain transitions and actual repository SQL with transaction-local temporary tables. Old tests explicitly allow outsourced completion, so their passing results do not satisfy this newly emphasized rule. Do not blanket-exclude outsourced orders: personally inspected projects from before the conversion must remain eligible. Preserve justified legacy internal inspection completion fallbacks rather than blindly requiring inspectedAt for every historical row.
- Verified normal A-passed/B-working, A-returned/B-passed, inspection-deferred, and review-A-repassed/B-working behavior. The previous personal 回审 tab defect does not prevent correct completed-project reconciliation. Real transitions across Shanghai month boundaries show October submission/November inspection belongs to November, November submission/December inspection belongs to December, and an earlier A inspection date stays in November when B completes the whole order in December. Month-end millisecond bounds, non-first roster membership, departed owners, historical round deduplication, grouped pagination and client response-generation guards also checked.
- Verification: 21 domain/API/pagination tests passed, plus both local PostgreSQL integration tests (completed snapshots and repair rounds), zero failures/skips in the successful runs. Local network access first returned sandbox EPERM; approved execution then passed. The snapshot fixtures used rolled-back temporary tables; the rounds suite created and automatically dropped its own database. Disabled real Runfeng writes and used mock notification sending. Logs: /tmp/completed-principle-unit.log, /tmp/completed-principle-integration.log; extra reproductions: /tmp/completed-project-inspection-lifecycle-repro.mjs, /tmp/completed-project-inspection-sql-repro.mjs, /tmp/completed-project-month-boundary-review.mjs and /tmp/completed-project-owner-round-review.mjs. Report: docs/completed-inspection-principle-review-2026-11-05.html. No existing business records, production data, external messages, deployment or push; no full rebuild/browser-device validation in this review-only pass.

## Personal review/working category — 2026-11-05

- Replaced the technician UI default 待处理 entry with 回审&维修中. The new server filter and count accept only personal 回审 or 维修中, excluding personal pauses and unstarted/submitted/completed work. Retained the older 待处理 query for existing callers. Review-first sorting applies to the new filter as well. The long label and count stack to fit mobile columns.
- npm run check passed (971 passed, 30 environment-dependent skips, zero failures). After the sort adjustment, all 12 focused personal-filter/sort tests passed. Browser verified the selected new category displays 19 = 1 review + 18 working. git diff --check passed.

## Technician typography refinement — 2026-11-05

- Reduced personal status-category text from 16px to 14px and counts from 15px to 14px. The longer combined category uses 13px text. Enlarged only the task-card dispatch number from 12px to 16px with medium-bold weight, preserving the secondary label and fallback order-ID size. TypeScript and git diff --check passed; mobile browser verified the larger dispatch number in the task card.

## Three multi-worker review fixes — 2026-11-05

- User authorized fixing the three multi-worker findings. Added an explicit handover guard for selected/whole/inline project reassignment: unresolved personal material belonging to a changing project owner must be handled before internal reassignment. Since applications are per person and not mapped to project IDs, do not guess how to split or migrate requests. Warehouse staff may resolve an unprepared request (including changing it to none) without the absent applicant; prepared/issued evidence remains unchanged. Unrelated coworker assignments stay available. Outsourced workflows retain their existing all-request gates; switching back to internal also checks outstanding inherited personal requests so changing modes cannot bypass the guard. This deliberately blocks reassignment until the relevant request is resolved; it does not implement automatic material handover.
- Personal review display now recognizes own submitted/fully inspected items before returning 回审. Whole-task workflow stage stays 回审 until the team finishes; individual pauses and legacy unsubmitted work retain their prior behavior. The detail review instruction now uses the personal status, avoiding a misleading request to resubmit already handled work. Both legacy 待处理 and newer 回审&维修中 categories inherit the corrected projection.
- Cancelling an inspection-deferred item prunes pauses only for workers leaving the current roster, matching ordinary reassignment/edit behavior. Rejoining with a later new project no longer revives the removed pause; coworkers' pauses and pauses for workers with remaining projects are preserved.
- Added test/multiworkerReviewFixes.test.mjs: the initial six tests reproduced four failures before the fixes; final eight cases cover three reassignment entry points, partial/photo requests, warehouse resolution, mode switching, independent coworkers, review submission/inspection counts, cancellation and rejoining. Fixed a priority-test fixture that incorrectly used already-submitted personal review work as actionable review; it now uses unfinished review items.
- Final npm run check passed: 979 passing, 30 environment-dependent skips, zero failures, TypeScript/build passed. git diff --check passed. Log: /tmp/multiworker-fix-check.log; initial reproduction: /tmp/multiworker-fix-before.log. Existing large chart/PDF chunk warning remains. No deployment/push or existing business-data changes; no browser or enabled database integration run in this fix pass. The separately reviewed completed-project outsourced/no-inspection mismatch is outside these three fixes and remains open.

## 润丰车辆档案锁定 — 2026-11-06

- 开单的手输车牌和 VIN 原先只更新草稿。现在离开输入框时用当前两个标识查询，修改标识时作废旧请求。重新打开可编辑草稿也要重新匹配，否则档案锁会丢失。
- 润丰命中时，车型和所属单位连同编码以档案为准。档案缺项须在润丰补全；不能把 OCR 或上一辆车的值留在禁用的输入框。候选、新增及异步新增结果同样须遵守锁定状态。

## 同车多个润丰单位 — 2026-11-06

- 按车辆档案编号取第一条会漏掉同车已有单位。车型沿用匹配档案，所属单位按编码去重；同车牌有多个不同 VIN 时须核对 VIN，避免把其他车辆的单位混入名单。多单位新单默认待选，重新打开草稿只恢复仍在名单中的编码。
- 鲁B08S3Q 本地车牌手输及相册 OCR 均命中大众和三个单位，分别选中太保E养车与个人（保险）。两条路径均验证单位输入只读、没有新增入口、车型禁用。第一张合成车牌的 Q 被识别成 G，使用 Q 尾部清晰的新图重新走真实 OCR 后正确命中。测试未保存委托。

## 详情联系信息更正 — 2026-11-06

- 原弹窗允许更正四项。现在详情入口和 API 仅允许联系人、电话，SQL 只写这两项业务字段；旧客户端夹带车型或单位会收到 400。更新事件保留原快照和关联，新增 updatedFields 区分历史四项事件与新两项更正，润丰端需识别字段范围。

## 同车多个润丰车型 — 2026-11-06

- 润丰同车牌、同 VIN 也可能有不同车型编码。开单时车型与单位分别按编码去重。多车型新单需明确选择，重开草稿时只恢复仍在本车名单内的车型编码。
- 鲁B8WF70 的手输及相册车牌 OCR 均出现长安（CA）与铃木-天语（LMTY），新单默认待选。两条路径分别选中不同车型，自由输入均被阻止，均无新增车型入口，未保存委托。

- 新开单时联系人由调度手填。行驶证 OCR 的所有人、润丰历史单位、单位匹配和手选单位都只更新所属单位；回归时需同时检查空白联系人和已经手填的联系人。

## 润丰车牌原文确认

- 去掉内部空格、横线或间隔点只能用于查找候选。即使 OCR 字符串和某条档案完全相同，只要存在多个候选车牌原文，仍须先确认。确认时按原文限定车型和单位的来源。VIN 单查同样需要找出车牌写法不同的关联记录。
- 真实档案核对：鲁BQ6362 对应上汽、首汽（保险）；鲁B Q6362 对应大通、首汽租赁有限责任公司青岛分公司。

- 关闭车牌选择弹窗只收起候选，保留待确认状态和重新选择入口。新查询返回多条候选时要再次弹出。

## 派工号排序 — 2026-11-06

- 派工号有不同前缀、前导零和不同位数。各列表先按末尾连续数字比较，数字相同时再比较完整派工号；升降序均把空号放在最后。
- 工单 SQL 与内存排序需遵循同一规则。派工任务先筛选再排序分页，完工核对先排序再按工单分组分页；历史用料仍先取同名配件最近一次登记的型号，再对展示结果排序。

- 完工核对的日期快捷筛选可以跨月。页面提示统一使用“所选时间范围”。

## 移动端详情滚动

- 抽屉打开时只给文档设置 overflow 可能导致背景跳到顶部。按打开前的滚动位置固定背景，在详情加载期间也启用；嵌套详情全部关闭后再恢复列表位置。
- 工作台委托单详情是带缩放动画的 Modal。手机点开后立即上滑，动画中的正文可能接不到第一下手势；移动端取消详情缩放动画，并与背景滚动锁一起验证。

- 生产回拉按差异工作表的本单派工号去重，保留 B 前缀；旧单明细和最近旧派工号只作对照。A67666 两库车牌 U/V 不同，不按派工号强行回拉。编码在钉钉同步载荷里出现不等于由钉钉创建，清理字典须另核创建来源及业务引用。

## 历史维修项目阻塞检验提交

- 完工写回按项目 ID 合并历史轮次和当前轮次。报错项目可能只在历史轮次，当前检验弹窗显示的负责人不能用来补历史项目。排查时先区分历史项目缺负责人和已有关联人员但润丰编码或姓名缺失，这三种情况共用同一条错误提示。

- 原轮次外包、后续内部检验时，以历史轮次的 executionMode 识别外包。按本轮已完工项目生成 write-round 快照；先过滤外包行再走整单替换仍会删除润丰手工记录。内外单通过专用映射追踪本轮明细，仅凭名称、序号或跨轮复用的项目 ID 不能确定归属。部署前应用润丰映射表脚本，并停止旧版写回进程。

- Playwright 控制台日志会随页面轮询持续增长。已跟踪的日志需从 Git 索引移除，之后由 .gitignore 排除。

- 混合轮次写回复查：上线与回滚均需隔离旧 worker 和 write-round 任务。验收应覆盖旧内部任务延迟到外包后执行、同轮回审从已通过改待定、跨多轮后新增外单；首次检验和相同事件的重复投递不能覆盖这些路径。

- 修复后回滚服务应保留 PostgreSQL 队列迁移。回审待定只撤下已映射的本轮明细，润丰服务账号因此还需对 h5_repair_round_items 有 DELETE 权限。已建映射表可继续使用。晚建外单的回执包含外单表头标识，历史检验按项目最终状态补齐。

- 回审退回也可能撤销一次已写入的通过结果。撤下项目时用明细主键区分“已被人工删除”和“仍存在但已移单或计价”。补外单要考虑后来确认的人工处理，否则可能从较早的成功快照恢复已撤销的项目。

## 车牌容量与润丰拉取 — 2026-11-09

- 润丰 qxwxb.ch、qxclxxb.ch 容量为 10 字节。用户允许说明文字，只要求容量校验；字母数字及空格按 1 字节，常见汉字按 2 字节。前后端共用 vehiclePlateValidation，并在新建同步事件前再次校验旧草稿。
- 修正 processing 队列的载荷不会改变消费者已领取的旧快照。须等领取超时后的重新领取，不能把仍显示拉取中直接当成修正失败。L176867 修正后下一轮已成功生成 A67843。

## 润丰其他输入容量 — 2026-11-09

- 生产字段核对：cxb.mc 为 varchar(50)，qc 为 varchar(100)，新增车型同时写两列，应按 50 字节验收。已有车型按编码加空格加名称写入 qxwxb.cx/qxclxxb.cx，合计容量 100 字节，不能把新建简称限制套到已有车型名称。
- khxxb.mc 150、qxwxb/qxclxxb.lxdh 50、联系人 100、里程 20、服务顾问 20，均为字节容量。qxwxmxb.hh 为 200 字节，wxr 为 100 字节。前后端共用 legacyInputValidation，新建入队与联系人电话更正均校验；正常长度的说明文字可用。
- 故障描述和车辆地址的消费端实际落库列尚未确认，不能仅凭文档中的“备注/地址”擅自套字段长度。本次未给这两项增设推测限制。

## 部署检查的测试依赖遗漏 — 2026-11-09

- workOrderDomain.ts 新增共享模块 import 后，authSessionFollowupReview、authenticatedRole、orderFollowupReview 三组 VM 测试必须补齐显式依赖映射，映射到实际模块。否则生产部署 npm run check 会报 Unexpected import，定向业务测试通过也无法覆盖。
- 修正后完整 npm run check 通过：1024 项，994 通过、30 跳过、0 失败，类型检查和生产构建通过。本次仅修改测试依赖映射，无新增生产运行开销。

## 润丰拉取队列防阻塞 — 2026-11-09

- 新迁移 202611090001_legacy_sync_retry_fairness 保留消费端函数签名，新增 auto_attempt_count 与累计 attempt_count 分离。优先首次领取，失败或10分钟未回执后第一次后延后5分钟，本轮第2次失败后暂停，failed 的 available_at=infinity。
- 管理员核对润丰是否已建单并修正数据后，可用现有 retry_legacy_sync_event 恢复 failed；保留事件标识、载荷、版本、累计次数。本次无新增页面重试入口，同名消费者晚 ACK 的旧协议限制仍在。
- 升级时未成功事件按现有次数初始化，pending/failed 中已尝试至少2次的暂停，processing 等完成或超时。可领取部分索引配合首次领取排序，超时回收每批最多100条，避免无限重试占用轮询机会与长批次锁。
- 在本机临时隔离库执行全部迁移并验证7项集成检查通过，完整 npm run check 994通过/30跳过/0失败，生产构建通过。尚未应用生产迁移。
- 用户最终确认上限为2次：首次失败/超时后等5分钟，第二次失败/超时暂停。7项隔离集成测试通过。临时库清理在 pool.end() 后使用普通 DROP DATABASE，避免 WITH(FORCE) 抢先终止正在关闭的连接引发异步测试错误。

## 稳定性与性能三批优化 — 2026-11-09

- 用户明确要求暂避用车相关文件：另一聊天正在实现出车免审批和还车审核。本轮用车照片解码/压缩前移暂缓，未覆盖那组改动；并行工作区的用车迁移与界面不属于本轮优化成果。
- 第一批：个人返工统一到 `isReworkTask(task, ownerId)`，按本人未完工项目的退回证据和轮次判定；外包完工不能凭 finishAt 计为已检验。HTTP 增加取消、20/60/120 秒截止时间和不同错误类型，截止时间覆盖响应体读取。超时不附加伪业务状态、不自动重放；已有请求编号的业务保留原编号和内容。没有幂等协议的旧接口不能仅凭“网络超时”直接重复提交，应先核对记录。应用与懒加载功能区增加显式恢复边界，不自动刷新编辑页。
- 第二批：快捷派工/项目详情使用 detail 模式，不拉隐藏列表、负荷汇总或个人计数。列表合并定时、焦点和手动刷新，取消过期读取，移动端保留已加载分页。只有提交后的刷新强制废弃旧请求；把所有刷新都传 `true` 会破坏合并。数据库只下推公共候选条件，不提前 LIMIT，保留 counts=true、负荷例外、人员 null/空数组区别。项目保存批量 UPSERT，鉴权会话与当前用户合并查询；钉钉 token 合并并发，免登请求 10 秒超时，岗位仍实时校验。
- 归档 `view=summary` 使用独立类型、显式 SQL 字段，不查询签字 token 或 hydrate 历史子表；编辑、签字、打印先取完整详情。新增 1000 条审计记录后摘要响应字节不变。保存成功立即保留返回工单，防止随后刷新失败导致下一次重新创建。
- 第三批：归档桌面表格及交互模块、供应商报告按需加载；页面按当前导航启用请求。缩略图临近视区才请求，预览组最多三个完整图片源，关闭/删除/身份变化释放，仍用 data URL 兼容钉钉原生图片动作。连接等待 5 秒、交互事务锁等待 3 秒和 SQL 15 秒；润丰 worker 豁免交互超时，回滚失败保留原始异常。新增模板化请求耗时和每分钟关键队列/连接池指标；停止领取先于排空，应用/PM2 宽限 60/70 秒。
- `npm run check` 包含包体预算；最终普通检查 1037 项：1006 通过、31 环境依赖跳过、0 失败，类型检查及生产构建通过。独立 `check:release` 必须显式指定专用本地 RELEASE_TEST_ADMIN_URL；28 组 PostgreSQL 套件共 196 项全部通过、零跳过。测试使用临时 PostgreSQL 17 容器，不读取生产连接或发送真实通知。
- 构建 gzip（字节，含静态依赖）：工作台含移动归档 520762 → 412337；签字 218711 → 222367；供应商 380080 → 282020。分别通过 450000 / 225273 / 391483 预算。字体、照片、API 与后续交互不计入此估算，技师入口另报 526440 字节，不能将此报告当线上网络实测。
- 1千/1万/5万单分别执行 13 个角色/查询对照，包含仓库申请标识，有序结果和计数一致；相同有序结果经相同分页函数得到相同页面。交替配对测量中，5万单个人筛选 P50 918→384 ms、P95 968→426 ms；无筛选 P50 943→937 ms、P95 964→966 ms。候选行 47369→4543，结果字节一致。测试进程 RSS 约 352 MB，包含夹具和比较快照，不能代表生产 RSS。
- 请求计时开销专项（1万单）P50 基本持平；无筛选 P95 163→217 ms、个人筛选 41→42 ms。样本波动明显，**监测总开销 ≤3% 尚未验收通过**；后台队列扫描亦需目标部署环境持续测量，不能据 P50 宣称达标。
- Chrome 定向检查已覆盖 360/390 px 和桌面、长文字换行与卡片间距、摘要到详情、快捷派工无隐藏请求、动态模块下载失败后点击恢复。截图在 `output/playwright/optimization/`。不要同时构建和跑静态产物 UI：Vite 清空 dist 会让正在下载的旧哈希模块失败。旧完整 DISPATCH_UI_TEST 曾停在“清空 VIN 后打开缺失行驶证弹窗”的历史步骤，不计为全流程通过；本轮定向开关为 DISPATCH_OPTIMIZATION_UI_TEST。
- 数据库套件揭露旧测试仍假设润丰失败后立即重领：当前规则第一次租约超时转 pending 并延迟 5 分钟；retry_legacy_sync_event 仅接受 failed，pending 测试须推进 available_at。权限测试的“无关技师”不得与顾问同名，否则会命中历史姓名归属。
- 真实钉钉拍照、长按图片、弱网恢复，以及真实 OSS 故障/SQL Server 写回/PM2 停机仍需设备和目标环境验收；慢 OSS 持锁及失败孤立对象未纳入本轮改造。未推送、未部署、未应用生产迁移。

## 本地监测与剩余验收复查 — 2026-11-09

- 原 12 个样本的 P95 等于最大值，不能据 163→217 ms 的单一极值认定监测成本。扩大到 120 对样本、10 对预热并取消逐请求强制 GC：无筛选 P95 144.84→143.86 ms，个人筛选 36.47→37.15 ms（+1.85%）。前台本地样本通过 3% 目标；直接包装成本 P95 0.198/0.067 ms。
- 四个关键队列各 5 万条 pending，实际 worker SQL 一轮扫描 P95 49.38 ms（20 个样本）。约占 60 秒周期的 0.082% 墙钟时间，不能冒充 CPU 使用率或与前台开销相加。生产总预算仍须目标负载观测；数据见 output/optimization-local-acceptance.json。
- 数据库故障测试新增真正耗尽连接池等待 5 秒，以及 pg_sleep(20) 被 15 秒 statement_timeout 取消，再验证连接可复用；28 组发布套件 196 项通过、零跳过。钉钉 mock fetch 真正等待 10 秒后取消，两名调用者共享一次请求、无重放。监测查询失败可在下一轮恢复，日志只输出错误码。
- 将停机排空提取为 drainServer，共用生产调用与测试。验证所有 stop 先于排空，HTTP 与 worker 都结束后才关连接池。真实本地 HTTP 慢响应完整返回，随后相同端口重启成功。隔离 PM2_HOME 的真实 PM2 发布切换及不健康启动回滚测试通过；未接触正在运行的应用。
- 完整旧 UI 脚本须等待 VIN 失焦查询稳定后点击备案；车辆身份 key 变化会重建对应表单。状态 tab 的可访问名称包含数量，须按名称前缀匹配；已完成列表超过一页，不能假设指定工单始终在第一页，先搜索定位后验证状态。
- 最终完整 Chrome 流程 47 项通过（约 89 秒），此前行驶证步骤未通过的记录已关闭；含桌面与移动派工、接单、维修、检验、返工、行驶证历史及项目编辑。最终 npm run check：1042 项，1010 通过、32 环境依赖跳过、0 失败；类型检查、构建与预算检查通过。新增真实 HTTP 测试通过 DEPLOYMENT_PM2_TEST=true 显式启用，已独立运行通过。
- 临时 PostgreSQL 容器已停止并自动移除；隔离 PM2 测试自行清理其 PM2_HOME。保持用车相关文件暂避要求，未推送、未部署。真实钉钉、真实 OSS/SQL Server 与生产整体监测成本仍不能用这些本地通过项代替。

## 钉钉角色与人员查询减量 — 2026-11-09

- 用户授权合并重复请求、按需加载，并明确恢复车辆申请文件的可修改范围；继续要求提交时实时权限校验、先不部署。本轮未覆盖另一聊天已有的用车流程改动。用车名单读取本身不调用钉钉角色接口，其通知岗位校验继续实时执行。
- 截图 11 月 5 日的六项接口合计 7020 次，其中 role/list 2757、role/simplelist 2795，合计 5552（约 79.1%）；11 月 8 日为 1579/2517（约 62.7%）。这些是所示日期和接口的调用数，不能当作全部月用量，也不能断言全部计入付费额度。
- 派工选人名单仅在打开详情、重新打开或手动刷新时请求；列表及详情的 30 秒定时/焦点刷新不再取名单。负荷汇总仍按原频率刷新，但依赖仅保留其使用的日期范围，状态、搜索、排序不再触发无关汇总。打开详情需等名单请求结束后初始化编辑器，防止默认选人读取空数组；慢响应在关闭/切换后不得恢复旧名单。
- 浏览器按用户合并在途名单请求，服务端 `readDispatchPeople` 按店合并在途只读请求，供名单、维修工汇总及负荷图使用。成功/失败立即移除，不保留完成结果、不增加 TTL 缓存。提交、预派工及待定项目操作仍直接使用 `dispatchPeople(actor, client)`，不得改接只读合并入口；已验证旧 GET 未完成时，独立提交检查仍能观察岗位撤销。
- 检验/派工通知保留各自的实时角色同步，再读取本店人员；去掉与收件人资格无关的第二次维修工岗位查询。`canInspect` 的同店、启用、参与人和禁止自检判定不变。钉钉角色目录出现重复 ID 时只读取一次该角色成员；分页完整性与失败拒绝继续生效。
- 新增前后端请求回归：在途合并、不同用户/店隔离、成功/失败后重查、提交不复用旧 GET、列表零名单请求、无关筛选不重复汇总、详情焦点刷新不取名单、关闭后忽略迟到响应及失败重试。Ant Design 两字按钮的可访问名称可能含空格，UI 测试用 `/^重\s*试$/`；最初精确“重试”匹配失败已修正并重跑通过。
- 最终 `npm run check`：1050 项，1018 通过、32 环境依赖跳过、0 失败；类型检查、生产构建、包体预算通过。隔离 PostgreSQL 发布检查 28 组/196 项通过、零跳过。完整派工/维修/检验 UI 子测试通过；修正定位后的 Chrome 定向及派工集成 47 项全部通过，覆盖 360/390/1440 px、长错误换行、面板内边距、显式重试及焦点事件请求数。截图在 `output/playwright/optimization/`。
- 本轮工作台 gzip 412421 字节（上轮 412337，增加 84），签字 222366、供应商 282021，均在预算内。请求次数测试不等于线上付费额度降幅；未调用真实钉钉、未推送、未部署。测试容器 `codex-repair-roles-test` 使用独立本地端口 55439，现已停止并自动删除。

## 查询优化发布前复审 — 2026-11-09

- 用户随后明确授权复查无阻塞问题后部署。发现并修正两个恢复边界：浏览器名单合并键加入当前登录 token，避免同账号重新登录复用旧会话在途请求；控制器 effect 清理同时清除对应在途映射，避免 StrictMode 的重复挂载等待已被 generation 废弃的请求。新增同账号换会话及 effect 重放测试通过。token 只用于内存键，不写日志或持久化。
- 提交/预派工/待定处理仍直接调用事务内 `dispatchPeople`，GET 合并入口未进入写路径；每次 HTTP 认证继续读取当前会话及员工状态。通知收件人的岗位实时同步、同店、停用和禁止自检判定未弱化。未发现本次改动引入的权限绕过；不将其表述为对整个系统的无漏洞保证。
- 当前生产 `xinyu_new` 的 xinyu-h5 版本为 `2026-11-09T10-24-33-531Z-0b0e93e7`，777 个已核对源码文件与 Git HEAD 一致。独立候选 `/private/tmp/repair-reviewed-release-20261109` 包含本聊天优化，排除另一聊天的出车免审批/还车审核、工作台入口关联变化及迁移 `202611090002`；主工作区那组改动完整保留。混合文件 `shared/types.ts`、WorkbenchPage 仅在候选中剔除用车部分。`operationsFollowupReview.test.mjs` 也属于用车流程测试，必须配套保留线上版本，不能只按文件名 vehicleTrip 排除。
- 实际候选 `npm run check`：1018 通过、32 环境依赖跳过；28 组隔离 PostgreSQL 发布检查 196 通过、零跳过；完整及定向 Chrome 48 通过、零跳过。工作台 gzip 412389 字节，低于 450000 预算。无新增迁移、无真实钉钉测试调用。
- 发布包 `/tmp/repair-reviewed-20261109.tgz` SHA-256：`4d7d497b34e3b3013d905a461fe5dd824229bd9e4f434ca9931e0590cf5f3757`；文件摘要及范围记录在 `output/role-query-release-manifest.json`。服务器临时目录 `C:\temp\codex-role-review-20261109-2226`；发布前核对包摘要及旧版本标识，调用既有独立版本部署脚本，服务器再执行 npm run check，准备期间旧版运行，失败可回退。上线结果须另行补记。

## 查询优化上线核验 — 2026-11-09 22:43（北京时间）

- 已部署至 `xinyu_new` 的 `xinyu-h5`，当前版本 `2026-11-09T14-28-02-820Z-51eaa1b3`，前端版本 `70ad27d2-89bb-4118-b7b6-f076b8845ea3`。服务器 npm ci 约245秒、全量测试约234秒；测试、类型、构建、包体预算、PostgreSQL迁移核对及润丰连接检查通过。迁移全部 already applied，没有引入另一聊天的车辆迁移。
- 公开入口健康200，版本响应头正确；未登录 `/api/dispatch/people` 为401；新前端入口脚本和上一版哈希脚本均200。797个复制的源文件摘要全部匹配；打包的通用 `ecosystem.config.cjs` 本来不由准备脚本复制，应核验生成的 `ecosystem.release.config.cjs`，其 releaseId 和70000ms终止宽限正确。根dist指向当前版本，上一版 `2026-11-09T10-24-33-531Z-0b0e93e7` 保留可回退，PM2配置已再次保存。
- 内层日志明确 `Deployment succeeded` 且旧版本清理完成，保留了无法识别的 `config-backups` 目录；本次外层嵌套PowerShell/SSH仍返回1。不要仅凭外层返回值反复重启健康服务，应先核对内层结果。已独立完成全部上线核验并以0退出，详情在服务器临时目录 `verified.json` 及本地 `output/role-query-release-manifest.json`。以后优先沿用部署文档的 cmd 合并原生命令输出流程，避免嵌套PowerShell警告处理导致结果歧义。
- 上线后观察到5次每分钟运行指标采样，新增错误日志0字节、进程重启0次、CPU瞬时0.4%、RSS约73.3MiB；启动前RSS约85.1MiB。少量健康探测预热后中位数约7.79→9.00ms，时间与负载不同，不能用于宣称业务性能或线上总监测开销达标；本地既有监测开销验收与包体预算仍是本轮性能依据。
- 未推送Git，主工作区另一聊天的车辆改动完整保留且未发布。本轮隔离数据库容器已停止删除。原发布包与文件清单保留以便审计；真实钉钉设备行为及实际月额度降幅仍需使用后观察。

## OpenAPI 第二轮减量（本地完成，未部署）— 2026-11-09

- 临期提醒原来每个候选工单都执行 `dispatchPeople`，包括钉钉维修工角色读取。现在同一事务批次内每店实时读取一次，仅复用于该批最多100张候选单；事务完成/回滚即丢弃，下一轮重新查询。业务窗口、轮次、提醒去重、跳过已提交人员以及发送前任务/人员校验保持不变。100张同店单的专项夹具验证名单读取100→1；两店100单为2次。空批、无有效窗口不取名单，撤权后的下一批不复用旧结果。
- 新增 `server/integrations/dingtalk/pendingRead.mjs`，仅供通知收件人发现显式启用。按 fetch 实现、access token、接口和请求体合并重叠的角色目录页、成员页和员工详情读取；完成或失败即删除，没有TTL结果缓存、额外定时器或新数据库结构。凭据仅作内存隔离键，不记录日志。经理岗位解析复用统一分页实现，检验、调度、经理岗位仍分别执行本店/在职/角色筛选与原有数据库更新。
- `listDingTalkRoleMembers`、`getDingTalkUserProfile` 默认 `coalesce=false`；免登员工详情及提交时的维修工校验继续独立发请求，不能把通知优化选项设为全局默认。已测试通知旧读取未完成时提交仍可看到撤权，不同凭据/员工/传输不串用，归一化的员工对象互不共享可变数组，失败和异常JSON后可重新查询。
- 两页角色目录、管理员与顾问岗位重叠的专项夹具：OpenAPI 7→4次，结果一致；同店并发经理收件人发现也验证目录/成员只各调用一次。这是特定重叠场景的请求数，不是月付费额度降幅；非重叠任务仍逐次读取。通知发送及结果确认接口没有改动，不引入自动重发。
- 完整 `npm run check`：1060项，1028通过、32环境依赖跳过、0失败；类型检查、构建、包体预算通过。独立PostgreSQL发布检查28组、196项通过、零跳过，含临期提醒并发与窗口去重。新增专项9项通过。此次只有服务端和测试改动，无新UI，未重复浏览器验收；未调用真实钉钉、未部署、未推送。线上仍是上一轮 `51eaa1b3`。临时容器 `codex-openapi-round2-test` 验收后清理。

## OpenAPI 第三轮：失效检验通知提前判断（本地完成，未部署）— 2026-11-09

- 检验通知原先先同步钉钉名单，再判定任务是否已完工、被领取或被新通知替代；即使已无须通知，仍消耗角色/人员接口，且通讯录故障会阻止旧任务清理。现将原有门店读取替换为任务、最新检验事件及租约快照，无效快照不调用远程名单。事务中仍按父工单→通知租约顺序锁定并再次检查，只有最新有效任务才产生通知；普通编辑事件不会错误替代检验通知。
- 快照只是减量提示，不能作为最终授权：任务可能在快照后解除领取而恢复有效。此时先结束短事务，在锁外实时查名单，再重新进入事务核对；不得因为第一遍跳过同步而退回本地名单。已覆盖同步期间被领取、租约被抢占、门店变化、名单为空/异常/失败；错误只按当前租约更新重试状态，禁止越权入队。提交时岗位校验与发送前收件人复核不变，没有TTL缓存或消息自动重发改动。
- 新增15项专项测试全部通过：已完成/已领取/外包/需人工核对/无待检项目/新事件替代的任务，远程名单同步均为0次。正常有效任务同步1次、事务1次，单收件人夹具的数据库语句仍为10次；快照增加事件和租约元数据读取成本，并非所有SQL工作量完全不变。真实PostgreSQL验证旧任务跳过同步，当前任务仍查询；名单不可用也能清理已领取通知。上述为受控调用计数，不能推算线上月额度降幅。
- 最终 `npm run check`：1075项，1043通过、32环境依赖跳过、0失败；类型检查、生产构建及包体预算通过。独立PostgreSQL发布检查28组、197项通过、零跳过；另行派工集成47项通过。日志位于 `/tmp/repair-openapi-round3-check.log`、`/tmp/repair-openapi-round3-release.log` 和 `/tmp/repair-openapi-round3-dispatch.log`。无UI改动、无新增迁移、无真实钉钉调用；第二、三轮均未部署或推送，线上版本仍为 `51eaa1b3`。验收后清理专用容器 `codex-openapi-round3-test`。

## OpenAPI 第二、三轮发布复审 — 2026-11-09

- 用户明确授权复审通过后部署。逐项复核通知在途合并、临期提醒批次复用、失效检验任务快照；提交与免登不参与通知合并，凭据/传输/接口/请求体隔离，完成及失败即移除。收件人仍检查同店、启用、岗位和维修参与情况；队列仍核对当前租约、最新检验事件及最终任务状态，发送结果不确定时不自动重发。
- 复审补上员工详情的既有失败边界：HTTP 200 但响应损坏、缺少成功码/员工对象或返回其他 userid 时，原实现可能归一化为空员工资料。现在明确失败，不进入人员更新；并发等待者一起失败且后续可以重新请求。新增专项覆盖损坏JSON、缺失字段、错误身份和清理后重试；未增加远程调用、定时器或缓存。
- 发布候选 `/private/tmp/repair-openapi23-release-20261109` 以已部署首轮的798文件清单为基础，仅覆盖第二、三轮及复审修正的14个文件，合计802文件。生产797个复制的源码摘要与该基线完全相符；通用生态配置由发布脚本生成后单独验证。其他聊天的车辆流程、迁移202611090002及前端变动均未带入。
- 候选 `npm run check`：1043通过、32环境依赖跳过、0失败，类型/构建/包体通过；28组隔离PostgreSQL发布套件197通过、零跳过。无UI源码改动。性能夹具5000任务、5万事件、每单30项目、20预热+200对交替读取：旧门店读取P95 0.490ms、新快照含映射P95 0.808ms，绝对增加0.318ms；正常任务SQL往返不增加，失效任务远程名单读取为0。该微基准不代表线上请求总体P95或月付费下降比例。
- 制品 `/tmp/repair-openapi23-20261109.tgz` SHA-256 `bce693277854d8b60f7dbf7474ef4378d43e2bdd3af491673746642400ede16c`；清单 `output/openapi23-release-manifest.json`。服务器专用目录 `C:\temp\codex-openapi23-20261109`，以既有独立版本部署脚本执行，制品校验及当前版本保护通过才启动；采用文档中的cmd合并子进程输出，避免嵌套PowerShell警告误报失败。上线结果另记。

## OpenAPI 第二、三轮上线核验 — 2026-11-09 23:36（北京时间）

- 已部署至 `xinyu_new`，当前版本 `2026-11-09T15-24-08-819Z-f29c6191`，前端版本 `1a0b52a8-1687-4a40-9138-e44cdea32813`。服务器依赖安装、全量检查、类型、构建、包体、迁移核对和润丰连接检查均成功；无新迁移。部署最终返回0，旧版清理完成，无法识别的config-backups按既有规则保留。未推送Git。
- 独立验证801个已复制源码摘要全部匹配；生成运行配置的版本及70秒终止宽限正确，静态根目录指向新版，公开健康接口200且版本头正确，匿名人员接口401，新前端入口及上一版入口资源均200，PM2保存配置一致。上一版本 `2026-11-09T14-28-02-820Z-51eaa1b3` 留作回退；其他聊天的车辆改动完整保留在主工作区，未发布。
- 上线125秒时重启0、从部署前基线起新增错误日志0字节、CPU瞬时0.4%、RSS约72.1MiB（部署前约73.3MiB），最新连接池4连接全部空闲、等待0。健康探测20次预热后样本的P50约7.59→7.75ms、P95约11.66→11.73ms，样本小且负载不同，不作为业务总体P95或监测总开销达标证明。快照读取专项成本与调用次数验证见上述复审记录；月调用额度仍须实际使用后观察。
- 生产核验结果已写入 `output/openapi23-release-manifest.json`；本地验收日志为 `/tmp/repair-openapi23-candidate-check.log` 和 `/tmp/repair-openapi23-candidate-release.log`。临时隔离数据库容器 `codex-openapi23-review-test` 已停止删除；制品和专用服务器目录保留用于审计。

## 后续OpenAPI减量候选（只读排查，尚未实施）— 2026-11-09

- `useDispatchController.refresh` 对列表中的inspectionLead仍每30秒请求summaries，服务端technicianSummaries调用readDispatchPeople，可能触发钉钉维修工岗位查询；负荷看板自身expanded状态未反馈控制器。后续可按可见消费者启用，但必须保留高级筛选、已选人员标题、派工弹窗中的当前负荷等依赖，不能只判断图表是否展开。折叠栏现有人员数量也须明确处理，不能把未加载显示为0人。
- selectedId变化仍统一触发refreshPeople；纯查看工单或照片未必需要完整选人名单。可在实际选人流程启动时加载，但要覆盖派工/改派、指定检验员、项目负责人、配件领料人等消费者，并保持加载完成后初始化表单和迟到响应隔离。
- 已部署版本的用车通知resolveTripRecipients仍先syncManagerRoster，再由queueTripRecipients锁内检查tripNotificationCurrent。可参考检验通知提前快照判断，最终保留租约和状态复核；信息类历史通知不能一概按当前业务状态取消。主工作区车辆流程与线上不同，后续实施须明确基线。
- 此次只排查并记录，没有修改或发布业务代码。未给上述候选编造额外月额度降幅；需要区分面板展示、提交、通知发现等来源的聚合计数才能定量评估。

## 车牌候选选择时VIN冲突提示缺失 — 2026-11-10

- 用户报告鲁BFP121在带空格/不带空格候选中选不中，并提供手机录屏。只读核查润丰：带空格档案无VIN，无空格档案有17位VIN；录屏填入的VIN第11位为T，无空格档案为Y，其余位置一致。后端按既有规则返回conflict及明确原因，前端却因plateChoices分支跳过普通Alert，造成“点击无反应”的体验。不能把这两条原文档案直接去重，也不能为选中成功而绕过VIN校验或自动改写用户VIN；须由用户按行驶证/车架实物核对哪方准确。
- VehicleIdentityRecognition在候选弹窗内显示非初始选择提示的冲突原因，关闭弹窗后仍显示并保留重新选择入口；初始选择不重复标题。未修改后端选择规则、润丰数据、权限或接口调用数量。
- 新增对应空格档案无VIN/无空格档案有VIN的回归，验证错误VIN拒绝、正确或空VIN能选中原文；组件回归覆盖弹窗内及关闭后的提示和原文回传。35项定向测试通过。Codex内置浏览器360/390px模拟数据验证显示冲突、关闭后保留提示、更正VIN后成功回填，换行/面板内边距/按钮间距正常；Chrome连接不可用，未宣称真实钉钉设备修复验收。临时回归页面和5178测试服务已清理。
- 当前工作区存在另一聊天并行车辆流程改动，本次仅修改车牌提示组件、对应测试及本交接记录，不覆盖其他文件。修复尚未部署，完整检查结果另记。
- 完整 `npm run check` 通过：1079项中1047通过、32环境依赖跳过、0失败，类型检查、生产构建及包体预算通过；日志 `/tmp/repair-plate-choice-check.log`。本次没有数据库或权限实现变更，未额外执行隔离数据库发布套件，未推送或部署。


## 无维修照片审批（本地实现，未部署）— 2026-11-10

- 用户反馈部队/军工现场可能上交手机或封闭镜头，要求在维修照片区域申请免照片审批。用户明确审批人为本店管理员或服务顾问，禁止自批。新增申请、通过、驳回三个派工动作，原因必填（最多1000字）；使用现有 actions 接口、父工单锁、当前员工/岗位校验、版本冲突与 requestId 幂等机制。前端复用共享提交恢复逻辑，响应丢失时保留原请求内容和编号。
- 当前审批写入既有 dispatch_tasks.data，每位申请人仅保留当前申请；完整原因、申请/审批人、时间、决定记录于 dispatch_events，历史维修快照继续保留。不新增数据库表或改变 SQL schema，因此无需新迁移。审批仅替代进度/完工维修照片要求，签字、铭牌、配件、项目开工、独立检验及外包规则没有放宽。
- 审批范围按工单、门店、申请人、维修轮次、派工批次、执行方式、本人项目ID/名称/归属核对。提交时用实际提交人及修改后的项目再次检查，不能借用同事审批，也不能审批后追加项目顺便免照片。改派/项目变更保存时移除旧申请，恢复原值不会复活；回审清除原审批；检验退回仅移除涉及人员的审批，甲返工不撤销乙的有效审批。润丰刷新原维修数据时同时清除审批，避免项目改回旧值后复活。申请人撤权/停用不能获批，管理员或顾问仍可驳回其旧申请以清理待办。
- 照片区展示申请入口和结果，服务顾问/管理员可在派工台“无照片待审批”筛选中查看待处理单并通过/驳回；数量在完整候选集上计算，包含所有分页，排除本人的待审批申请。没有新增钉钉消息、定时器、名单轮询或额外后台 OpenAPI 读取；提交仍沿用原有实时岗位检查。审批动作只保存任务元数据及审计，不重写 repair_items。正常完工仍只执行既有一条照片查询，无新增数据库读取。
- 完整 npm run check：1092项，1058通过、34环境依赖跳过、0失败；类型、生产构建、包体预算通过。29组隔离PostgreSQL发布检查：205项通过、零跳过。工作台静态gzip估算412437字节，签字222359、供应商282014，预算通过；这些不是线上延迟测量。日志位于 /tmp/repair-photo-waiver-check.log、/tmp/repair-photo-waiver-release.log。
- 全量发布检查暴露两处此前隐藏的旧夹具问题：operationsFollowupReview 仍传 licensePhotos，现有服务已改为 departurePhotos；technicianCompletedProjects 临时 work_orders 表缺少实际查询所需 created_at 列。只对齐这两个测试夹具，未修改用车业务或统计实现。新增审批测试覆盖自批、跨店、撤权、并发决定、重复请求、无照片提交、单人/多人/外包归属、项目修改回滚和本人返工失效。
- 浏览器截图不能仅依赖 Playwright 的 visible 判定：Ant Design 入场动画起始时元素已存在但 opacity=0，直接截图甚至 animations=disabled 仍可能截到不可见帧。此轮改为等待弹窗 opacity=1 且实际宽度恢复后截图，未为测试假象修改产品层级。隔离库中铭牌附件是仅用于校验的占位记录，图片加载失败背景不代表生产图片回归；本轮不访问真实钉钉/OSS。
- 另一聊天的部署锁脚本、部署文档及交接改动均保留，未推送、未部署。

- 最终 Chrome 实际HTTP/隔离数据库验收：派工集成48项通过、零跳过，新增完整链路在360/390/1440px分别验证申请、长原因换行、驳回后重申、通过后零维修照片提交，以及确认完工时更改项目会禁用提交、恢复原项目后恢复可提交。截图 output/playwright/photo-waiver/，日志 /tmp/repair-photo-waiver-ui.log；尚未进行真实钉钉设备/现场网络验收。专项领域测试9项通过。验收专用容器 codex-photo-waiver-test 完成后清理。

## 无照片审批界面反馈 — 2026-11-10

- 完工确认弹窗的直接子级 Alert 增加上下16px间距、12px/16px内边距和长文字换行；派工台“无照片待审批”移到“未派工”后，检验视图保留在“全部未完成”后。
- 工作台待审批合并出车和无照片申请，按申请条数计数并排除本人，管理员/顾问均可看到照片审批分类；顾问不因此获得用车审批入口。点击分类复用 openTodo 进入对应筛选并保留返回工作台。复用 counts=true 的既有任务读取返回 photoApprovalCount，无新增轮询、数据库读取或OpenAPI调用。
- npm run check 通过：1058通过、34环境依赖跳过，类型、构建、包体预算通过。另增工作台汇总/顾问权限/未知数量与跳转测试，与照片审批领域共12项通过。内置浏览器实测工作台显示出车1+无照片0，跳转无照片筛选成功，标签顺序及窄屏布局正确；原维修弹窗标签已关闭，本次未在该原标签再次截图验证提示框。未部署。

## 无照片审批多人维修与返工复审 — 2026-11-10

- 复查发现审批定位风险：原审批ID直接使用客户端requestId，而派工事件幂等键包含actor_id，允许不同员工使用同一请求编号。审批按ID查找时可能选中另一员工的申请。现以工单ID、申请人ID、requestId生成确定性SHA-256编号；发现重复审批ID时拒绝决定，防止错误定位。同步调整申请事件快照查找方式，保留完整审计。未改变接口路径、权限或请求重试语义，无数据库结构变更。
- 新增真实领域动作回归：两人同号申请分别审批；项目从甲改派给丙再改回甲，旧审批不复活且乙审批保留；整单回审后分别重申；回审追加项目仅撤销接收人的审批。新增隔离PostgreSQL回归覆盖同号申请的保存/审计/独立提交，以及回审完成、新维修轮次清除审批、历史轮次保留审批记录。结合原有回归确认部分检验退回仅失效对应人员、提交时修改项目不能扩大豁免、自批/跨店/撤权/并发/幂等均有服务端约束。
- 跨轮次测试最初触发现有润丰员工绑定校验；补齐隔离测试员工编码、姓名、部门和绑定时间后通过，未绕开业务校验。员工编码字段最多5字符，夹具须使用合法短编码，不能直接复用较长的测试用户ID。
- npm run check：1098项，1064通过、34环境依赖跳过、0失败，类型检查、构建和包体预算通过。修正测试夹具后29组PostgreSQL发布检查207项全通过、零跳过；审批/工作台专项15项通过。日志 /tmp/photo-review-check.log、/tmp/photo-review-release.log、/tmp/photo-review-unit.log。工作台gzip估算412560字节；本次编号修复仅申请时做一次内存哈希，不新增SQL、OpenAPI或轮询，未做生产延迟实测。
- 本轮没有UI变更，沿用前轮浏览器验收；真实钉钉设备和现场网络仍未验收。未推送、未部署，保留另一聊天部署锁相关改动。

## 报价模版识别评估 — 2026-11-10

- 用户提供 Downloads/报价模版.xls，文件头确认是旧版 OLE/BIFF XLS，不能直接当 XLSX 读取。本次未提供记录表图片，无法验证识别准确率或字段映射。
- bundled Python 无 xlrd、项目 Node 无 xlsx；临时安装 xlrd 被网络 DNS 限制阻断。uv 默认缓存不在可写范围，临时安装需显式使用 /tmp 缓存。未修改原模板，尚未读出单元格。

## 报价模版字段核验 — 2026-11-10

- Desktop/报价模版.xlsx 已确认为有效 OOXML，读取 Sheet1 成功；此前 Downloads 同名文件只是旧 OLE 格式。只读评估未修改用户文件。
- 模版已有样例值：B5 车型、F5 车牌，C8:C10 维修项目，C14:C16 配件、D14:D16 数量，G21 日期；没有单位列。照片材料有四行，模版仅三行，批量导出需动态扩行并调整合计和打印布局。
- 模版车牌 HR20124 与照片先前暂读 HR2024 有差异，不能把模板样例当作照片识别真值；样例价格、内部编号和单位名称不得不经确认沿用。照片气门嘴第四行在样例模版中缺失，导出必须检测漏行。

## 八张 HEIC 批量样本 — 2026-11-10

- IMG_5018–5025 已通过获批的 macOS qlmanage -t -s 2000 转为 /tmp/quote-batch-preview 下 PNG，并逐张目视检查。此前 sips 生成无有效像素 JPEG，不能据此判定源 HEIC 损坏；Quick Look 需沙箱外运行。
- 八张版式一致，材料行数依次 8、6、6、5、6、9、3、1。5022 的三滤单位/数量留空，不可自动填1；油量备注中备用升数不可重复加到数量；维修区有赠送与救援等额外文字。相同车号不同日期不是重复照片。此次仅样本评估，未运行独立OCR脚本或生成报价单。

## 八份报价单生成 — 2026-11-10

- 用户要求直接生成、疑问/缺失标黄、内部编号5300递增。已输出 outputs/quote-batch-5300-5307 下8份XLSX及ZIP，按IMG_5018–5025对应5300–5307。保留工时/配件分区，增加单位和规格备注，动态明细；价格空白，金额公式仅输入齐全时显示。未猜填5022三滤缺失数量。
- 手写车号全部标黄待核；客户单位沿模板标黄确认。复核说明直接放在每份表底部，未另外生成清单。来源照片边注金额未转录为正式价格。此为目视转录的批次成果，不是已完成自动OCR程序。
- artifact-tool 日期Date对象在此环境写成字符串；改Excel数字日期并使用yyyy-mm-dd后渲染正确。自定义带中文前缀日期渲染为序号，应避免。全部8份已渲染检查，无公式错误；导出后用OOXML仅设置打印范围及A4适配，避免原模板打印范围截断扩行内容。未在Excel/WPS实际打印验收。


## 服务顾问工单全览详情权限修复 — 2026-11-10

- 根因：全览列表按本店展示所有工单，按需详情却复用仅管理员/本人经办可访问的写权限检查，打开其他顾问工单返回403。新增独立 assertWorkOrderReadAccess，仅详情读取允许同店顾问；原 assertWorkOrderAccess 及上传、修改、删除、签字、流程操作等调用保持原约束。仓库派工读取回退保留，详情继续移除非本人的签字会话令牌。不得直接扩大公共写权限函数来修复列表/详情不一致。
- 新增领域与隔离PostgreSQL回归，实际从全览summary读取到详情，验证同店顾问可读、本人令牌保留/他人令牌移除、非本人写入拒绝、跨店与无关角色拒绝、缺失工单404。专项16项全通过；npm run check共1111项，1076通过、35环境依赖跳过、0失败，类型、构建、包体预算通过。新增数据库测试已在专项带环境运行，零跳过。日志 /tmp/advisor-detail-tests.log、/tmp/advisor-detail-check.log。
- 无UI布局变更，未进行真实钉钉设备验收；无额外SQL/OpenAPI调用。保留其他聊天的采购文档及包依赖改动。未推送、未部署。

- 追加复查：核对全览详情实际还会请求overview，补测该后续请求成功且不返回签字令牌；附加附件预览可读、他人附件修改不可用、跨店拒绝回归。独立数据库测试通过，权限/签字/PDF既有边界28项通过。未扩大原生PDF导出既有权限，全览详情本身不显示该操作。
- 完整发布检查首次有一项既有派工返工写回次数断言失败（A67808 mixed inspection，预期4次实际3次；父测试一并计失败，总208项206通过2失败）。同一套件独立复跑47项全通过，随后整套30组PostgreSQL复跑208项全通过、零跳过。首次波动原因尚未确认，不得把复跑通过写成已经修复该波动；本次未修改返工写回业务或降低断言。日志 /tmp/advisor-detail-release.log、/tmp/advisor-dispatch-repeat.log、/tmp/advisor-detail-release-repeat.log、/tmp/advisor-detail-followup.log、/tmp/advisor-detail-boundaries.log。未部署，未做真实钉钉设备验证。

## 钉钉批量进货单（本地实现，未部署）— 2026-11-10

- 用户确认数据入口为上传 Excel/ZIP。新增独立“进货单生成”导航及 `/api/purchase-documents/{config,preview,generate}`，仅已启用且有门店的服务顾问/管理员（含多岗位）可用；复用现有鉴权，每次请求检查权限。文件只在请求及独立 worker 内存中处理，不落业务库、不改变采购/工单数据，无新增迁移。配置当前仅对本次页面会话生效，未实现门店持久化默认配置或在线模板上传编辑。
- 支持 XLS/XLSX/ZIP，价格原价/统一比例/区间浮动，指定同名配件固定单价或比例，整数/两位小数；默认原价。浮动由门店、去空格配件名、范围确定，同范围跨批次不变，不使用每次重新随机。金额用十进制整数分数运算做四舍五入，避免10.075等二进制误差。原价模式逐行核对原金额，差一分钱也阻止生成，不因其他配件有覆盖规则而跳过核验。
- 默认排除电瓶/机油/轮胎/原价<10/服务项，相关配件不按关键词误删；支持补充完整名称排除。可编辑车型映射、恒裕原组交替分海鑫源、漆料分单、日期沿用/留空/指定。先分车型再拆漆料，拆完普通单数量不再次均分。缺编码、无表头、异常数值、未知车型阻止生成；疑似重复保留并提示。仅支持已知配件表头结构，未引入大模型自动解释任意版式。
- 服务运行依赖为官方SheetJS 0.20.3（npm同名包仍旧）及ExcelJS 4.4.0；ExcelJS的uuid override到11.1.1，修复新增依赖的审计告警，未批量升级项目其他依赖。模板位于server/assets/purchase-documents，随既有server目录打包，Windows路径使用fileURLToPath。前端按需加载，不打包Excel解析库。
- ZIP旧中文文件名需GBK解码；包内进货单/漆料模板明确跳过并记录。限制总上传8MiB、20个上传文件、100个Excel、500张单、20000行；解压元数据限制64MiB/8000成员。每用户一个处理、每进程最多两个worker，90秒终止，worker V8老生代上限384MiB（不是进程RSS硬上限）。无轮询、OpenAPI调用或新增DB读取。
- 导出包括按源文件分组的Excel、漆料Excel及核对清单ZIP；样例明细和金额清空，保留供应商固定文字、内部编号文本、字体、边框及打印标题/区域，动态扩行。页脚原有溢出文字启用换行前必须合并其完整显示宽度，否则地址/条款会挤在A列。整数数字格式用0而非0.########，避免渲染尾随小数点。ExcelJS跨工作簿测试样本复制model后须显式恢复merges，否则预览夹具失去合并，并非原导出损坏。
- 原始明细ZIP完整回归：278张明细、809保留行、127排除行、315张输出（含57张漆料）、总金额350578。独立读回全部导出单，行数、公式缓存金额和总额一致；8种模板渲染检查，修复光启等页脚拥挤。本机一次完整worker导出约1.70秒，进程采样RSS峰值约296MiB、主线程事件循环延迟最大12.35ms；是本机该批次测量，不代表生产并发性能。
- 全量npm run check通过（1109项，1075通过、34环境依赖跳过，类型/构建/包体预算通过），其后仅补强源金额一致性和文本长度/审计配置边界；最新专项12项通过。日志/tmp/purchase-documents-final-check.log、/tmp/purchase-documents-unit.log、/tmp/purchase-documents-regression.log。Codex内置浏览器使用本机测试身份和真实处理接口验收上传→浮动/清洗剂90%→逐项核对→生成→下载，360/390/1440px检查换行和间距，修改规则立即使旧结果失效。截图output/playwright/purchase-documents/；临时预览页及服务已清理。未验证真实手机钉钉文件选择/下载，未推送、未部署。
- 其他聊天的报价输出、工单详情权限修复与交接记录保持不动。


## OpenAPI月额度计量口径纠正与后续候选 — 2026-11-11

- 用户确认新截图为11月10日维修应用单日：getuserinfo252、role/simplelist677、role/list636、user/get658、asyncsend_v2 510、getsendresult510；六项合计3243。另一截图为组织8001/10000（月额度剩1999），不能把单应用总调用与组织付费累计混算。
- 通过Codex浏览器实际读取钉钉官方《不纳入每月调用量限制的接口清单》（页面更新2025-09-01）：免登、用户详情、角色列表、角色成员都在免计量清单。此前角色/人员在途合并确实降负载，但不得据此声称等比例节省月付费额度。官方地址 https://open.dingtalk.com/document/orgapp/basic-interfaces-such-as-log-off-and-address-book 。web抽取只有标题，curl只有页面壳；浏览器渲染后可读正文，不得把空抽取误认为清单缺失。
- 真正省额优先核对工作通知510发送+510结果查询。现按收件人逐条发送；可先从现有队列统计同事件同正文同链接的多人组，设计共享批次/task_id发送与逐人结果归档，保留权限复核、部分失败、响应丢失不重发及重启恢复。3人组6次→2次仅是示例，不是全应用预计降幅。不能直接删除结果查询，也不能用截图计数相等证明每条都只查一次。
- 另有免计量调用性能空间：派工台每30秒旧summaries在无可见消费者时仍读名单；展开图表后updatedAt驱动另一workload顺序查名单，单纯在途合并不能解决；详情打开即取全选人名单；车辆通知先读管理员名单再检查任务是否失效。以上可按需优化，但应明确不等于缓解付费额度。
- 剩1999次按月底约20天需约100次/日；若工作通知两项仍约1020次计量/日，条件估算仅约2天，实际以后台增量及组织其他应用用量为准。不承诺完全保持通知时效/次数还能靠优化撑到月底。仅代码与官方资料只读核查，未修改业务、未部署；HTML说明 outputs/openapi-quota-analysis-20261111.html。

## 工作通知批量改造方案复核 — 2026-11-11

- 用户询问具体改法，本轮仅形成方案，未实现业务或部署。方案 outputs/openapi-notification-plan-20261111.html：先统计可合并比例，再以派工通知为首批，保存持久化批次与逐人记录；其他四类通知随后接入。没有可靠事件标识的旧记录保持单发，已受理/未知任务不能重新打包。
- 配件发送前校验会按个人重新生成有效正文，应在校验后按最终消息分组，不能只比较原始payload或工单号。不为凑批额外等待，也不混合不同返工轮次、签字批次或业务事件。
- 当前queryWorkNotification一次读取整个task_id结果但只返回一人状态；批量必须同时改为按批次查询，不能只拼userid。当前已读或未读均为sent，原实现没有为了追踪已读而持续查询，不得声称通过停止已读轮询节省现有调用。
- 批次设计需保存实际发送时的钉钉userid，避免换绑后拿新账号解释旧任务；部分失败、人工重试与旧租约回写必须按成员隔离。发送已被接受但task_id响应或落库丢失仍属未知，不承诺消除该窗口或自动重发。须采用小批次并保证校验/发送时间处于有效租约内，远程请求不持有数据库行锁。

- 结果查询必要性补充：当前后台确有自动查询与状态落库，DispatchTaskDetail 的“通知记录”显示平台受理/发送成功/失败/未知，并对明确失败提供人工重试；查询结果不作为接单、维修、完工的业务放行条件。此前“不能取消结果查询”表述过强：如果用户接受不自动发现异步发送失败，可设计默认不自动查询、仅排查时手动查询；界面必须保留“平台已受理（未核实发送结果）”语义，不伪装成发送成功，不因未知状态重发。此项目前仅讨论，尚未实施，不能声称完全保留原通知可观测能力。

## 通知按需查询及提检仅通知检验员（本地完成，未部署）— 2026-11-11

- 用户明确接受关闭自动结果查询，并要求维修工提检仅通知拥有检验员角色的人员。本轮实施这两项，未实施此前讨论的多人批量发送。五类投递队列（派工、竞价、出车、行驶证、保险）仅领取pending；accepted/unknown不自动查询、不自动重发，旧记录即使next_attempt_at到期也不会被自动领取。成功受理保持accepted，不伪造sent。明确的可重试发送错误沿用原有有界退避。
- 新增迁移202611110001，为五表保存实际发送钉钉账号、发送时间和最后手动查询时间，并增加pending专用索引。实际账号来自发送时的人员对象，旧记录不按当前账号猜测回填。缺任务编号/发送快照或超过24小时的记录只提示后台核对。迁移仅在隔离测试库验证，尚未应用实际开发库或生产库。
- 新增GET /api/notifications按业务资源读取轻量记录、POST /api/notifications/:source/:id/query单次查询。source与表名固定白名单；重新读取当前员工和资源归属，保留同店、岗位、出车本人及派工/备案的润丰员工绑定限制。一次手动操作最多一次远程查询；数据库租约和30秒间隔防并发重复付费，网络期间不持有行锁，结果未知不启动轮询或重发。慢请求返回时再次检查权限，旧租约不可覆盖新状态，清理失败不掩盖原异常。平台forbidden_list和矛盾结果也明确处理。
- 五类界面采用按需展开的通知记录；未展开不请求，刷新只读本地库，查询按钮才访问钉钉。身份/资源切换清空并忽略迟到响应，查询成功后刷新失败分别显示且保留结果。派工明确失败仍可人工重试。竞价原有收件人同步job必须与逐人投递一起显示，否则名单同步失败会被误报为空列表；job:前缀记录不可查询。行驶证聚合增加accepted，避免关闭轮询后一直显示已入队。
- 新提检/个人完工/回审提交不再生成调度通知；检验通知只同步检验员角色。兼任检验员的管理员/顾问符合本店独立检验规则仍可收件；仅管理员角色保留原有实际检验权限但不接收提检通知。旧调度提检job转入检验链路，不复活已有ready/obsolete任务；旧逐人消息发送前同样校验检验员角色。发送前同一次SQL增加源事件、维修轮次及最新提检/指定检验事件检查，防止返工/改派后旧提醒重新生效；没有增加SQL往返或OpenAPI读取。
- 最终npm run check：1134项，1097通过、37环境依赖跳过、0失败；类型、构建与包体预算通过。32组隔离PostgreSQL发布检查221项全通过、零跳过。日志/tmp/notification-manual-check-final.log、/tmp/notification-manual-release-final.log。工作台gzip估算417209字节，签字222873、供应商282497，均在预算内；非线上延迟实测。不增加后台定时器或扫描频率，正常受理后自动getsendresult为0；人工查询测试并发点击仅1次，首屏通知记录请求为0。
- 发布检查首次失败来自两类夹具：operationsFollowupReview未给新建车辆填保险，触发现有出车保险校验；vehicleTrips模拟发送账号为空，无法保存实际收件快照。补齐夹具保险及测试钉钉账号，未放宽业务。车辆专项7项与完整发布复跑通过。
- Chrome独立组件夹具在360/390/1440px验证长名字/错误换行、内边距、无横向溢出、双击防重、成功后刷新失败、身份变化及点击刷新恢复。截图与acceptance.json在output/playwright/notification-manual/。Ant Design disabled切换有颜色过渡，等待DOM可用还可能截到灰色过渡帧；已增加busy=false断言、实际点击恢复并等视觉稳定重拍。前端8项行为测试通过。临时页面已清理，原5173服务保持原状；未验证真实钉钉设备或实际发送，不推送、不部署。

## 工作通知完整清单（先列清单，未精简）— 2026-11-11

- 用户先提出减少低优先级推送，随后明确要求“先列出目前所有通知”。已暂停并精确撤回本轮车辆停推片段，保留上一轮所有本地改动；本轮没有停用任何通知、没有部署。用于准备回归的隔离容器 codex-notification-trim-test 已停止清理，未连接生产库或发送真实通知。
- 清单 outputs/notification-inventory-20261111.html 按当前本地代码逐个检查所有发送及入队入口：47个当前流程通知名称，另5个历史兼容名称；并非调用量统计。上一轮提检仅检验员和关闭自动结果查询仍未部署，不能把本地策略当作线上已生效。HTML可搜索/筛选，Chrome验证360/390/1440px无横向溢出，52/47/5条分类及搜索通过，截图 output/playwright/notification-inventory/。
- 现行还车直接完成，不需要收车审核，“车辆已归还”为状态广播。旧“车辆已出车”仍可由历史待出车记录触发；旧收车审核通过/退回虽已禁止新操作，但既有pending队列在状态/轮次匹配时仍可能发送，不能只看UI入口就称完全停发。待审批消息仍有“查看行驶证”旧文案，实际新申请为公里数照片，本轮仅记录未修改。
- 无照片审批申请/通过/驳回、开工、恢复、普通项目完成、检验通过、维修全部完成并无独立钉钉推送，不能与页面待办统计混算。保险30/7/1/0/-1阶段去重，过期并非每天发送；工单48/24/1小时窗口去重，错过窗口不补发。
- 后续候选：已归还、已取消、配件已出库、询价已发布、邀请链接重发、报告发布；采购逐家报价与最后收齐可重叠，采购广播可能通知操作者本人。纸质委托书是跨店广播且涉及现有只读授权；任何精简须同时审查旧pending队列、重试入口和访问规则，不改写已受理/未知/成功记录。本轮只提供清单，等待用户选定范围。

## 停用纸质创建、行驶证缺失备案、维修暂停推送（本地完成，未部署）— 2026-11-11

- 用户选定仅这三类停止发送，本轮没有停用车辆归还、配件出库或采购等其他候选。纸质创建改为recordPaperRecipients，沿用原所有门店有效管理员/顾问名单保存suppressed记录，不安排投递；这些记录仍承担跨店列表/附件只读授权，不能直接删除或停止生成。原详情接口、修改、派工、签字令牌隔离均未放宽。
- 行驶证新备案直接suppressed并保存完整理由、车牌/VIN、操作人和审计；不创建收件人、不读钉钉管理员名单。后台启动/解析/投递及仓库领取/分发入口均停止执行，没有该类定时轮询。备案有效性、幂等及签字规则保留。新备案UI只显示事实，有历史实际投递时按需保留历史通知查询；混合suppressed和accepted/sent时按实际投递条数聚合，不能退回“待处理”。
- 暂停维修不再产生调度通知job，暂停状态、原因、备注、操作历史和审计照常保留。旧暂停job在读取名单前终结为suppressed；纸质/暂停旧逐人待发消息在读取人员/发送前同样停用。两类人工重试SQL按kind拒绝恢复，查询响应canRetry禁止旧failed停用消息显示重试；调度错误列表排除停用种类，避免旧错误提示让人反复点重试。无法接单、提检及其他通知保持原规则。
- 新增迁移202611110002_suppressed_notification_kinds.sql，扩展dispatch_notifications、dispatch_scheduler_notifications、vehicle_license_exceptions、vehicle_license_exception_notifications的suppressed状态；清理所选类别pending，以及未解析的暂停/行驶证pending/failed任务。逐人accepted/unknown/sent/failed历史不改写、不删除；未知结果不当作未发送重新投递。迁移只在隔离测试库应用，实际开发/生产尚未执行，发布须先应用新增迁移。
- 独立复审未发现阻断问题。npm run check：1139项，1101通过、38环境依赖跳过、0失败，类型/构建/包体检查通过；完整33组隔离PostgreSQL发布检查226项全通过、零跳过。暂停业务及重试专项47项通过；迁移前后状态矩阵5项、纸质14项、行驶证/投递策略2项均通过。日志/tmp/notification-suppression-check.log、/tmp/notification-suppression-release.log、/tmp/notification-suppression-dispatch-pg.log、/tmp/notification-suppression-migration-review.log、/tmp/paper-notification-suppression-pg.log、/tmp/license-suppression-integration.log。
- 停用逐人消息测试人员读取/发送均为0，旧暂停解析仅领取及终结两次SQL，无名单同步；没有新增后台定时器或查询，纸质授权保存SQL次数保持原样。工作台静态gzip417246字节（前轮417209），签字222888、供应商282519，均在预算内；未测线上实际调用减量或延迟，不作比例承诺。
- Chrome独立夹具360/390/1440px验证长理由/姓名/VIN换行、内边距、弹窗和无横向溢出；新备案初始通知GET0，展开历史仅本地GET1、POST0；suppressed显示“不推送”，旧停用failed没有重试，普通失败仍有重试。截图与acceptance在output/playwright/license-suppression/。夹具初次漏导入真实styles.css导致默认body8px边距假溢出，补实际样式后重验通过；“无法提供”需click打开备案，不能用check要求未完成备案即切换单选。这两项为测试夹具问题，不是产品修复。
- 通知HTML清单已标注三类本地已停用，相关业务及测试说明已同步。临时浏览器夹具与隔离Docker容器已清理，原5173服务保持运行。未向真实钉钉发送、未验证真实手机、未推送、未部署。

## 远程签字仅通知经办服务顾问 — 2026-11-11

- 用户明确客户远程签字只需发给经办服务顾问。远程签字及远程补签共用的入队查询现在仅选本店有效、具有 advisor 岗位且姓名匹配工单 advisor 的人员；取消管理员广播。发送前复核同样收紧，旧 pending 管理员通知不能继续发送，兼任管理员的经办顾问仍可接收。签字确认权限及业务状态不变。
- 注意工单经办归属目前保存为姓名，不是稳定员工 ID；本次沿用现有匹配，不宣称同名员工时必定只有一人。无有效经办顾问时不回退广播管理员，签字待确认状态仍保留。若后续要覆盖其他岗位开单或可靠处理重名，应单独确定责任人归属方案。
- 更新现有集成回归：正常远程签字仅生成顾问通知；旧管理员收件人、非经办、停用、跨店拒绝；兼任顾问允许；重签后旧消息失效；补签保留原业务流程。全量 npm test 1104 通过、39 环境跳过；隔离本机 PostgreSQL 签字/交接专项 16 项全通过、零跳过；构建（含类型检查）、包体预算及 diff 检查通过。日志 /tmp/signature-recipient-{tests,integration,build,budget}.log。
- 隔离数据库连接在沙箱中出现 EPERM，获执行授权后连接本机，测试自动新建并删除独立数据库。未改业务数据库、未发送真实消息。无新增 SQL 往返、轮询或远程调用；每次符合条件的签字减少原本发给非经办管理员的逐人发送，未统计生产调用降幅。通知清单已同步，本地完成，未推送、未部署。

## 钉钉通知调用追踪与日均预算（本地完成，未部署）— 2026-11-11

- 用户要求可追踪的调用锚点并希望日均约300次。管理员「数据看板」新增按需展开的「钉钉通知用量」，显示发送/人工查询拆分、近7日完整日期平均、按通知种类和收件人统计及分页明细。300为预算提示，不是硬限流；没有停用其他通知，没有自动调用钉钉查账或查询发送结果。仅本店本应用工作通知尝试，不冒充组织账单或保证月底够用。
- 新迁移202611110003新增调用记录与首次记录时间表，RLS开启；部署需先应用。每次实际fetch前生成独立UUID，关联业务、事件、通知、来源及收件人，记录结果码、耗时与平台任务编号；查询使用原task_id关联。五类来源均接入。日志[dingtalk-call]与追踪编号对应，不记录token、钉钉账号或客户正文。模拟、停用、取凭证失败不计入；重试为新调用，未知结果不重发。
- 首次真实记录日和当前日不计入完整日均，完整零调用日期计入；没有历史回填。最初将覆盖起点放在迁移时会使部署间隔被误算为零消耗，已改为首次追踪同一SQL建立起点。数据库记录失败不阻断原发送：模块加载/开始/结束写入均有异常边界，失败日志保留锚点；因此可能漏计或留下started，必须以钉钉账单为准。
- 每次尝试新增开始INSERT与结束UPDATE，不增加OpenAPI调用或后台定时器。SQL客户端超时500ms，连接等待仍受共享池5秒设置约束，不能声称总延迟绝对限于1秒。40次隔离数据库样本，两次写入合计P50约1.05ms、P95约1.30ms；不是生产网络或监测开销比例实测。工作台gzip417253字节（此前417246），签字222886、供应商282526，预算通过。
- npm run check：1143项，1104通过、39环境依赖跳过、0失败，类型、构建和包体通过；34组隔离PostgreSQL发布检查227项全通过、零跳过。最终针对追踪降级、查询task_id、首次记录时间、五来源关联、中国日期边界、完整日均、跨店/非管理员/角色撤销/停用的专项复跑通过。日志/tmp/notification-usage-check.log、/tmp/notification-usage-release.log、/tmp/notification-tracing-unit.log、/tmp/notification-usage-pg.log。
- Chrome360/390/1440验证长文本/编号换行、padding和无页面横向溢出；日期表在自身容器横向滚动。默认GET0，展开/翻页/刷新各GET1且POST0，身份改变关闭并清空数据。截图与acceptance.json在output/playwright/notification-usage/。Ant Design两字按钮可插入空格，测试选择器需允许“刷 新”；这是夹具定位修正。临时页面清理，原5173服务保持运行，临时数据库清理。未连接生产、未真实发送、未推送、未部署。使用和统计边界见docs/notification-usage.md。

## 停用工单临期推送 — 2026-11-11

- 用户明确目前完工时间不重要，停止工单临期推送。48/24/1 小时提醒统一停用；移除 dispatch worker 每分钟临期扫描，旧扫描/仓库入队入口保留为空操作，不读库、不同步名单、不创建事件或通知。预计完工字段、派工校验、排序/展示及车辆保险提醒不变。
- 将“即将到期”加入共享停推种类，旧 pending 在读人员/调用钉钉前终结为 suppressed，人工重试与 canRetry 共用同一规则拒绝恢复。新增迁移 202611110004_suppressed_due_reminders.sql，仅清理该类 pending；accepted/unknown/sent/failed 历史及已有临期去重记录保留。迁移仅应用于隔离测试库，实际开发/生产尚未执行；部署须带迁移及新 worker。
- 验证：npm run check 全通过（1139 项、1101 通过、38 环境跳过；类型/构建/包体预算通过）；隔离 PostgreSQL 派工、停推迁移、返工专项 53 项全通过、零跳过。覆盖全部临期窗口不入队、旧 pending 不读人员/不发送、实际投递历史不改写、失败通知不允许重试且 UI canRetry=false、完工时间仍可更新。无 UI 组件布局修改。
- 测试坑：历史临期测试的“允许发送”断言须随新规则更新，不能保留过时行为；第一次集成运行继承 .env.local 的润丰配置，导致三个非临期写回用例失败。改用 check-release 同样的最小隔离环境后 53 项全通过，没有更改写回业务。日志 /tmp/due-suppression-{check,integration}.log。
- 性能：临期扫描 SQL、名单同步及该类发送降为 0，不增加定时器/远程调用；原派工 worker 处理其他通知的频率不变。未统计生产减量、不承诺额度降幅。清单已标注工单临期本地停用，未发送真实通知、未推送、未部署。

## 本地通知用量面板缺表修复 — 2026-11-11

- 用户在localhost:5174展开通知用量遇到500。已确认.env.local连接127.0.0.1:54322，notification_call_traces与notification_tracking_epoch均缺失；上轮只完成隔离库迁移验收，未给实际预览库建表，造成预览不可用。不能把隔离测试通过等同于当前开发环境已可用。
- 本轮仅在该本地库事务内应用202611110003_notification_call_traces.sql并记录schema_migrations，未批量执行其他待应用迁移、未修改业务记录、未连接生产。当前IAB原标签点击重试后正常显示用量/空明细，无500；首次真实调用前无历史数据属预期。
- 复核useNotificationUsage：open默认false且关闭分支不请求；展开、日期/页码变化或手动刷新才GET自己的/api/notifications/usage。后端仅鉴权和本地统计SQL，不调用钉钉，不查询远程发送结果。无须再加一层“查看”按钮或改动业务。修复为本地环境迁移，未改前后端源码、未部署生产。

## 经办人定向通知、停用检验待定与归还广播 — 2026-11-11

- 用户要求无法接单只通知经办服务顾问或管理员，远程签字也包括经办管理员。本轮按 work_orders.advisor 匹配本店有效经办人，并要求 advisor/manager 岗位；不把“或管理员”解释为管理员广播。签字/补签入队与发送前校验均支持经办管理员；无法接单分发在工单锁内重新取经办字段，旧逐人队列发送前也复核归属。继续沿用姓名字段，重名问题不在本次变更中解决。无有效经办人不扩大发送范围。
- “检验项目待定”不再入队，共享停推策略拦截旧 pending 和人工重试；待定项目派工、撤销、手动提醒原检验人保持原规则。“车辆已归还”不再入队，旧 return 分发任务在读车辆/人员前置 obsolete，旧逐人发送上下文只读 job 后即停止，不读收件人或调用钉钉；实际还车、照片、历史及占用释放不变。
- 新迁移 202611110005_targeted_notifications.sql 扩展车辆逐人 suppressed 状态，终结检验待定/归还 pending 及未解析 return pending/failed job。accepted/unknown/sent/failed 投递历史不改写；仅在隔离库验收，实际开发/生产尚未应用。发布需迁移和新 worker 一起更新。
- 核对配件：WarehousePartsDetail 当前没有独立出库按钮，只显示备料及历史出库；但后端 issue-parts 仍允许、仍生成“配件已出库”，旧待发也可发送。本轮用户是询问现状，未擅自删除旧接口或停用此推送；通知清单改标兼容路径。
- 原检验人提醒仅由其他检验员/管理员在待定面板手动点击触发；项目 pending/scheduled、原检验人仍可独立检验、不得提醒自己、同项目间隔至少一分钟。无自动定时提醒。本轮未改变按钮和 UI 布局。
- npm run check 通过（1139 项，1101 通过、38 环境跳过；类型、构建、包体预算通过）。隔离数据库派工/待定/停推迁移/签字各专项通过，车辆专项修正夹具后通过；包含经办管理员、经办变化、非经办拒绝、无待定通知、归还旧消息状态矩阵、正常申请审批还车及发送租约。日志 /tmp/targeted-notification-{tests,check,integration}.log、/tmp/targeted-vehicle-integration.log。
- 测试坑：停止通知不代表删除 return 操作历史，应保留 create/approve/return 历史、仅通知 job 无 return；投递测试原使用归还通知须改用独立待审批申请，不能复用已占用车辆。只修正夹具与新规则断言，没有放宽业务占用检查。
- 无新增定时器、名单同步频率或 OpenAPI 调用；经办人查询替换原整岗本地读取，停用消息减少投递并避免名单读取。无生产减量实测。已更新两份清单及 outputs/notification-changes-20261111.html；未发送真实通知、未推送、未部署。

## 停用保险推送及移除保险通知记录 — 2026-11-11

- 用户要求停用保险到期推送，并删除车辆卡片“保险通知记录”模块。已移除该组件及导入；保险日期、状态、编辑、导入、过期禁止出车和正常还车保持不变。
- 保险 worker 启动/扫描/投递和仓库候选/入队/领取均为空操作，不创建计时器，不查询数据库或同步钉钉人员，不发送真实通知。保留历史读取及结果保存代码。新增迁移 202611110006_suppressed_insurance_notifications.sql 只终结旧 pending，其他实际投递历史不改写。迁移仅隔离库验证，实际开发/生产未执行；未部署、未推送。
- npm run check 通过：1102 通过、38 环境跳过、0 失败，类型/构建/包体通过。隔离 PostgreSQL 用车完整流程及投递策略两套通过，含保险过期拦截、导入、停用入口无 I/O、迁移保留历史状态。日志 /tmp/insurance-suppression-{check,integration}.log。
- 当前用户 IAB localhost:5175 热更新后模块消失，533/360/320px检查卡片留白和无横向溢出；280px补验保险日期折行，仍有正常内边距与卡片间隔，未改用户车辆数据。临时视口已恢复，截图 outputs/insurance-notices-removed.jpg。通知清单与 docs/vehicle-insurance.md 同步。
- 性能验收：保险扫描、名单读取、发送调用及该模块初始请求均不再发生，无新增定时器或查询。未统计生产调用减量；不要把本地停用说成生产已生效。

## 常驻消息与待办 UI 预览 — 2026-11-11

- 用户否定“备用通知模式”，要求消息和待办常驻，先看 UI。已制作线程内交互预览 workbench-inbox.html：顶部消息铃铛及未读数、工作台待办分类和事项列表、全部/未读消息、全部已读、详情跳转及本地完成示意。保留原底部四项导航。仅示例数据，未接业务 API、未实现30秒轮询、未改产品代码。
- 阅读仅减少未读数，完成才移出待办；IAB 验证未读3→2但待办仍3，模拟完成后待办3→2，长消息正常折行。预览支持主题跟随与内边距设计调节。注意预览宿主 setWidgetState 会回发 globals；恢复状态必须同时保存详情ID，否则点击详情会立即跳回首页，现已修正。临时预览服务和标签已关闭，视口恢复，用户原业务标签保留。

## 常驻站内消息与个人待办落地 — 2026-11-11

- 最新用户决定：不要为所有岗位新增工作台首页。各角色原首页和导航保留；右上角原开单按钮位置改为消息铃铛，开单继续走原快捷/导航入口。铃铛进入独立“消息”页，含“消息 / 我的待办”页签、全部/未读、单条/全部已读、分页和业务跳转。原顾问/管理员工作台仍保留。不要按早期预览把所有角色默认页改成工作台。
- 新建 personal_inbox，迁移 202611110007/008 已在隔离测试库和实际本机开发库应用；生产未应用。007 跟随业务事务捕获派工直达、经办通知、检验、采购、用车事件，按事件+收件人去重；无需等待钉钉 worker、名单同步或发送成功。现有历史投递不补灌未读；历史业务仍通过待办可见。保险、行驶证缺失、临期、待定广播、归还等已停用通知不引入站内广播。
- 008 补齐检验有效状态以及历史 technicianIds JSON null 的单人回退，避免把原维修人列入独立检验收件人。检验 SQL 与 canInspect/hasPendingInspection 的约束必须同步维护。007 已应用，后续调整只能增加迁移。
- API /api/personal-workbench 默认只查本人同店未读数/最新编号；todos=true 才读取当前职责待办。/api/inbox 游标分页40条；/api/inbox/read 限本人同店，全部已读按浏览时最新编号截断，避免把刚到消息顺带已读。读取状态与业务完成独立；明细仍通过原业务权限检查。
- 前端仅前台可见每30秒检查，恢复可见/焦点立即刷新，避免重叠；离开消息页只轮询未读，不读取全量待办。身份变化取消旧请求并隐藏旧身份结果。消息页打开时同步个人待办；消息/已读数变化才更新打开的消息列表。不开钉钉名单同步、发送或结果查询。当前本机测量：未读77字节约2.6ms，仓管17条待办约4186字节/11.3ms（单次本地数据库测量，不代表生产性能）。
- npm run check 通过：1145项，1106通过、39环境跳过、0失败，类型/构建/包体预算通过。新增个人职责单测及独立数据库消息测试，覆盖事务回滚、发送失败仍可读、worker去重、跨员工/跨店隔离、已读水位、检验排除、JSON null兼容、读取不清待办、完成清待办、采购和用车收件人、归还不广播。派工/签字/用车/停推隔离回归70项通过。日志 /tmp/personal-workbench-check.log、/tmp/personal-inbox-integration.log、/tmp/personal-workbench-regression.log。
- IAB 验证320/390px长消息换行及留白、无横向溢出、已读不清待办、待办跳转到正确配件详情；仓管首页仍配件申请、普通员工仍出车申请且无仓管待办。恢复仓管身份和默认视口，页面留在消息中的我的待办。临时消息仅写 personal_inbox、未进入外发队列，已按唯一event_key清除。截图 outputs/personal-notification-todos.jpg、outputs/personal-inbox-mobile.jpg（长文案图含已清理的临时界面验证消息）。
- 本轮坑：新增消息页不在侧边导航清单，原 controller 会自动弹回首页，已将“消息”作为统一入口例外。Vite 热更新新增hook/改变依赖数组时会沿用旧hook布局而触发FeatureBoundary；完整重载后正常，勿把开发热更新假象当成新代码条件hook。Ant Segmented 的隐藏radio用check可能不触发，点击可见标签验证。临时viewport调整后须等布局状态稳定再截图，避免抓到前一宽度。
- 未推送、未部署、未发送真实钉钉通知。既有001/002/004/005/006迁移在实际本机库仍未补执行（此前记录同样如此）；部署时必须按完整迁移顺序应用。

## 消息页样式收敛 — 2026-11-11

- 用户指出原等宽分段切换不好看，并明确要求去掉“返回委托开单”等返回按钮。已删除返回按钮及回跳状态，继续通过底部导航切换业务。
- 主切换改 Ant Tabs 左对齐下划线页签，消息/待办收在白色面板；压缩全部/未读筛选，空状态改小铃铛；保留消息和待办原行为。Tabs 自带键盘及 tabpanel 语义。
- npm run typecheck、git diff --check 通过。IAB 实测页签切换、返回按钮消失，320px检查待办长项目名换行、卡片内外间距与无横向溢出，恢复默认视口。截图 outputs/notification-ui-refined.jpg。未改后端、未部署。

## 我的维修分类改胶囊样式 — 2026-11-11

- 按用户两张截图，将我的维修三列彩色状态区替换为待办同款胶囊按钮：名称/数量同行、内容自适应宽度、8px间距、选中浅蓝底与蓝色边框，窄屏自动换行。保留原分类、默认回审&维修中、数量和筛选条件；没有改成待办的数据口径。
- 新控件使用独立 technician-status-filters 类，避免旧 dispatch.css 的 Segmented 下划线/三列规则叠加覆盖；原生按钮带 aria-pressed 与 focus-visible。npm run typecheck、git diff --check通过。
- IAB 验证默认尺寸及320px自动换行、最长分类名称和数量同行、无横向溢出；点击待接单显示1条对应任务后恢复原默认筛选与视口。截图 outputs/technician-todo-style-filters.jpg。未改业务状态或部署。

## 我的维修刷新按钮压缩 — 2026-11-11

- 用户要求刷新不再单独占一行。删除 technician-page-heading，把刷新移到搜索框右侧，使用36px宽图标按钮，保留刷新加载/禁用、title及“刷新我的维修”无障碍名称。
- 类型检查和diff检查通过；IAB点击刷新后恢复可用，320px搜索框与刷新同行、无横向溢出，卡片和筛选间距正常。已恢复视口。截图 outputs/technician-compact-refresh.jpg。未改接口、筛选逻辑或部署。

### 统一紧凑刷新按钮 — 2026-11-11
- 新增 shared/ui/RefreshButton，统一手动刷新为无边框图标，保留可访问名称、提示和加载禁用。各业务页面/卡片的文本刷新已接入；业务同步、重试操作不混用。
- 派工台/检验任务去掉独占一行的更新时间和刷新，移入搜索栏右侧，更新时间保留于按钮 title；仓库配件申请刷新也并入搜索栏。
- 窄屏验收发现 dispatch-filter-bar.css 在 359px 以下强制 nowrap，导致 320px 页面溢出 5px；恢复自然换行后 scrollWidth=innerWidth=320。
- npm run typecheck、git diff --check 通过。浏览器验证派工台刷新可用，320px 布局及恢复后的手机视口正常。截图 outputs/unified-compact-refresh.jpg。

### 移除个人待办「待归还」— 2026-11-11
- 用户认为「待归还」没有必要；个人待办查询不再纳入「用车中」申请，不再生成待归还分类及数量。出车申请本身的用车状态、归还操作保持原逻辑。
- 从后端待办来源移除，避免仅前端隐藏导致总数残留；不改历史消息或数据库业务记录。
- 个人待办领域测试4项通过，仓库模块语法检查和git diff --check通过。本次是后端筛选调整，无页面样式变化。

### 消息已读操作样式 — 2026-11-11
- 全部已读改蓝色主按钮加双勾；单条标为已读改浅蓝勾选图标，保留 title 与包含消息标题的 aria-label，与查看详情并列放入底部操作区。
- footer 移出正文点击按钮，避免嵌套 button；时间、已读、详情保持紧凑且允许换行。正文与详情继续执行原标读后跳转逻辑。
- 类型检查、diff检查通过；浏览器320px长内容/内外间距无溢出，保留原2条未读供用户查看，未点击批量已读。截图 outputs/message-read-actions.jpg。

### 默认未读与文字已读操作 — 2026-11-11
- 单条操作按用户反馈恢复「标为已读」文字，保留浅蓝紧凑按钮并与详情同行；未读筛选排第一且初始默认选中。
- 注意身份重置 effect 也会覆盖 unreadOnly，必须与 useState 初始值一起改为 true；仅改初值会在首次加载后退回全部。
- 类型检查通过；浏览器重新加载后确认默认仅显示2条未读，320px文字按钮/长消息布局无溢出，恢复视口，未更改消息已读数据。截图 outputs/unread-first-text-action.jpg。

### 消息整卡跳转 — 2026-11-11
- 删除查看详情按钮，正文按钮通过伪元素覆盖整卡（含时间/底部留白），保持键盘焦点可见；标为已读作为独立兄弟按钮置于上层，避免嵌套按钮及误跳转。
- 类型检查、diff检查通过；320px长文本留白正常且无横向溢出，DOM命中检查确认底部空白命中跳转按钮、标读区域命中独立标读按钮。未改变示例未读数据。截图 outputs/message-card-navigation.jpg。

## 同事件多人通知合并发送（本地完成，未部署）— 2026-11-11

- 用户明确要求实现多人合并并说明具体机制。派工、采购、出车三个实际投递worker接入deliverNotificationGroup；保险/行驶证及既定停推类别保持停用。每次最多领取20条同来源、同业务、同事件的到期pending，派工额外同kind及repairRound。最终按完整构造消息（标题/正文/链接/agent）相同分组；没有可靠事件标识的旧记录按ID隔离，不按车牌/标题猜测合并。原5秒频率不变、不延迟凑批。
- 复用各worker原校验提供prepareOnly；初次构造最终内容后，发送前再次逐人核对岗位、状态、项目轮次及内容，变化者退出本批并按规则重试/终结。封批事务再查租约、active、本店及实际钉钉账号，保存成员快照后提交，再在事务外发送去重userid_list。验证超过15秒不继续发送剩余组，避免逼近90秒租约。批次不改变原业务审批/多人维修规则。
- 009迁移新增notification_delivery_batches/members、三类通知delivery_batch_id及调用记录批次/人数。每个人保留原通知行，受理共用task_id；发送响应未知/进程退出/结果提交失败仍不自动重放。失败成员人工重试进入新批次，已成功或未知成员不会陪发。批次持久化只有消息哈希而非正文；成员保存实际账号快照供历史查询，RLS开启。
- 手动查询按批次取90秒租约、30秒间隔；同批不同人的并发点击只有一次远程查询，随后按实际发送账号逐人保存成功/失败/尚未确认。旧租约不可覆盖新结果，旧批次不可覆盖成员的新重试批次。查询前后均重新鉴权，慢请求中撤销角色不会泄露返回结果，落库和释放租约仍完成。没有恢复自动结果查询。
- 调用用量一批只记一次；明细显示批次编号、人数和全部收件人。收件人统计改名「按收件人关联调用」，多人各自关联1次不能相加成API总量。实际发送封装+模拟fetch+真实PG持久化测试证实3人=1次asyncsend_v2、1条trace、0自动查询。未知响应不伪装成送达。
- 验证：npm run check 1150项，1110通过、40环境跳过、0失败，类型/构建/包体通过。完整35组隔离PostgreSQL发布测试226通过、0跳过；最后补充跨店变更和慢查询撤权的批次专项9项复跑通过。覆盖三个生产准备入口、多人并发领取、按事件/轮次/业务分组、无事件历史隔离、部分失败、原账号快照、独立重试、过期租约、停推及一次用量。日志/tmp/notification-batch-{check,release,pg,unit}.log。
- 本轮踩坑：车辆队列lease_id是text，派工为uuid，批量回写统一按文本比较租约、保持通知ID原生类型匹配以使用主键索引。容器DB与宿主时间微差使恰好24小时的过期夹具偶发落在界内，改为明确过期25小时，业务24小时规则未改。此前统一RefreshButton改动未更新VM前端夹具，补充组件stub恢复全量测试；未撤回并行UI工作。
- 小样本本机三人候选（含一停用）两人实际准备/持久化约8～9ms，不含远程网络，不宣称生产P95或总开销降低。增加逐人二次复核和批次短事务，主要收益是远程请求减少。当前工作树工作台gzip425337、签字224074、供应商284362，预算通过；工作树含其他消息/按钮改动，不能把包体变化全归因本轮。
- 本地127.0.0.1:54322且DISPATCH_NOTIFICATION_MODE=mock已核实，补执行此前待应用001/002/004/005/006及本次009，避免预览缺列；生产未连接、未部署、未推送、未发送真实通知。原本已应用007/008不重复执行。临时独立PG容器和UI夹具清理；不改用户现有标签或身份。
- IAB360px实测长收件人名单、批次/追踪UUID换行及卡片padding，截图outputs/notification-batch-mobile.png；临时视口已恢复、预览标签已关闭。说明outputs/notification-batching-20261111.html，维护文档docs/notification-usage.md。每组3人消息可将发送请求3→1（约67%），全应用降幅需上线后按实际可合并比例观察，不能承诺日均300已达成。

## 多人批次复审与准备阶段恢复修复 — 2026-11-11

- 用户要求再review。本轮确认一个可靠性问题：旧批量领取立即把最多20条置unknown，若准备/权限复核阶段进程退出，尚未尝试发送的通知也会永久留待人工核对。改为准备阶段保留pending并持有90秒租约，封批事务核对当前租约和人员后才原子置unknown并保存发送快照。准备中断可在租约到期后重新领取，旧worker不能封批；封批后的未知结果仍不自动重放。
- 同时补强重试隔离：批量领取清除旧task_id、delivery_batch_id、实际账号/提交时间/查询时间；旧批次成员快照和历史调用不删除。复审确认原派工人工重试入口已清task和账号，不能将所有人工重试描述为原本都会受旧结果污染；这次统一领取边界作为防御，避免其他pending恢复路径带着旧关联。回归模拟旧批次查询迟到，不能改变新准备状态。
- 复核同事件/轮次/最终消息合并、三来源原权限复核、封批active/门店/账号、部分失败仅重试失败成员、旧账号查询、旧租约拒绝、慢查询撤权及一批一次trace；未发现其他阻断性问题。不新增SQL往返/定时器/OpenAPI请求，无schema变化，不修改已应用009迁移。
- 新增准备中断恢复及过期worker不可封批测试，扩展旧批次查询与新重试交错测试。批次专项10项全通过；npm run check 1150项、1110通过、40环境跳过，类型/构建/包体通过；35组隔离PostgreSQL发布测试227项全通过、零跳过。日志/tmp/notification-batch-review-{pg,check,release}.log。没有页面样式改动，无需重复设备截图。
- docs/notification-usage.md和outputs/notification-batching-20261111.html同步恢复边界。隔离容器codex-batch-review-test已清理，未操作生产、未真实发送、未部署。线上钉钉真实投递和实际降幅仍待部署后观察。

## 鲁UK3017无法完工只读排查 — 2026-11-12

- 生产 SSH 只读核对 WT-20261029-43A4E9F1DE18 / A67686：张乐民本人 partsRequests 为 none，11月12日16:27:47登记；其“拆装扫刷挂板”仍待开工。旧整单 partsRequirement 保留刘浩然10月29日申请的固封1、开口销2、扎带6，仅固封有备料记录，整批无preparedAt/issuedAt。
- 线上 TechnicianTaskDetail 的 legacyWaiting 按整单旧申请未全部备齐判真；technicianPrimaryAction 在开工判断之前直接return，故底部只剩暂停维修。本人无需配件不能清除旧共同申请；不是从截图推断手机故障。11月12日16:33:05编辑删除刘浩然项目后，旧申请仍保留。不要直接删除历史配件或伪造备齐来解锁，应核实旧需求是否仍需履行再处理归属/关闭规则。
- 线上代码明显早于本地当前实现；本地虽有canStartRepairWithParts，但此数据旧共享需求仍会影响本人，不可宣称本地已有改动已修复此单。仅查询任务及最近18条事件，READ ONLY事务/5秒statement_timeout，无业务修改、部署、通知、常驻性能开销。
- Windows PowerShell Get-Content默认编码可能乱码，诊断用Node UTF-8读取；通过base64 eval执行含await脚本必须包async函数，顶层await不能直接用于eval。SSH在沙箱需网络提权。

## 本人无需配件优先于历史共同需求 — 2026-11-12

- 按用户明确的新规则：内部维修人员本人 partsRequests.mode=none 时，开工不再受旧共同申请影响，提交本人完工/领料校验也跳过旧共同申请。shared/repairProgress 的 hasUnpreparedSharedParts 共用于详情提示/按钮与服务端拦截；canStartRepairWithParts 同时覆盖原任务和个人作用域，避免只显示按钮但服务端拒绝。
- 未声明无需配件、本人仍需配件、外包保持既有校验；旧共同配件内容、已备料记录、同事项目不清除或伪造。既有卡住单恢复开始维修按钮，仍须开工后提检；照片、项目权限等其他完工要求不变。没有 schema/API 变化、SQL/OpenAPI/定时器增加，只有内存判断。
- 回归覆盖多人/移除同事后只剩一人、已有none显式开工到提交、新登记none自动开工、重新申请配件恢复拦截、同事仍被拦截、外包不放行及按钮选择。全量检查首次发现 repairLifecycleReview 中两项旧断言明确禁止none越过共同需求，与用户新规则相反；更新为只放行声明者并保留其他人项目/旧申请。
- npm run check通过：1153项、1113通过、40环境跳过、0失败；类型、构建及包体预算通过。日志/tmp/no-parts-check.log。仅按钮/业务条件变化，未改布局样式；未做真实手机渲染复验。未部署、未推送、未修改生产数据，线上需发布后生效。

## 待备料最后一项删除无法保存 — 2026-11-12

- 用户反馈待备料删除不了。只读查看当前IAB 5176实际编辑弹窗：鲁B5P2Z7本人需求原柴机油1桶，用户已移除至0项，但登记方式仍为“填写配件”，保存提示“请填写配件名称、数量和单位”。不是已备料锁定，也不是缺删除入口；空list校验不通过，需要显式选择“无需配件”才能保存。
- 之前回答“可删除待备料明细”遗漏删除最后一项必须切换模式的限制。未操作用户未保存的表单、未提交修改。该交互目前不会自动从空list切换none。

## 本人配件逐项删除交互修正 — 2026-11-12

- 用户要求直接删除指定配件。PartsRequirementDialog删除一行保留其他行；删除最后一行自动切换none并清除旧校验错误。已存在list申请编辑至空列表时，提交也归一为none，兼容热更新前用户留下的0项草稿；新建空列表仍报校验错误。无需配件载荷不携带参考照片，不再要求铭牌；历史记录不删，已备料/出库行仍禁止移除。
- 类型检查及diff检查通过，partsRequirement专项19项通过。用户当前5176编辑草稿内临时加入机油/柴机油，移除机油确认柴机油名称/单位保留，再移除最后一项确认自动选中无需配件且错误清除；未点保存，仍为用户原本想清空的未保存草稿。当前500px视口截图确认提示折行、面板内边距及按钮间距正常；未改CSS、未部署、未推送、无数据库变更。

## 本人配件备齐后独立完工 — 2026-11-12

- 补齐用户明确要求：hasUnpreparedSharedParts在本人申请为none或有preparedAt/issuedAt时返回false，前端详情提示/开工完工按钮和服务端submit-order/pick共用此规则。此前仅none放行是不完整修复，不能再把“应当不受阻”当成已经实现。
- 本人全量备齐/出库可提交，部分备齐仍受本人材料完整性校验；未登记个人需求仍保留历史共同需求规则。旧共同申请及同事申请/项目原样保留；不自动给同事备料，不删除历史，不放宽外包、照片、权限或未开工校验。无新增SQL、OpenAPI或轮询，只扩展既有内存条件。
- 专项61项通过，覆盖list/photo申请、preparedAt/issuedAt、多人及仅剩本人、开工后提交、回审提交、同事不变、本人部分备齐拒绝及前端按钮。更新repairLifecycleReview两项旧“本人备齐仍拦”断言为放行且保留同事状态。
- npm run check全通过：1156项、1116通过、40环境跳过、0失败；类型、构建及包体预算通过，日志/tmp/personal-ready-check.log。本轮未改布局、未操作用户浏览器草稿或生产数据；未部署、未推送，线上仍需发布。

## 配件相关修改复查与推送验收 — 2026-11-12

- 用户明确授权review通过后推送。复查本人none/全量备齐/已出库放行、部分备齐及未声明需求继续校验、个人作用域合并、回审、外包拒绝、照片/权限/版本检查和删除明细载荷，未发现阻断性问题。生产代码没有新增修改，补足此前缺少的保存级验收。
- 新增PartsRequirementDialog实际组件回归4项：删除指定行仅保留另一行，最后一行提交none并清除参考照片且不要求铭牌，已备料/出库行禁止删除，新建空表及过期草稿不能提交。新夹具首次漏映射BusinessForm导出的FormDialog导致测试失败，补全映射后通过，非产品错误。
- 新增PostgreSQL持久化场景覆盖none/preparedAt/issuedAt三种个人申请：开始维修、无照片拒绝且版本不变、补本人照片提交成功、repair_items和workerSubmissions正确落库、旧共同申请与同事数据不变、同事未备料仍拒绝。一次性本地PG17容器codex-personal-parts-review，禁真实通知；派工数据库套件48项全通过、零跳过，日志/tmp/personal-parts-review-pg.log。
- npm run check：1160项、1120通过、40环境跳过、0失败，类型/构建/包体预算通过；日志/tmp/personal-parts-review-check.log。无新增数据库/OpenAPI请求、定时器或schema；本轮不声称生产性能实测。
- 独立IAB临时页360px验收最后一项删除自动选none、长提示换行、面板padding及按钮间隔正常；截图outputs/parts-removal-review-mobile.jpg。未点击保存、不改本机业务数据，临时页已关、视口恢复，用户原页与草稿未操作。推送为源码同步，不等同生产部署。

## 多人维修独立流程扩展排查（仅排查）— 2026-11-12

- 用户要求再查是否有同类问题。基于01a8893现有代码，未改业务逻辑、未查询/修改生产、未自动推送；报告outputs/multi-repair-audit-20261112.html。
- 确认问题1：多人待接单，甲decline写入整单feedback；乙accept（none）也报“已反馈无法接单，请等待服务顾问处理”。applyIndividualAction只分流accept/record-parts，不分流decline，scoped继承feedback；前端接单按钮也被同一字段隐藏。应隔离个人拒单和对应顾问待办/通知，不能只在UI忽略反馈。使用实际applyDispatchAction构造流程复现。
- 确认问题2：甲提检被退回、乙未开工且未退回，isReworkTask(task,'b')为false，但实际TechnicianTaskDetail SSR包含“需要返工”、甲的退回原因和“开始返工”。personalTask保留整单rework/rejectedItemIds/reworkReason，详情69/89–92行直接使用；卡片已按个人判断，两者不一致。只确认显示误导，不宣称乙状态被写成返工。SSR替换dispatchApi为无网络stub（导入实际httpClient依赖window会在Node失败），其余详情与领域判断为实际实现，输出/tmp/multi-repair-unrelated-rework.html。
- 另核实send-review现有整单限制：甲已检验通过、乙仍维修，整单维修中时发送回审拒绝。repairReview.test明确要求拒绝维修中，且sendReview会重开全单项目，故列为产品边界而非本次新缺陷；不能为了允许个人回审直接删除stage校验。
- 17份相关领域/前端回归文件共169项通过、零跳过，日志/tmp/multi-repair-audit-tests.log；覆盖个人配件、暂停恢复、分别提检/检验、照片、回审、返工、任务分类与待办。现有通过用例没有覆盖以上两处，不能据此宣称多人流程全部无问题。


## 多人拒单与返工提示隔离修复 — 2026-11-12

- 用户明确要求修复并推送上轮确认的两处问题。内部多人拒单写入按员工保存的 workerOffers，保留整单进度；同事接单、开工、提交不受影响。顾问待办/列表标记/详情原因跟随个人拒单，即使同事已经施工也不会消失；重新发起接单只将拒单人置为pending，只通知对应员工，消息只列该员工项目。旧feedback归属未知，不推测拒单人，仍由顾问处理后解除。
- 拒单本人必须经顾问重新发起后确认本人接单，不能经开工、编辑、配件申请、提检、照片豁免或仓库自动开工绕过；接单合并只改本人项目/申请，不重写同事的acceptedAt/assignedAt、检验状态或照片豁免范围。整单改派/撤销/返工重开清理旧个人接单状态，项目交接移除已离队人员状态；剩一人仍保留个人隔离。
- personalTask按本人项目投影返工标记、退回项目和原因，修正详情警告、开始返工按钮及复检提示。服务端未开工错误也使用本人返工判断；全单进度和原有整单回审限制不改。本人none/preparedAt/issuedAt越过其他人旧共同申请的既有规则继续通过回归。
- 本轮关键坑：重新接单时整单可能已是维修中，PartsRequirementDialog内部用controller.task.stage决定发accept还是record-parts；仅改详情按钮和accepting prop会误发record-parts。材料弹窗现沿用个人controller，实际浏览器点击确认已验证发accept且partsOwnerId为本人。尝试增加重新通知弹窗说明时发现原入口直接调用act，已移除无效分支；中间VM夹具缺新增模块的3项失败随该无效改动一并移除，最终检查全过。
- 持久化复用dispatch_tasks.data JSON，不新增表/列，无schema migration。无新增SQL往返、OpenAPI调用、定时器或后台扫描；增加有限人员/项目集合的内存判断，通知人数从整队缩为拒单人。不声称已实测生产性能。包体预算通过（维修页gzip535851字节、工作台425328字节，为整路由估算）。
- 验证：npm run check 1167项，1127通过、40环境跳过、0失败，类型/构建/包体预算通过。一次性本机PG17派工套件49项通过、零跳过，覆盖拒单持久化、同事提检、顾问待办、个人列表、幂等与旧版本冲突、重新通知收件人/站内消息、配件历史隔离；禁真实通知，容器codex-worker-offers-test已删除。日志/tmp/multi-repair-fix-{check,pg}.log。
- 独立IAB临时页使用实际React组件和构造任务，未连接业务接口；360px确认同事返工时本人“开始维修”、拒单本人无施工入口、重新接单实际提交accept、顾问操作入口和长原因换行；scrollWidth=innerWidth=360，卡片padding及块间距正常。截图outputs/multi-repair-{independent,decline}-mobile.jpg，临时页与夹具清除、视口恢复，用户原页/草稿未操作。修复报告outputs/multi-repair-audit-20261112.html。源码推送不等同生产部署，本轮未改生产数据。

## 当前委托书空白打印模板导出 — 2026-11-19

- 用户仅要求提供当前模板。直接复用 WorkOrderPrintDocument、现有打印 CSS 与 createPrintPdf 导出A4单页空白PDF，未改打印业务代码。文件 output/pdf/机动车修理委托书-空白模板.pdf，同时保留浏览器下载副本。
- 空白模板字段使用全角空格，显式关闭签字打印并留空外观记录，避免默认“—”“未签字”“未登记外观异常”被误当成已填写内容。保留原九行项目、固定确认条款和车辆示意图。
- pdfinfo确认1页A4、303902字节；Poppler渲染逐页目视检查无裁切、重叠或字体缺失。独立导出页与临时TSX已清理，未接触真实工单、签名、生产或用户现有未提交改动。

## 钉钉组织角色与委托开单 — 2026-11-30

- 委托单创建、签字前编辑和纸质委托开单只允许服务顾问或前台业务员，按全部兼岗判断。公司管理员保留原管理、检验和门店范围。检验员岗位移除，待检验名单、钉钉通知、站内待办按服务顾问岗位筛选。
- 易漏点：站内待检验消息由 PostgreSQL 触发器直接生成。只改角色 JSON 或通知 worker 会导致站内消息缺失。新迁移同步更新触发器和旧名单标记，原检验员单岗回到普通员工、兼岗保留，历史检验人及签字保留。部署需先应用 202611300001，再启用新版本；岗位调整后重新钉钉免登。
- 本地 npm run check 通过，隔离 PostgreSQL 全部 37 套、243 项通过。Chrome 360px 用模拟账号核对前台、服务顾问、公司管理员入口，无横向溢出。未部署或推送。

## HEIC 附件排查 — 2026-11-30

- 本机 `sips` 转换本次 iPhone HEIC 时虽返回成功，输出却是全黑。Codex 已缓存的 `libheif` 自带 `heif-dec`，用它解码原图后再用 `sips` 缩图可正常查看。

## 同一维修单按项目混合派工 — 2026-11-30

- 派工台和快捷派工均可逐项选择店内维修、外修（员工外派）、外包。外修资料和外包资料按方式录入，同方式的项目共用一份安排。单一方式仍沿用原派工数据和流程，混合派工以现有任务 JSON 保存项目方式与安排，无数据库迁移。
- 混合单只有一名维修工时，读取任务也不能把未填员工的外包项目自动补给该员工。外包可在员工接单前开工；员工接单、配件、提检与外包开工、配件、完工分别作用于对应项目。验收验证外包先结束及员工先检验两种顺序，整单均在所有项目处理完后才完成。
- 润丰原整单写回会替换既有项目行，而本轮增量写回遇到未映射的原委托项目会新增一行。含外包的混合单改为提示人工核对登记，保留润丰现有行。后续仅内部维修轮次沿用有外包历史时的按轮写回。
- 已在 Codex 浏览器 360 像素视口用三个长名称项目实点三种方式并核验提交内容。项目卡片内距 12px、相邻间距 10px，长名称换为 2–3 行，表单无横向溢出。临时表单和本地服务已清理；未部署或推送。

## 混合派工复核 — 2026-11-30

- 用单技师混合单复现：现场看板把外包项目归给唯一技师，外包待料同时标在店内项目上；整单结束后技师个人完工列表还会收录外包项目。读派工详情时的负责人修正没有覆盖这两个单独计算统计的入口。
- 用同一顾问身份对照：纯外包可申请无照片审批，混合单外包经办人不能申请，而提交混合外包完工要求该操作人本人上传本轮照片或已有本人审批。此轮为复核，以上问题待修复。

## 前台业务员工作台、工单全览与进货单 — 2026-11-30

- 工单列表、原单详情及筛选元数据须统一使用本店读取范围。全览内部还会读取派工详情，单独放行全览入口不足，应在全览读取时检查本店与岗位，并保留常规派工动作原有鉴权。待办卡片使用与全览筛选一致的状态分类。
- 本地开发前台单岗实测列表、工作台汇总、进货单配置、工单全览详情接口均返回 200。Chrome 360px 逐项打开三个入口，页面宽度均为 360px。进货单自动测试使用前台身份生成 ZIP 并确认内含核对清单。npm run check 通过，1182 项通过、42 项按环境跳过。

- 再次复查以店内、外修、外包各一项的同单串联操作，确认上述三项。另复现两条：派工人登记外包材料后撤销未开工派工、再全部派为店内，员工接单选择无需配件仍继承外包清单并停在待开工；删除唯一未开工外包项目后剩余项目检验完工，写回仍因残留 projectExecutions.outsourced 入 manual 并提示包含外包。报告见 outputs/mixed-dispatch-review.html。npm run check 1182 通过、42 环境跳过，构建与包体通过。额外场景运行实际领域函数，写回及照片查询采用模拟响应，无生产操作。

## 混合派工五项修复复审 — 2026-11-30

- 外包经办人可申请免照片，需另一位有权限的同店员工审批。审批范围含外包项目，单独的技师审批不满足外包完工校验。数据库用例覆盖申请、审核、重新读取、无照片外包完工及其余项目状态。
- 撤销混合派工及删除最后一个外包项目时结束当前外包配件申请，原配件记录保存在事件历史。对早期撤销后残留混合外包清单的任务，重新派工时清理。看板按项目区分承包方、维修员工与材料，个人完工明细排除外包行。润丰写回按实际项目判断，真正含外包仍走人工核对，既有外包历史修理轮次按原策略处理。
- 排查点：前台已有本店工单读权限，隔离库中旧测试仍假设前台只能看本人创建的草稿，首次失败后已更新断言并保留他店及写权限边界。Chrome 测量弹窗要等入场动画结束，Ant Design 两字按钮文本可能含空格。
- 混合派工专项 10 项通过。npm run check 共 1229 项，1187 通过、42 环境跳过，类型、构建和包体检查通过。持续集成式隔离 PostgreSQL 回归 37 套 244 项全部通过。Chrome 360px 实点测试用申请，弹窗宽 336px、说明三行、内距 24px、按钮区上间距 12px，无横向溢出。没有新增查询往返、迁移或后台任务。测试使用本地模拟，未部署。

## 云效同一提交重复部署 — 2026-11-30

- 云效 #224 与 #225 均构建 8f444761，主机步骤分别在 12:21:09 和 12:21:33 开始。#225 构建成功，主机等待排他锁 300 秒后失败，未进入发布准备、迁移或切换。#224 在云效仍显示部署中，其可见日志停在开始下载部署包，缺少直接持锁证据。生产 SSH 在执行探针前断开，锁持有进程和实际服务状态未核实。
- 同一提交先确认较早部署的最终状态，再决定是否需要重试；优先复用已成功构建的产物，避免重复 11 分多钟的构建。仅查日志和运行状态，未取消部署、删除锁文件或重启服务。此排查未改变应用性能。

## 前台业务员首页与车辆管理 — 2026-11-30

- 钉钉角色映射、开发会话和前端恢复会话均以前台工作台为默认首页。车辆管理菜单、页面、停用车辆列表、录入编辑及保险导入统一允许公司管理员和前台业务员，沿用本店范围。出车审批、代登记还车和用车统计仍要求公司管理员。停用车辆列表原在仓库层单独校验，扩权时须与服务层同时修改，否则前台导入可能漏识别已停用的车辆。
- npm run check 1189 项通过、42 环境跳过，类型、构建和包体检查通过。隔离库验证车辆增改、停用记录可见、跨店拒绝、保险预览及导入、用车权限，Chrome 360px 验证前台默认工作台、车辆菜单和停用车卡片，长车型换行且有内距、无横向溢出。完整可选浏览器套件在后续旧管理员用例切换桌面再切回手机后等待车辆标题超时，单独复跑新增前台浏览器步骤和全后端场景通过。临时库和夹具已清理，未部署。

## 青岛汽修招标监控 — 2026-11-30

- 官网公开交易列表可传毫秒范围，但关键词查询有 10,000 条上限且顺序不固定。按发布时间分窗、逐页核对去重后的数量，只有整轮成功才移动检查进度。青岛平台包含其他城市公告；青岛啤酒总部字样及平台名称不足以证明服务地点。真实青啤二厂车修公告命中“服务地点待核实”，真实宿迁公司车修公告被排除。
- 三天真实数据只读试跑读取 507 条公告、15 次请求、约 14.2 秒，未找到可确认仍可报名的青岛维修服务项目。隔离 PostgreSQL 验证迁移、进度和出队记录一起提交、重复扫描不重复入队，以及发送途中重启保留待核对状态。
- 首次默认回查 60 天。正文之外的附件线索和未能确认报名状态的项目需核对。正式启用还需配置本人的钉钉企业 User ID，实测钉钉送达及目标环境业务接口 P95。启用步骤见 `docs/repair-tender-monitor.md`。

## 汽修招标页面 — 2026-11-30

- 公司管理员可从主菜单或工作台打开「汽修招标」。列表直接读取已采集的公告缓存，首次 20 条，下一页按发布时间和公告编号继续读取，同一时间发布的记录也能完整翻页。页面标为“公告所列截止”，报名变更以原公告为准。可设置 `REPAIR_TENDER_ENABLED=true` 先开启后台采集，未配置本人钉钉接收 ID 时不产生推送。
- 隔离 PostgreSQL 用 25 条同时间公告验证无重漏翻页、无匹配缓存不展示、非法游标返回 400、前台账号返回 403。Chrome 在 360、390 和 1280 像素用长标题验证自动换行、卡片内距至少 14px、卡片间距 12px，无横向溢出。模拟了翻页、原文链接、失败重试及空页面。两条迁移已应用到本地开发库，生产未部署。
- `npm run check` 通过，1193 项通过、42 项环境跳过。页面按需加载，独立 JS/CSS gzip 合计约 2.17 kB。未打开此页时不发起招标列表请求。

## 汽修招标纳入汽车配件 — 2026-11-30

- 同一页面和钉钉消息显示“维修服务”或“配件采购”。配件匹配优先看交货地点，青岛线索明确而交货地点未确认时标“交货地点待核实”。含实际安装的轮胎项目归维修服务，安装指导不算安装。官网实测两条青岛红星化工汽车轮胎公告命中，青岛叉车轮胎公告和贵州采购公告排除。官网也出现轮胎品牌印刷品公告，按采购内容排除。
- 分类版本更新后回查按配置覆盖近期公告，缓存重新分类，历史结果可显示在列表。既有首次汇总及送达记录用于去重。版本迁移已应用本地开发库。Chrome 360 和 390 像素验证长标题换行、14px 卡片内距、12px 卡片间距和两类标签，无横向溢出。npm run check 1195 项通过、42 项环境跳过。生产未部署。

## 汽修招标筛选与本地首次采集 — 2026-11-30

- 「全部 / 仅维修 / 仅配件」由服务端在分页前筛选，切换时回到第一页。旧缓存没有类别时按维修处理。隔离库验证三个筛选跨页完整，Chrome 360/390 像素验证切换及长标题换行，筛选下方间距 12px、卡片内距 14px，无横向溢出。
- 开发库原来 0 条候选，采集开关未启用。官网在初次补采中多个分页返回重复公告编号，原逻辑因此中断。遇到重复造成数量不足或分页总数变化时，缩小时间窗口重新查询。修复后本地近 60 天补采读取 14,592 条官网公告、455 次请求约 394 秒。
- 公告正文提到进场车辆不能证明采购内容属于汽修。真实结果复核排除了站房、光伏、消防、管道保温和电客车备件等公告，也修正了外地啤酒分公司及胶州公交供货分类。5174 开发接口确认最终全部 19 条，维修 17 条，配件 2 条。启用本地采集配置供下次启动读取，本次补采无钉钉投递，生产未部署。

## 招标卡片与本地推送核对 — 2026-11-30

- 公告卡片使用一个原生链接，保留键盘焦点和公告原文地址。5174 实测 360、390、620 像素宽度正常换行，点击卡片右下角空白处可打开原公告地址。npm run check 通过。
- 本地采集已开启，但服务端未配置招标接收人，也未启用真实钉钉投递模式。数据库没有个人招标监控记录或投递记录。启用个人推送时，使用配置中的单一钉钉企业员工 User ID。

## 招标通知扩展到管理员、前台及钉钉群 — 2026-11-30

- 接收范围按启用的系统账号与钉钉绑定计算，包含管理员、前台业务员及兼岗。按钉钉 User ID 去重，发送前重查名单。一个采集游标服务所有接收人，入队和游标在同一事务中提交。群通过企业机器人和群会话 ID 独立入队，按群去重。
- 群接口的 msgParam 需要 JSON 字符串，返回 processQueryKey 时记录发送编号。收件人配置异常与源站采集独立处理。隔离 PostgreSQL 验证兼岗、无绑定、停用账号、员工与群入队及重复扫描。定向测试使用模拟钉钉接口，当前本地未启用个人或群推送，未发送真实钉钉消息。

- 用户指定鑫裕汽修内部群「竞标」，群号 197760020847。只读核对时钉钉拒绝本地应用凭据（`Illegal appKey or appSecret`），尚未取得企业机器人使用的 `openConversationId`。数字群号可用于钉钉官方 CLI 的群号查询，不能直接写入机器人会话 ID 配置。群投递尚未启用。

## 竞标群自定义机器人 — 2026-11-30

- 已在钉钉「竞标」群配置「汽修招标提醒」自定义机器人并启用加签。所需私密值仅保存到 Git 忽略的本机 `.env.local`（权限 0600），未记录在输出或代码中。发到该群的连接测试已收到。自定义机器人使用钉钉固定 HTTPS 地址，URL 参数签名，按数字群号保留投递去重标识。企业应用机器人仍可按原配置接入。
- 本地 5174 开发服务已按新配置启动。真实个人工作通知仍依赖有效企业应用凭据，生产未部署。npm run check 1199 项通过、42 项环境跳过。
- 已核实本地监控完成首次正式投递：数据库记录竞标群汇总状态 `sent`、包含 2 个仍可报名项目，钉钉群内可见「汽修招标 · 首次报名汇总」。后续由 5174 对应的本地 API 进程每 30 分钟检查。

## 前台业务员查看汽修招标 — 2026-11-30

- 菜单、工作台快捷入口、列表 API 和招标个人通知的角色范围使用同一配置。5174 实测前台和管理员列表 200、仓管 403、未登录 401。Chrome 前台账号实测从快捷入口及主菜单打开，360 和 390 像素下长标题可换行，卡片内距和卡片间距正常，无横向溢出。npm run check 1199 项通过、42 项环境跳过。尚未部署。

## 招标截止筛选与 60 天历史 — 2026-11-30

- 页面默认显示未截止、未结束且非定向邀请的公告。历史入口按实际参与截止时间回看 60 天，包含刚截止与恰好 60 天的边界。两个入口支持类别筛选。报名、领标、提交字段取最早的可确认时限，用实义标签显示，避免把莱西项目的领标时间写为报名截止。
- 变更与终止公告按标段持久化。后一轮即使只查到变更，也能更新早期的公告。终止只作用于发布时间不晚于终止公告的旧公告，重发后可重新展示。钉钉在发送前再次核对，过期重试记录记为 skipped。
- 迁移已应用本地。隔离 PostgreSQL 验证 60 天边界、延期、终止、新版重发和投递前过滤。Chrome 5174 用前台测试账号在 360/390 像素验证两个筛选可组合，长标题换行、14px 卡片内距、12px 区块间距，无横向溢出。npm run check 1201 项通过、42 项按环境跳过。生产未部署。

## 汽修招标筛选界面调整 — 2026-11-30

- 去掉模块内重复标题和测试状态下重复角色标签。时效与类别在同一面板分两行，分别采用下划线和浅底表示选中；刷新放在状态行。地点和截止时间在较宽屏幕用固定两列，避免只有部分卡片因地址过长而换行后错位。
- Chrome 5174 实测 360、390、620 像素，卡片长标题和地点正常换行，卡片内距 14–16px、卡间距 12px，无横向溢出。实测键盘方向键切换、两个筛选组合，以及空结果时恢复全部类别。未部署。

## 配件竞价群机器人 — 2026-11-30

- 鑫裕汽修内部群「配件竞价」新增加签机器人「配件竞价提醒」，群内确认收到连接测试。配置仅存于本机 Git 忽略的 `.env.local`（0600）。抚顺路店内部门店 ID 为 `shop-hq`。
- 群投递复用竞价通知事件和消息正文，含供应商报价提交与修改、放弃、报价收齐、询价发布与修改、邀请链接重发、报告发布及采购审批。报价收齐原先直接插入队列，现在走同一入队函数并保留去重键。每个事件在原事务内写入一条通知任务，群投递按门店及目标群领取。旧事件不补发，钉钉明确拒绝且可重试时才自动重试，发送期间中断需核对群记录。
- PostgreSQL 的参数同时用于列写入和 CASE 的空值判断时需要显式指定类型，否则实际发布询价会报 42P08。已修复并通过隔离库竞价套件 17 项，验证不同门店隔离、并发只领取一次、群投递独立于个人通知和签名请求。群投递的网络请求位于后台工作进程，配置启用后空闲时每 5 秒走一次待投递索引查询。
- 迁移已应用到本机开发数据库。5174 开发站点及其 8789 API 已重启并通过健康检查。本机未设置 `DISPATCH_APP_URL`，因此群消息引导到工作台的「配件竞价」。`npm run check` 通过，1201 项通过、42 项按环境跳过。生产尚未部署。

## 恢复保险到期与纸质委托书录入推送

- 保险以北京时间自然日为准，到期前第 7 天和第 1 天各提醒一次，只发给车辆所属门店的有效前台业务员，含兼岗。恢复到期索引上的小时扫描和分钟投递。每车、到期日、阶段和收件人去重，续保、阶段或任职变化后抑制旧消息。已受理或结果未知的投递由人工查询，后台不自动重放。
- 新上传纸质委托书进入待处理时，只给委托单保存的经办人 ID 入队。现有顾问和管理员只读授权仍由同类记录承担，因此不能把这些记录一并恢复为待发。单据已经处理、经办人已变更或接收人失去开单权限时，投递前取消。纸质入队与授权保存在原创建事务，用一条批量 INSERT，推送继续复用现有后台 worker。
- 无新增迁移。隔离回归使用模拟钉钉通知，覆盖 7/1 天边界、同店前台及兼岗、撤权、抑制状态、纸质单经办人变更与跨店只读。手工直接载入开发环境变量运行派工集成测试会带入润丰回写限制，发布回归须用 `scripts/check-release.mjs` 的隔离环境。尚未生产部署。

## 「我的事项」及工作时段催办移植到 main

- 只移植个人事项与超时催办。待检验沿用当前符合资格的本店服务顾问，已领取时限制为领取人。催办用委托单经办人 ID，旧单缺 ID 时沿用姓名匹配。纸质待润丰同步与上传照片后的录入提醒分别处理，保险的前台业务员收件规则保留。
- 本地开发库已经应用分支的 202611150001、202611150002。换编号重新建表会报 42P07，应保留原迁移逐字不变，并通过后续 202611300007 增加快照经办人 ID、202611300008 增加角标的升级记录查询索引，两条后续迁移已应用到本机。
- Chrome 5174 使用实际测试身份验证通知链接、待我处理、我在跟进和仅未读结果。浏览器内以长文本夹具验证提醒历史，360/390 像素的待办卡片内距为 16/18px，卡间距 12px。卡片和消息均折行为多行且无横向溢出。待办页未请求通知列表，切换到通知记录时才读取。
- 本机一个门店 68 张工单，5 次预热、40 次交错测量。关闭事项页的角标查询从 1 次 SQL 增至 5 次，P95 从 0.58ms 到 5.43ms。展开事项页时为 8 次 SQL、P95 7.08ms。这里是本地 PostgreSQL 和服务器逻辑时间，未计 HTTP 或渲染，也无生产负载样本。前端仍按可见页面每 30 秒刷新。
- 完整隔离发布回归 38 套、246 项通过，包含事务提交与回滚、历史基线、工作时段、同名不同经办 ID、超时分级、合并摘要、已读和投递租约。钉钉使用模拟发送，未部署生产。

## 推送审查修复 — 2026-11-30

- 钉钉限流或获取凭据失败等明确可重试的结果需要回到待发队列，使用现有退避策略，最多 5 次发送尝试。发送结果不确定时保留人工核对状态。待办摘要每批最多领取 50 条，刷新领取排序时间，防止同一过期批次反复排到队首。卡片历史在数据库内按工单或事项类型分别取最近 10 条。
- 汽修招标个人通知受理后保留任务编号，已受理记录不再进入定时队列。上线前应用 202611300009 和 202611300010。新增历史索引和待发索引，个人通知结果接口的定时调用量降为零。

## 第二轮推送审查修复 — 2026-11-30

- 签字待确认沿用实际确认权限。经办人不具备该权限时，由本店管理员接收首次提醒及对应待办。待检验提醒与检验接口共用整单状态判定。
- 保险待发记录先使用 90 秒准备租约。校验后锁定发送账号和提交时间，只有这一步成功的工作进程可以调用钉钉。准备进程退出后可重新领取，发送结果不确定的记录保留供人工核对。
- 招标个人通知通过钉钉绑定账号取得内部用户及门店，并写入通知用量。用量新增工作只发生在发送时，签字经办人权限查询仅对待确认单据执行。继续使用已有字段，无额外数据库迁移。

## 混合派工调整与报表复核 — 2026-12-01

- 混合单在外包未开工、未交车时可通过「调整派工信息」更换承包方。删除最后一种执行方式的项目时清除对应安排。只剩外包时转为标准外包流程，并保留该外包批次的配件和进度。
- 经营分析按实际项目区分混合派工，每张单计一次。查询在现有 SQL 内读取 JSON，无额外数据库往返或迁移。详情页顶部和详情字段共用实际执行方式。360 px 浏览器测试使用与应用相同的全局样式，336 px 弹窗无横向溢出，内距 20 × 24 px，表单间距 16 px。独立预览若漏挂全局样式，浏览器默认 body 边距会干扰溢出测量。

## 混合派工配件与并发复查 — 2026-12-01

- 删除最后一个员工项目且转为纯外包前，先检查员工配件批次。待备料和已备齐但未出库的批次都阻止转换，仓库可先按原流程处理。已出库批次仍可从原操作记录追溯，外包配件继续留在当前工单。
- 现场看板查询补齐项目执行安排。同一外包申请只标记外包项目待料，并显示对应承包方。查询次数和数据库结构保持原样。
- 调整派工信息的弹窗记录打开时的工单版本。详情自动刷新到新版后，旧弹窗沿用表单错误提示并拦截提交。服务端继续用任务版本检查提交时才发生的并发修改。

- 公司管理员的委托开单入口、创建接口和纸质委托书录入提醒共用 `orderCreatorRoles`。调整开单角色时应同时验证仅具备该角色的账号和纸质单实际开单人的提醒。

- 混合派工审查时要从仓库页面的实际操作验证转纯外包：当前页面确认备料写入 preparedAt，直接在测试里调用 issue-parts 会绕过页面无法完成交接的问题。删除最后一个外包项目还需检查对应配件批次和删除通知收件人。

- 混合单的仓库详情可按已备齐批次确认出库，沿用备料时的领料人。已备齐批次可在混合单进入待检验或维修完成后交接，工单维修状态保持原样。删除最后一个外包项目须先完成出库，尚未备料的申请可按原入口改为无需配件。外包项目删除消息发送给原派工人。

## 生产汽修招标空页 — 2026-12-01

- DMS 核对生产招标表和参与时效视图已存在，但公告缓存、采集配置状态和项目变更记录最初均为 0。官网重新查到黄岛水务定点维修项目，报名截止北京时间 2026-12-02 15:30，检查 11 月 26 日起的 1,466 条官网公告后未发现该项目的后续变更或终止。通过 DMS 幂等补录这一条，并回填从官网已采集、截止距今不超过 60 天的 18 条公开历史记录。复核生产视图为未截止 1 条、近 60 天已截止 18 条，无投递记录，没有写入假的采集进度。
- 接着需要核对线上进程的 `REPAIR_TENDER_ENABLED`，以及生产根目录和运行版本各自的 `.env.production`。日常仅开启采集即可填充列表。SSH 有断开及连接超时，阿里云 CLI现有配置通过全局 ECS 入口认证签名失败。此次补录仅写现有招标缓存，未重启生产或变更业务系统。

- Windows 手动重启探针曾在 PowerShell 的 `pm2 jlist | ConvertFrom-Json` 处失败，后续唯一进程检查随即中断。改用现有本地 PM2 模块的 list API，只输出匹配进程的运行目录，避免控制台错误把含环境变量的整份进程 JSON 带出来。

## 待办提醒入口缺少企业 CorpId — 2026-12-01

- 当企业标识只配置在 DISPATCH_APP_URL 的 corpid 参数里时，催办摘要清空查询参数会连同企业标识一起删除。构造「打开我的事项」链接时先读取企业标识，再清理旧任务参数。已发送消息的链接在发送时就已固定。

## 生产启用前的未派工和超期旧单 — 2026-12-01

- 生产以北京时间 2026-12-01 为分界。优先按委托单进厂日期识别旧单，缺少该日期时按数据库建单时间。旧单可能在启用后才导入，只按数据库建单时间会漏掉这类记录。
- 派工列表、工作台待派工数量、维修工负荷和现场超期分类按同一分界处理。平台历史查询及按单号、车牌查原单照常可用。运行期开销为已有结果上的日期比较，不新增数据库往返、迁移或后台任务。

## 派工台维修工项目追踪 — 2026-12-01

- 已完工按北京时间月份和项目完工记录归集，沿用维修工本人完工清单的口径，包含历史维修轮次和整单仍在进行时已经完成的项目。下方工单按单去重，筛选时查历史负责人，避免改派后漏掉旧轮次。其余柱状色块反映当前项目状态。
- 本地浏览器 360 px 实测切换到 11 月，李富强有 2 个已完工项目，数据表筛选得到 1 张工单，图表绿色色块可见。面板内距 16 px，月份区间距 12 px，说明自然折成两行，无横向溢出。
- 展开派工台图表和筛选已完工时各多一次完工快照读取，沿用门店范围；普通派工列表及收起图表时不读取快照。无迁移或新增后台任务。

- 现场运营和派工台现共用同一块常显项目追踪面板。现场面板放在工单与用车栅格之外，否则桌面布局会挤进右侧附栏。现场选中后沿用派工台分页接口，仅当前页工单附匹配的项目名称，完工项目名称按历史轮次取。
- 浏览器实测现场运营在 1280 和 360 px、派工台在 360 px 均占满各自内容区。320 px 的两项目明细正常折行，无页面横向溢出。常显后进入任一页面会读取一次图表，切换月份或刷新会重读。现场工单列表仅在选择人员状态后读取。

- 超期和维修状态可同时成立，使用单独的红色柱，避免叠入项目总数。当前超期沿用现场看板的项目判定及启用前旧单排除规则，完工月份只影响已完工柱。两处筛选共用派工分页接口，未增加查询或后台任务。
- 360 px 实测六项图例自动换成两行，无横向溢出。现场运营和派工台的同一测试维修工均为 45 项超期、30 张去重工单，切换完工月份后超期数量保持一致。

- 项目追踪 Excel 只在点击导出时生成，沿用图表的角色、门店、完工月份和超期规则，包含全部维修工及其项目，范围不随当前点击的人员或色块变化。ExcelJS 在服务端生成，浏览器首屏不加载该依赖。汇总的在手和超期数量应与当前明细对齐，导出只保留图表归属人员的项目。
- 本地浏览器 360 px 下实际下载 11 月工作簿并重新读取，7 名维修工、70 条当前项目、65 条超期、2 条当月完工，与汇总一致。导出按钮换到下一行时，工具区间距 8 px、面板内距 16 px，无横向溢出。

- 项目追踪已改为全部按统计月份筛选。仍在手的项目按进厂月份归集，缺进厂日期用北京时间建单月份，显示实时状态与超期判断；已完工按实际完工月份归集。切换月份要同时更新已经选中的色块筛选，图表与 Excel 共用同一月度结果。360 px 实测 11 月选中超期得到 7 张工单，切到 12 月结果更新为 0，月份弹层关闭后无页面横向溢出。

## 多维修工回审与退回通知 — 2026-12-01

- 旧版「发送回审」会重开全单非外包项目；只修改通知收件人会留下未收到通知却必须补提的同事。新版表单按维修工选择回审范围，服务端仅重开所选人员项目，保留其他项目状态、检验结果及照片审批。旧调用未指定名单时沿用整单回审。
- 检验逐项退回按退回后实际负责的人去重，每人的通知仅含本次退回给他的项目。已提交的非回审项目仍可检验，若另行退回，再将该项目负责人纳入待处理范围。无需新增查询、迁移或定时任务。
- 事务级回归覆盖两人中仅一人回审或退回、同事原项目保留、同事无法提交此次回审及目标人重新提检。浏览器验证了 360 px 的回审选人入口，未提交测试工单或发送实际钉钉消息。
- 复查发现三个现有用例未覆盖的边界：局部回审中重新派发检验待定项目，新负责人可被保存却无法开工；旧单同时有无负责人项目及其他历史负责人时，弹窗可选的当前维修工在重开时会遇到 409；同事缺少个人提交时间戳时，局部回审保留了其待检验状态，但照片接口使用的个人已提交判断仍返回 false。
- 已修复上述三个边界。补齐旧项目负责人必须在恢复历史维修工名单之前完成。派发检验待定项目时同步纳入回审范围，撤销后离开回审或开始新维修轮次时清除范围。照片上传、删除与个人详情共享已提交判断；同车未被回审人员的编辑入口和内部维修无照片审批也遵守回审范围。回归覆盖新负责人开工并重新提检、旧单分别选两名师傅、未被回审师傅无法增删照片和申请豁免。
- 第二轮复查复现两条旁路：整单已完工后仅对甲回审，人工催办仍给甲、乙各排一条；甲回审期间，若乙唯一的待检验项目被转为待定，乙仍在人员名单中，个人工作台会生成一条没有可处理项目的回审待办。回归时须同时检查人工催办队列和个人待办，而不只看发送回审时的通知。
- 人工催办在局部回审中沿用已领取的检验人优先规则；没有已领取的检验时，只催仍有项目且尚未提交的回审师傅。回审期间个人仅剩待定项目时，个人状态显示待定，工作台与个人回审列表均不再将其算作待处理。原待定记录和整单回审状态继续保留。
- 继续复查：回审中将乙唯一待定项目安排给丙后，乙仍在 technicianIds，原 deferredItems 已移除。乙的回审待办重新出现，甲丙提交全部项目后整单仍停在回审。另需覆盖延迟投递：维修单回审、退回返工和人工催办的投递准备不会重新读取工单，任务已由收件人处理或转交后，旧消息仍可能发出。
- 修复待定项目重新派工后原负责人残留：只有原负责人已无活动或其他待定项目时才移出当前名单，并保留历史参与记录。回归覆盖甲、丙先后提交以及检验后整单完工。回审、退回和人工催办复用发送前的批次复核，每条消息每次复核按工单主键读取一次现状。工单无关通知不增加读取，也无需迁移。
- 深度复查发现三个实测边界：同一项目在同一维修轮次内两次退回，第一条消息仍可通过第二次退回时的投递复核；一条退回含两项，只改派其中一项会整条抑制，原负责人漏掉另一项；曾被退回的项目已通过检验，再只对该师傅发送回审时，旧 rejectedItemIds 仍会把新回审识别为返修，也会使旧退回通知重新满足发送条件。
- 已修复上述三个边界。新回审和退回在项目及队列快照中保存请求编号，复核时只保留匹配本次操作且仍由收件人处理的项目，并按当前项目重建消息摘要。旧消息缺少请求编号时按旧项目状态及可用的退回原因匹配，遇到已有新请求编号的项目直接失效。重新回审清理所选项目的旧退回标记，保留其他项目标记。沿用原有工单读取和 JSON 字段存储。
- 最新复查：dispatch_events 请求编号按工单和操作人去重，项目及通知仅比较请求编号，两名检验人复用编号时旧退回消息可通过新退回的复核。批次发送最后一次工单复核早于封批，封批仅检查通知租约和钉钉账号；本地模拟在封批期间完成提检，消息仍进入发送函数。
- 已修复复用请求编号与封批竞态。新消息和项目同时记录操作人及请求编号；旧消息仍按已有字段兼容。回审、退回和人工催办封批时按派工写入的顺序先锁委托单，再读取工单版本及订单状态，发生变化就留待重新校验。每批只增加一次按主键加锁和一次批量状态读取，锁不跨钉钉请求。封批提交后到钉钉受理之间仍是外部投递窗口。
- 消息正文复查：整单已完工后只给甲回审，再人工催办，实际钉钉正文仍列出甲、乙两人的项目。另在甲回审期间单独退回乙的待检项目时，乙此前积压的不带操作编号的旧回审消息仍通过投递复核：旧消息与项目的回审标识都为空，而项目上已有本次退回标识。
- 修复催办正文与旧回审误发。生成及投递复核共用项目范围：催维修工按当前负责人，催检验人只列待检验项目，催拒单处理按拒单反馈，外包按未处理项目。旧回审复核排除留有退回标记的项目。测试读取实际钉钉 Markdown 正文并验证旧回审被拦截、当前退回仍可投递。沿用原有工单读取，无额外查询。
- 本轮用真实状态转换复现两种人工催办问题：甲已提交并通过检验后，同单再次给甲回审，会让此前积压的人工催办重新满足投递条件；甲刚被催办后给乙追加回审项目，再催办会因甲的十分钟限频导致整次事务返回 429，乙也没有入队。覆盖时应分别检查催办所属的具体回审操作及每名收件人的限频结果。
- 人工催办按收件人批量查询十分钟限频，跳过已达限额的人，其余正常入队；全部受限时保留 429。投递限定在催办入队时的项目及回审／退回操作，已提交且重新开同一项目不会恢复旧催办。无快照的旧催办在遇到已有回审或退回编号的项目时停止投递。无迁移，限频每次只做一次查询。

- 项目追踪的已完工和超期分别用独立横条，均从零起算，其他在手状态继续堆叠。派工台默认收起且展开后才读统计，数据看板保持全宽常显。360 px 本地实测 11 月显示独立绿条和红条，点数据表中的 2 个完工项目筛到 1 单。月份弹层关闭后页面无横向溢出；弹层打开时仍可短暂横向溢出。
- 「超期」标签按工单实际预计完工时间显示，包括通过搜索打开的生产启用前旧单。派工筛选、项目追踪和现场统计继续排除启用前旧单，不增加数据库查询。360 px 本地验证派工卡片红色标签可换行，详情也显示，页面无横向溢出；生产日期分界由自动化用例验证。
- 超期改为和在手项目共用同一根横条，由项目明细扣除各状态中的超期重叠量，再以红色段显示，柱总长仍等于在手项目数。已完工独立显示。数据表与导出仍使用完整状态计数。360 px 实测 11 月红绿两条及图例换行，超期筛选可选，无页面横向溢出。

- 多人追加派工时，入队摘要须按收件人筛选。发送前应在原通知项目中逐项核对现负责人和状态，否则一项转交或完工会连带取消其他有效项目。新增项目与追加派工共用此复核，并在批量封批时核对委托单状态及派工版本。
- 混合派工须覆盖店内、外修项目均已检验通过但外包仍待完工的时间段。人工催办此时应转给原派工人，正文只列剩余外包项目，投递时按调度角色校验。

## 2026-12-02 生产检验提交被润丰预校验阻断

- A67931 当前轮次 9 项，合并首轮 8 项后写回校验共 17 项。validateLegacyRepairStrings 为每项拼接两条判断；现有模板 12 项长 3809，13 项长 4129，17 项长 5409。生产连接只读 SELECT 常量填充至 4000 字符成功，4001 字符复现 8016、0xE7、@statement。排查此错误时应计算合并快照的 SQL 长度。
- 07:22 提检、07:24 领取检验，07:40 附近没有成功 inspect 事件；08:25 转入回审。查询时唯一 synced 写回是此前的 8 项。修复方向为限制每批参数化 SQL 长度，保留原字段字节及字符集校验，并验证末批失败仍回滚检验。
- 已在本地修复。每批最多 12 项，17 项拆成 12+5，分别为 3809 和 1569 个字符。通过生产润丰连接以 17 项合成数据只读执行这两批 SQL，均成功。回归覆盖 12、13、17、200 项及末批抛错。12 项以内一次查询，200 项最多 17 次顺序查询。生产服务尚待发布。
- 已将上述单批容量从 12 项提高到 80 项：参数化派生表共用一套校验条件。注意 @statement 和驱动生成的 @params 声明分别受 4000 字符限制，回归同时检查两者。生产润丰只读合成数据实测 17 项、80 项单次均通过，第 80 项负责人超长触发业务错误 50000。整单 200 项最多三次查询，生产服务尚待发布。

## 审批通过后关闭自助取消 — 2026-12-02

- 新单审批通过直接进入「用车中」，旧单仍可能是已批准的「待出车」。取消入口和服务端状态校验都只允许申请人取消「待审批」单。历史单仍可确认出车，用车中继续按原流程还车。服务端沿用行锁校验，避免审批后由旧页面提交取消。无迁移及新增查询。
- `npm run check` 通过，1234 项通过、44 项按环境跳过。隔离 PostgreSQL 与 Chrome 用车集成通过，覆盖待审批显示取消、历史待出车和用车中拒绝取消，以及 360 像素长事由换行、内边距和横向溢出。未部署。

## 前台检验权限与整单完成通知 — 2026-12-02

- 前台业务员可在「检验任务」打开本店已签字单、领取并处理检验。API 总入口与派工动作层均须授权，前台原本已有本店工单附件读取权。原检验人继续负责自己标记的待定项目。普通派工权限沿用原角色限制。
- 提检收件人与检验操作权限分别判断。前台兼任顾问也不接收提检申请。提检广播、指定检验人、发送复核、批次封批与站内待检验触发器都使用该规则。新迁移 `202612020001_frontdesk_inspection_inbox.sql` 须随版本上线，旧消息保留。整单进入维修完成且已通过实际检验、没有未处理检验待定时，向当前本店有效前台角色生成一条完成消息。纯外包登记完工不发检验通知；同次请求重试不重复入队。标题显示派工号，链接沿用内部委托单 ID，前台登录后直接打开检验任务详情。
- 复用派工事务已有的本店人员读取，每次符合条件的完成事件只增加一次批量写入，沿用站内消息触发器和钉钉发送批次。没有增加名单同步 OpenAPI 请求或定时器。返工后的重新提检可能清除领取，回归须重新领取再检验。运行隔离集成时沿用本机数据库地址并清除开发 Runfeng、SQL Server 和钉钉配置。
- `npm run check` 通过（1235 项通过、44 项按环境跳过），隔离派工集成 52 项通过。Chrome 在 360 像素验证用实际通知链接直达派工号 A69321 的详情，长项目换行，卡片有间距且无横向溢出。未部署，未发送真实钉钉通知。

## 前台检验改为只读 — 2026-12-02

- 本节覆盖上节开放前台检验操作的规则。前台业务员可以浏览本店检验任务和详情，兼任顾问或管理员的账号也不能领取、交接、提交检验、发送回审或处理检验待定。检验页跳过只供编辑器使用的人员请求；普通前台仍可读取待定详情，写入继续由路由及业务权限限制。
- 提检申请继续排除前台。整单检验完成通知仍显示派工号并直达详情，沿用上节迁移，无新增迁移。Chrome 360 像素验证已完成详情的长项目换行和间距，复开待检详情没有检验选项或操作按钮。`npm run check` 通过（1236 项通过、44 项按环境跳过），隔离派工和浏览器集成 52 项通过。未部署。

## 检验完成推送直达详情页 — 2026-12-02

- 钉钉完成通知按钮改为「查看检验任务详情」，链接保留内部委托单 ID 并标记检验详情。前台从旧通知或站内消息打开无标记的派工链接也进入详情页。检验列表内点卡片仍使用原详情抽屉。通知入口使用控制器的详情模式，首屏不请求任务列表，点「返回检验任务列表」后才加载列表。
- `npm run check` 通过，隔离派工与 Chrome 集成 52 项通过。360 像素验证通知落在对应派工号详情、无抽屉和首屏列表请求、长项目换行及卡片间距，并检查返回列表实际加载、旧链接可用。检查浏览器产物前应先等最新构建结束。未部署。

## 前台检验改动复查 — 2026-12-02

- 检查完成推送时还要覆盖「本轮部分通过、部分待定 → 将待定项另开外包轮次 → 外包完工」。最后一轮的项目不含之前通过的项目，只检查当前轮次会漏发。
- 通知跳转须区分检验完成和普通派工。两者都带 dispatchOrder，兼任前台的调度员仍须从普通派工通知进入可操作的派工台。
- 收紧检验权限前须核对存量待定项目的原检验人。如果原检验人兼任前台，原人失去处理权限，其他人也会被仅限原检验人的规则拦住。

- 已修复以上三项。待定项目仅在当前负责人有前台角色时可由本店合格检验人接手。服务端在版本和人员锁内复核，保留原检验人、记录交接，后续处理及提醒按接手人判断。待定项目跨轮次外包完工时，如本轮没有已通过的检验，才按单号核对已关闭轮次的检验记录。钉钉及站内完成消息使用检验详情标记，兼任调度的前台打开普通派工链接仍能处理业务。
- 最终构建通过 npm run check（1236 项通过，44 项按环境跳过）。隔离 PostgreSQL 与 Chrome 共 53 项通过，覆盖接手后重试、禁止抢接、跨轮次外包完成入队、双角色两类链接，以及 360 像素待定原因换行和接手按钮布局。未部署。

- 复查管理员收到整单检验完成提醒时，要区分钉钉角色与应用记录。入队、发送复核和封批都检查应用数据库的前台角色，完成推送链路没有主动向钉钉校验该角色。登录和其他任务的角色同步可能更新记录，撤权已经过去多久无法证明同步已发生。站内消息在入队时创建，钉钉发送被拦截后也不会回收这条站内消息。核实单条消息应对照派工号、收件时间、渠道和发送状态。

## 角色通知与会话实时核验 — 2026-12-02

- 原站内消息触发器在采购、用车、调度和提检任务入队时即按本地角色发信，晚于此时拦截钉钉推送无法纠正站内收件人。迁移 `202612020002_live_role_notifications.sql` 把岗位群发移到名单解析后，给直接派工通知增加可恢复的站内消息校验队列。生产即使关闭钉钉推送也处理站内消息。
- 检验完成事件在工单事务中仅写一条门店群发任务，门店暂无本地前台记录也要写。后台每批读取一次完整钉钉名单（含分页），与门店已绑定且启用的账号取交集，一次写入收件记录。钉钉发送前每个实际发送批次重新核验。名单读取失败时延后重试，已经提交但响应不明确的推送沿用人工核对规则。
- 登录会话访问角色保护接口时重新读取本人钉钉资料，角色发生变化时才写回。验证站内消息要同时覆盖跨门店、新授予角色、查询失败后恢复以及站内消息生成后撤权。核对旧队列时注意同一员工可能已重新绑定钉钉账号。

- 上线前复查发现，Windows 发布会在旧进程仍运行时应用迁移，回滚也只恢复旧进程。站内消息触发器必须兼容旧连接未设置角色核验标记的情况。另已复现两条边界：成功名单查询超过 15 秒时，发送批次仍耗尽普通重试次数；旧版外包转内修的改派事件只记录变更后的模式，不能据此推断上一位收件人的岗位。

- 已修复复查问题。未上线的 `202612020002_live_role_notifications.sql` 改为只在新应用连接显式启用角色核验时切换触发器，旧进程继续走原触发器。批次以数据库租约作为发送边界，删除 15 秒应用层截断；角色查询失败和封批前延期退还本次发送次数。旧版改派通知从前一个有效事件读取原执行模式。
- 派工、采购和用车的名单解析与已入队推送分别运行。招标扫描一次生成固定群通知和员工待解析记录，固定群可先发送；员工岗位查询由独立 worker 重试，空队列不请求钉钉。上线验收应以模拟慢查询确认 16 秒成功仍可发送、名单失败仅暂停受影响的通知、发布和回滚窗口站内消息连续。

## 通知岗位查询缓存 — 2026-12-02

- 员工岗位很少变更，通知侧可在 5 分钟内共用成功读取的完整角色名单或个人资料。在生成站内消息后立即推送时，前台名单常见从两轮各两次通讯录调用降到冷缓存一轮两次，热缓存无需额外通讯录读取。缓存分钉钉令牌和请求实现，失败清除条目，到期失败时保留队列等待重试。通知撤权可见性因此以缓存窗口计，受岗位保护的操作仍用实时资料。
- 缓存只供通知查阅。会写回本地权限的名单同步仍须取得新个人资料，避免把热缓存中的旧角色写回。纯本人用车列表、取消和还车，以及只读启用车辆清单只验证会话及数据归属。管理员全量车辆、待审批范围和代还车依旧校验岗位。角色保护的并发 GET 可合并正在进行的查询，写入各自校验。

## 11 月未完成单精确搜索 — 2026-12-03

- 原启用日期规则优先使用进厂日期，本批名单使用北京时间建单时间和迁移时整单维修状态。已结算后重新回审的单仍属未完成，个人项目完工也不能代替整单完成。名单随迁移一次性生成，之后完工或重新回审不会改变入选结果。
- 检验、仓管、现场运营共用派工接口，派工台显式传入视图。「我的维修」沿用本人归属校验。派工列表、分页数量、项目追踪、导出及个人完工项目都在数据库读取阶段按同一名单过滤。名单按工单主键匹配，无新增请求或定时任务。启用发布须同时切换前后端。

- 10 月工单另用增量迁移按北京时间建单月份补入同一名单，覆盖整月所有维修状态。不要重跑 11 月筛选，否则会按最新维修状态改变历史名单。列表和搜索复用已有查询。

- 2026-12-04 生产一次性恢复 11 月建单、派工预计 12 月完工的 7 单：A67822、A67993、A68078、A68084、A68129、A68164、A68211，提交后复查均已移出隐藏名单。预计完工取维修工页面对应的 dispatch_tasks.data.dueAt，北京时间划分月份；工单预计交车字段不用于本次判断。

- 调度保存预计完工时间时，用增量迁移在同一事务内恢复 11 月建单、预计 12 月完工的派工，部署时也补上此前已改期的单。恢复后再次改期仍可见。无需列表额外查询或后台扫描。名单测试对混合大小写工单号显式指定排序规则，避免本机数据库的语言排序影响断言。

## 工单部门更正 — 2026-12-10

- 用户确认同步修改钉钉和润丰的部门，保留原派工号。原联系人更新事件只处理联系人、电话，不能用来同步部门。已同步单按派工号、内部单号、车牌、原部门校验润丰内外单，受现有真实写回开关及派工号白名单约束。若润丰已提交、钉钉提交未确认，用相同目标部门重试可以补齐。已开始拉取的创建事件不能重写。
- 仅检查修改部门相关操作，不新增列表查询。工作台控制器的 VM 测试需登记新引入的共享模块，否则会在加载阶段报 Unexpected import。
- 委托单详情的两个修改入口原先因联系人按钮单独设置高度而不齐。按钮组改用等宽网格并统一内边距，长文字换行时两侧随同一行增高。已在 578、360 和 256 像素视口核对。

## 2026-12-10 同车双档案排查

- 生产根目录旧版车辆查询只返回最新档案。按运行进程定位 .releases 下的版本后，A68392 的行驶证确认记录只有一个车牌，同 VIN 的两种车牌原文都能匹配。A68391 为润丰纸质单关联，不能据此判断钉钉开单成功。排查时分别核对 OCR、档案选择及建单来源。
- 用户指定仅删除钉钉 A68392。该单两端内部单号同为 87904，reid 不同，润丰来源标记为空，按来源标记查不到时仍须核对派工号和内部单号。仅在 PostgreSQL 事务内校验委托单主键、派工号、车牌、状态及关联信息后删除，提交前核对 A68391 仍在。

## 2026-12-11 工单详情补传维修照片

- 工作台、工单全览和检验任务开放本店当前轮次的维修照片补传。前台业务员原先在路由总鉴权就被拒绝，需单独放行照片 POST，再在服务内校验有效账号、门店、用途和维修状态。补传记录实际上传人。
- 工作台仅在可补传的工单详情加载一次派工详情，工单全览和检验任务复用已加载的数据。上传成功后刷新当前详情及照片计数，无迁移、轮询或部署操作。
- 前台账号在 Chrome 360 像素下从三个入口完成上传，核对长维修项目换行、卡片内距和区块间距。隔离派工回归 53 项通过。全量检查 1241 项通过、45 项按环境跳过，类型、构建与包体检查通过。
- 后续确认草稿和待派工无需上传，从待接单起可补传，维修完成后仍可补传。没有独立派工记录的历史已结算单按维修完成处理，照片归入原维修轮次。前后端共用资格判断，列表和后台任务无新增查询。
- 派工台和检验任务共用的维修任务详情直接使用同一补传规则。派工台沿用现有入口角色，补传沿用照片接口和上传后的详情刷新，无额外初始化查询。
- 照片的维修轮次用于归档，不能用来推断上传发生在维修中。照片说明显示上传人和北京时间。可用同轮次完工时间核实时标记「完工后补传」。在本地核对了 10:45:09 的原照片，360 像素下说明可换行，卡片间距 12 像素，无横向溢出。无迁移或新增查询。
- 复核发现整单模式按工单和轮次验照片，服务顾问补传的唯一照片可使维修工通过提检校验，本轮维修工也能删除顾问上传的照片。隔离派工套件替换上传人后复现，53 项通过。同轮回审会清除完工时间，重新完工会写新时间，以最新完工时间推断的补传标签会消失。该次仅记录复核发现。
- 修复时新增 `202612110001_repair_photo_supplement_stage.sql`。补传在工单锁内保存当时的维修状态，正常施工照片保留原提检规则。批量删除先全量锁定核对，发现他人补传时整批拒绝。历史回填利用上传时的流程事件及可识别岗位，证据不足的旧照片沿用原归类。写入和读取沿用现有 SQL 往返，历史回填只在迁移执行时运行。
- 已单独在本地开发库应用本次迁移，回填一条原照片为维修完成时补传。Chrome 360 像素复查原标签、换行和卡片间距。全量应用检查通过，含 53 项派工隔离测试的专项回归通过。生产待发布。
- 完整数据库回归 269 项通过、1 项失败。现场看板测试自建的临时 `work_orders` 表缺少查询需要的 `arrival_date` 列，失败表与查询均不在本次照片改动范围。
- 继续复核历史回填。隔离库执行原迁移可复现两类错分。维修工后来改为服务顾问时，其旧施工凭证会按现岗位改成补传。兼岗前台在未指派给自己的工单上传的旧补传，以及无执行方式字段的旧单上的顾问补传，会继续被认作提检照片。另实测加列到回填完成前 `files` 持有 ACCESS EXCLUSIVE 锁。本轮仅记录复核。
- 原迁移原样移至 `supabase/retired-migrations`，新环境通过 `002` 加列和 `003` 回填分别提交。历史回填只认上传前最近的有状态事件为同轮维修完成，缺证据保持未归类。已执行过旧迁移的本地库按旧迁移时间重判旧推断值，之后由上传接口保存的明确状态保留。DDL 和 DML 均设置 2 秒锁等待上限。
- 隔离测试验证回填事务不持有 `files` 排他锁，另一连接可同时读照片和插入上传记录。覆盖回审、不同轮次、记录缺失和修正旧推断，专项 54 项通过。全量应用检查通过，1241 项通过、46 项环境跳过。两项迁移仅应用到本地开发库，10:45:09 的照片有同轮完工事件支持，仍显示完工后补传。未部署生产。

## 2026-12-11 汽修招标误收医疗器械灭菌服务

- 公告 1580892062258343936 的备注含“使用专用密闭车辆”，项目概况另有器械“检查保养”。用官网详情复核，现行分类器将其归为维修服务。筛选时要区分运输工具和实际保养对象；跨段关键词同时出现会产生误报。本次仅定位原因。
- 已收紧服务分类，要求作业与车辆或汽车部件直接关联。官网详情复验该公告被排除，回归覆盖同句运输与器械维修、真实车辆维保、汽车配件安装及旧误报缓存重算。分类版本升至 5，首次升级沿用配置的历史窗口回查。升级扫描完成前暂停旧队列投递，之后发送时只取经当前版本确认的公告。日常扫描不增加采购平台请求。

## 2026-12-15 保险提醒增加公司管理员

- 保险到期前第 7 天和第 1 天通知车辆所属门店的有效公司管理员和前台业务员。只改钉钉名单会漏掉模拟模式入队和投递前岗位复核，三处现共用 vehicleManagerRoles。兼岗同一阶段只发一次。
- 本地隔离 PostgreSQL 用车流程及 4 项专项测试通过，覆盖两阶段收件人、兼岗去重、离岗抑制及同店名单复用。扫描频率不变，钉钉名单增加管理员岗位查询，投递量随新增收件人数增加。未部署。

## 2026-12-15 兼任前台保留检验资格

- 覆盖 12 月 2 日兼任前台一律只读的规则。服务顾问兼前台可以检验并接收提检和完成通知，管理员兼前台保留检验权限，提检仍要求服务顾问岗位。前台单岗只读。待定项目接手须同时核对负责人有前台岗位且无检验资格，列表提示与写入复核保持一致。
- 仅更新角色判断会导致站内消息漏发。发布需同时应用 202612150001_include_frontdesk_advisors_in_inspection_inbox.sql，替换触发函数，不补发历史消息，不增加查询或扫描。仅在隔离库验证，未部署。
- npm run check 通过，1246 项通过、46 项按环境跳过。隔离派工及 Chrome 53 项通过，360px 核对兼岗开始检验按钮、单岗只读、长项目换行和卡片间距。站内消息及催办使用独立 INBOX_TEST_ADMIN_URL 补跑 2 项通过。

## 2026-12-16 鲁B7D23D 车型灰显

- 润丰同一车牌有两种原文。带空格的「鲁 B7D23D」有 VIN 尾号 2036 和日产-帕拉丁（RCPLD），无空格的「鲁B7D23D」缺 VIN 和车型。选中空档案仍会锁定车型。复查时保留内部空格，并核对行驶证 VIN，不能合并不同原文的车型。
- 生产 A68490 是润丰关联的纸质单，不能据此推断钉钉开单时选择了哪个候选。仅只读查询，无生产变更。

## 2026-12-16 开单时更正润丰车辆档案

- 车型下方“更正润丰档案”对三个开单岗位使用相同权限。候选保留原始车牌和档案编号，完整档案优先。车型按 cxb 编码核对，VIN 更正由服务端重新识别有权限的行驶证并查重。不能用手工改过的 OCR 表单证明 VIN。档案核对和更正按 reid，禁止按同牌合并。
- 确认前 PostgreSQL 持久化原值、目标、凭证引用和操作人，确认限时限人且只可领取一次。润丰串行化事务内复核并读回，提交后再次读回。草稿删除会级联清理文件行，审计另存凭证对象位置。提交结果不确定时暂停表单保存，按编号核对，勿重放。发布说明见 docs/vehicle-archive-corrections.md。
- 生产仅读取字段、索引和鲁B7D23D 档案，连接曾超时，重试通过。reid 为 int，cx 为 varchar(100)，sbdm 为 char(20)。两次按编号和编码读取合计 953ms，规范化 VIN 查重单次 917ms，含本机网络耗时，不代表生产并发性能。日常查车无新增数据库往返。
- npm run check 1252 项通过、47 项环境跳过，类型、构建和包体通过。专项含本地 PostgreSQL 回滚验证共 7 项通过。Chrome 360/390px 模拟接口核对同牌排序、长单位换行、内距、车型选择、VIN 更正、二次确认和刷新。未实写润丰，未部署，迁移仅在隔离事务中验证。

### 行驶证扫描与润丰 VIN 冲突（2026-12-16）
- 同牌回填的 VIN 若走手输值保留弹窗，旧值可能遮住识别差异。仅对本次扫描原始车牌、VIN 未被替换的结果绑定照片，复用查车返回的 archives，不新增日常查询。车牌原文选择后须保留照片并限定该原文的档案。VIN 已属其他车牌时保留换牌冲突提示。
- 纠错预览重识别与首次 VIN 不同则停止。Chrome 模拟接口 360/390px 验证长单位换行、取消重开、确认后刷新和原手工流程。npm run check 1256 通过、47 跳过。未写生产、未部署。

- 手动“更正润丰车型”仅提交车型编码和档案校验信息，不带行驶证文件。VIN 纠错由扫描差异触发，勿在手动查车冲突提示中引导用户去车型弹窗改 VIN。Chrome 模拟接口已验证两个入口。

- 润丰已匹配但车型为空时，禁用搜索框会误导用户尝试输入。可编辑表单显示锁定提示和补录按钮，多车型待选时保留已有选项。Chrome 360/390px 模拟补录后确认提示消失，恢复车型展示。

- 修正上条触发范围：只有本次扫描查到档案且档案车型为空、没有候选车型才显示黄色补录提示。不可仅凭 found 和表单空值推断扫描来源。Chrome 同车先手输再扫描验证通过。

- 根据后续截图，扫描、开发模拟识别及当前表单手输查档命中空车型后统一使用黄色提示和蓝色补录按钮。选车牌及同车重新查询保留该状态，初始化、恢复旧草稿不自动显示。Chrome 模拟接口 360/559px 通过。

- DMS 迁移核对：Agent 网关要用新身份令牌和 databaseUuid。DMS 登记为正常不代表当前账号下存在对应 RDS 资源，批量同步需展开历史任务逐台核对。仅以网关实际枚举和 SELECT 1 验证的库为准，不得据测试库推断生产库已接入。

### 2026-12-17 开单交互
- 新建与切换导航都可能让未保存委托单被其他操作覆盖。只有保存成功才执行后续跳转，待创建纸质单不走电子草稿接口。默认部门、顾问同步更新比较基线，避免空单也触发提醒。刷新保护依赖 beforeunload，钉钉强退或系统回收不能保证触发。
- 签字校验不能一直显示提交时的错误快照。首次失败后由当前表单重算并按页面顺序显示，单独保留接口错误。空白电子单首屏优先拍证与输入车牌，单独识别放在折叠入口。
- npm run check 1260 通过、47 环境跳过。Chrome 360×667、390×800 模拟接口验证新建与切换、保存失败保留、成功新建、里程实时更新、军车及纸质入口。390 验证取消刷新，375 验证空车型补录流程。未部署。

### 2026-12-22 纸质单关联 A68584
- 润丰内账单头唯一，但“无号电动车”是三家单位共用的车牌占位值。legacyWorkOrderRepository 的车型左连接只解析车型名称，不筛选车辆，按车牌取前两行就会触发 409。仅档案 29730 与单头单位及车型同时一致，仍应核实实车 VIN。不要据此合并或删除其他单位档案。只读核对查询约 1.05 秒，未改生产。
- 修复时要同时处理 buildLegacyRefresh 的换牌校验。首次按派工号导入无唯一车辆档案时，使用单头车型并显式清空草稿 VIN。已关联润丰纸质单同牌刷新保留原 VIN，换牌无唯一档案仍拦截。派工单和客户校验不变。
- 纸质单及刷新专项含隔离 PostgreSQL 共 44 项通过。用 A68584 只读运行取数和首次导入字段校验（独立 SELECT，未执行关联事务），1 项维修、客户存在、VIN 为空。正常成功路径仍为 4 次查询，原先车辆冲突提前退出的路径会继续第 4 次客户查询。本机含连接耗时 5.06 秒，不代表生产服务耗时。未部署。

### 2026-12-22 GitHub SSH 连接
- github.com:22 两次在认证前断开，ssh.github.com:443 使用 HostKeyAlias=github.com 和 StrictHostKeyChecking=yes 可只读查询 origin/main。先用 git ls-remote 核实远端，不要凭通用权限报错重建密钥。

### 2026-12-22 润丰纸质单关联后续审查
- VIN 留空仍可能按同名车牌自动沿用其他车辆铭牌。唯一同名档案也未核对单位。模拟数据分别复现历史照片被选中及异单位 VIN 被采用，未核实生产错配。草稿换车还需检查军车标记、购车日期、行驶证和空客户地址。仅审查，未修复。

### 2026-12-22 纸质单导入与铭牌修复
- 润丰纸质单首次关联和刷新只信任车牌非空、唯一且单位编码非空一致的车辆档案。不能先按单位过滤再计数，否则多条同牌会误变唯一。无可信档案首次 VIN 置空，同牌刷新保留已有 VIN，换牌刷新仍拦截。空单位不查空编码客户，首次导入地址缺失清空。
- 关联润丰的纸质单无 VIN 时不自动沿用历史铭牌。其他单无 VIN 时仅常规省份车牌可按牌查找。保留手动拍照和有效 VIN 查询。草稿改关联时仅相同车牌及相同有效 VIN 保留军车标记、购车日期和行驶证；否则取消行驶证选中并把该单行驶证加入 replacedPhotoIds，保留原文件、其他照片与纸质委托书。
- 润丰查询不增加往返，铭牌查询内按主键判断来源，草稿身份未确认时新增一次按单读取行驶证 ID。隔离 PostgreSQL 专项 54 项通过，npm run check 1261 通过、47 环境跳过，构建和包体检查通过。未回填历史订单，未部署。

### 本地开发登录失败
- 开发库 127.0.0.1:54322 随 Colima 停止而下线，5173 和 8787 仍可运行。清理隔离测试容器时注意开发环境共用同一个 Colima。启动后已用服务顾问测试身份验证登录和待办数据。

### 委托开单识别按钮
- 车牌、VIN 输入框右侧直接显示识别入口，沿用示例图和拍照/相册标签。鼠标按下时避免输入框先失焦触发查档导致按钮被禁用。识别错误放回对应字段。移动 CSS 构建会将 padding-inline 展开为逻辑长属性。
- 360/390px Chrome 验证两个弹窗入口、17 位 VIN 输入及两行车牌错误间距。未调用真实相机或 OCR。npm run check 1261 通过、47 环境跳过。

### 开单选项位置
- 军车和行驶证选项移到百援门店单下方后，保留 !paperOnly 条件，防止纸质照片创建页多出选项。320px 行驶证选项换行需留间距。Chrome 320/360/390px 与军车、纸质切换验证通过，npm run check 1261 通过、47 跳过。

### 车辆管理按钮与保险 Excel 排查
- 320、479px 已核对导入与录入同排、刷新在标题右侧。Upload 的 wrapper 和 select 都需撑满按钮区域。npm run check 1261 通过，47 跳过。
- 模拟 xlsx 和内存仓库复现，终保日 2027.9.210 被截为 2027-09-21，新车以车型代品牌导致重复显示，空车型或 51 字车型可预览但确认报品牌错误。仅改界面，导入规则未修改。未写入车辆数据。

- 按保险明细截图模拟合并首行、11 列、10 辆车，预览和内存确认均通过。仅按新车牌匹配，库内仅有原车号时会新增并保留原记录。空付款单位会覆盖已有值。未导入实际数据库。

- 刷新车辆已从标题移至搜索栏右侧，复用 search-refresh-toolbar。移除原标题跨列定位，320 和 479px 同行显示正常。

### 保险 Excel 分类预览和确认
- 新车牌优先，原车号唯一匹配时按原 ID 换牌。新旧指向不同车辆、多行命中同车、跨店占用、无新牌匹配且原车号多个时标异常，整批不写。原表无品牌，新车用“未填写”满足非空约束，展示只显示车型。空保险明细保留原值，登记备注保留显示文本。日期需整段匹配，避免截断三位日数。
- 预览与确认共用计划，前端带 revision，确认在事务内按 ID 顺序批量锁定相关车牌重新计算。预览一次批量读，确认一次批量读代替逐车读。兼容旧接口无 revision 的普通更新和新增，换牌要求重新预览。
- npm run check 1263 通过、47 跳过。独立 PostgreSQL 与 Chrome 验证四类、异常禁用、长文本、有效提交、停用状态和空值保留、换牌及过期预览冲突。320/390px。使用模拟 xlsx，未导入实际文件或生产数据。

### 保险导入二次审查
- 模拟工作簿与内存仓库复现提前续保或旧表覆盖当前有效保险、部分工作表缺列静默跳过、新牌双号码被拼接、同一原车号跨新增与更新未提示。确认成功后刷新失败与导入失败提示混淆为代码审查发现。仅审查，未修复，未写业务数据。

### 保险导入补充审查
- 换牌后仅按当前牌查找，重新导旧牌或再次沿用最初原号可能新增默认启用记录。合成 xlsx 另复现隐藏行和隐藏备份表进入预览、公式使用旧缓存。待审批出车申请仍用旧牌快照为静态审查发现。保险单测 4 项通过，未写入业务库，未修复。

### 保险导入复查：编辑覆盖与 Excel 单元格
- 模拟 xlsx 与内存仓库复现导入后旧页面整车停用请求写回旧车牌与保期。全角和零宽字符可能重复建档，原车号错误值或隐藏格式被当作空白，明细区合并原车号导致一行换牌一行新增，换牌车型与旧品牌冲突未提示。仅审查，未写业务库。现有保险单测 4 项通过。

### 保险 Excel 三轮复查修复及回归
- 需先部署 202612250001_vehicle_insurance_import.sql。此前“兼容无 revision”已失效，所有提交必须带预览 revision，换牌车型变化还须 confirmedModels。整车编辑带 version，启停只传 active。旧客户端需刷新。
- 主保险列存最新一期，previous_policy / previous_end 存前一期。按北京时间切换，空档禁出车并保留前一期提醒。两期重叠时要允许仅修改车辆资料。车牌历史同时收集两期原车号、旧牌及可恢复的申请快照，连写多个旧牌要分别索引。历史缺失不能凭空恢复。
- 隐藏明细、公式缓存、错误值、隐藏显示值、合并明细及残缺表头都要阻断，避免按空值新增。导入已提交后刷新失败只重试读取。
- npm run check 1268 通过，47 跳过。另用独立 PostgreSQL 17 跑 test/vehicleTrips.integration.test.mjs，开启 VEHICLE_TRIP_UI_TEST=true 与 Chrome 验证分类、换牌车型确认、刷新失败、320/390px 换行。工作簿由测试合成。本地 54322 已单独应用该迁移并验证列表，未操作生产。

### 真实车险表只读核验
- 原表 Sheet1 第 3–12 行共 10 辆。旧版 HEAD 解析 10 条，新版误将全空尾行 H15:I15 合并标为异常。后续需区分空白排版和有数据的纵向合并，不能直接忽略合并区域中的空行。旧版仅用新牌匹配，原号可能连写两块旧牌。生产 SSH 在认证前断开，未获取线上档案，不能以本地数据代替。

### 车辆保险实表复核与空白合并行
- 全局代理下 SSH 可能认证前断开。本机 Wi-Fi 为 en0 时本次 SSH 单独使用 ProxyCommand=/usr/bin/nc -b en0 -w 15 %h %p 成功，未更改系统设置。生产只读核对 10 辆，表内字段一致，无旧牌重复档案。此结果不代表 DMS 新网关已验证。
- 合并标记延后到空行检查之后，先保留公式、错误和显示隐藏的原始值异常。原文件解析 10 条，空白 H15:I15 不再误报，纵向合并的非空行仍拦截。专项 10 项通过，全量 1269 通过、47 跳过。

### 钉钉锁屏预览测试
- SSH 在握手前断开时，已配置的 Alibaba Cloud Client 可通过云助手执行一次性命令。桌面客户端配置中的掩码不能直接作为 SDK 密钥。云助手显示 Success 仍需检查脚本输出。
- 本次在运行版本核对唯一启用账号和钉钉在职身份后，Markdown、Text、Link 各发一次，三条均经 getsendresult 确认。平台送达无法证明 iOS 锁屏展示正文，待本人反馈，不要自动重发。
- 用户要求第二轮后实测确认，iPhone 锁屏可显示 Text 正文。含网址的 Text 跳转体验尚未测试，不据此推断所有格式的预览效果。
- 纯文本带工单链接首次实测出现「未获取到钉钉企业 CorpId」。已核实运行环境仅在 DISPATCH_APP_URL 中提供 corpid。临时测试脚本也要先取 corpid 再清空 search，按 pendingReminders.mjs 处理。修正版校验 corpid 与 dispatchOrder 后单人补发，平台确认发送，手机跳转待验证。
- 同一用户的 iPhone 实测 ActionCard 锁屏不显示具体内容。现有反馈仅确认 Text 能显示正文，尚未确认修正后的 Text 链接及卡片按钮跳转结果。
- Text 短链单人测试：当前版本 dist 仅新增一个随机命名的 349 字节 HTML 跳转页，同域读取一次 22 ms，校验 corpid、工单参数后发送，平台确认。页面按设备时间于北京时间 2026-12-26 11:53 停止跳转，静态文件仍保留至版本清理。正式短链如需有效期须在服务端校验，不能靠前端时间限制访问。手机预览和点击待反馈。
- 用户反馈 Text 短链锁屏预览多出「你的好友：」，本次 text.content 直接以【锁屏测试】开头。尚未确认无链接 Text 是否也有前缀，不能归因于短链。
- 同一台 iPhone 的无链接 Text 对照测试仍显示「你的好友：」。实际发送正文没有该前缀，去掉链接无法消除前缀。

### 钉钉个人工作通知改用 Text 和短链接
- 先应用 `202612250002_notification_short_links.sql`，确保公网 `/t/<16位码>` 交给 Node，不能由 SPA 首页兜底。短链不授予工单权限，302 跳转保留 corpid。保留原应用地址配置，否则旧链接无法通过目标校验。群机器人仍使用 Markdown。
- 合批及发送前复核阶段只构造稳定的正文和目标。封批后才批量分配随机码，避免同一条消息被拆成多次推送。并发插入同一目标时 PostgreSQL 可能见到唯一冲突但当前快照读不到该行，只重查未取到的目标。短链接准备失败在调用钉钉之前，可重试。已提交但结果未知的通知仍不重发。
- npm run check 1273 通过、47 跳过，另跑隔离 PostgreSQL 17 和 HTTP 测试 93 项通过。单连接本机回环 100 次，短码写入 P95 0.63 ms，HTTP 302 含查询 P95 1.06 ms，不含目标页加载。发布验收应验证实际手机免登与目标页、同批只调用一次钉钉、跳转仅一次索引查询。未部署。

### Text 短链复查
- 临时 Vite 加模拟后端复现：/api/probe 返回 302，/t/ 加 16 位码返回 200 HTML 且无 Location。docs/deploy-ecs.md 的 Nginx 示例也仅代理 /api/。此前静态 .html 测试不能覆盖正式 302 路由。此次未检查线上代理，不推断生产已受影响。
- 构造 8 条含 180 字错误的待办，正文 1775 个字符，短链从下标 1734 开始。8 条招标样例共 645 个字符。超过接口建议长度，未确认平台会截断或拒收。封批后短码 SQL 等待也应有超时保护。仅复查，业务代码未变更。

### Text 短链复查修复
- 覆盖上文 /t/ 发布说明。正式短链改用 /api/t/，命中 Vite 和 Nginx 现有代理，在 API 鉴权前只做跳转，业务页面继续校验权限。Node 直连兼容旧 /t/ 路径。本地 Vite 复测 302、无效码 404。360px Chrome 模拟前台看到换行的公告列表，无水平溢出，普通员工按默认入口落地。初次模拟的 dashboard 缺 statusCounts，已补齐测试数据，招标入口在登录时直接选中，避免绕行工作台。
- 按含短链 500 字符限制压缩长行，保留完整入口。多条招标超限改用总数、前三条预览和受岗位控制的汽修招标列表。短链池按需最多 2 个连接，锁等待 750ms，SQL 2s，客户端查询 3s。隔离库锁表时读写可退出，未发生外发，解除后重试仅一次。
- npm run check 1276 通过、47 跳过，隔离 PostgreSQL 和短链专项 97 项通过。实际 API 路由及临时库在本地预热后 100 次，短码生成 P95 0.74ms，含查询的 302 P95 0.98ms。未部署、未发送真实通知。

### 仓管查看委托单
- 仓管原先单独绘制带边框的单列表格，四字字段名易折行。现与工作台共用 OrderDetailModal 和 OrderDetail，保留移动端滚动锁和无缩放动画。仓管只读分支保留接车时照片、打印和关闭，不接入工作台编辑或签字操作。
- 在配件申请抽屉上层验证 360px 和原标注窗口，各分区无水平溢出，关闭可返回原申请。npm run check 需允许测试监听本机回环端口，否则短链接测试会报 EPERM。

### 仓管配件申请详情
- 暂停本车历史用料时用 showVehiclePartsHistory 控制挂载，仅用 CSS 隐藏仍会请求车辆历史。申请与备料记录独立保留。
- 配件申请抽屉和委托单弹窗作为同级组件时均为 1000，重新挂载抽屉后可能遮住弹窗。将弹窗放在抽屉内部继承 Ant Design 层级，实测抽屉 1000、委托单和遮罩 1200、打印设置 1300。

### 仓管部分备齐后编辑
- 仓管 edit-parts 和维修工 record-parts 共用 preserveHandledParts。不能只放开按钮，校验输入时会剔除备料、出库与领料字段，必须从原申请恢复已处理项，删除最后一项待备料时重新汇总整批状态。整批已完成仍锁定。
- 360px 本地测试单验证机油只读、两项滤芯可编辑删除，可新增，已取消未保存。npm run check 1278 通过、47 跳过。
- 配件进度标签跟随名称，窄屏需给名称和标签整体换行空间。实测 360px 长名称下标签独占下一行，桌面名称与标签间距 8px。
- 车辆铭牌照片需在仓管详情直接展示，不能放进其他车辆信息折叠面板。360px 验证车牌、派工号和照片首屏可见。确认备料弹窗嵌套在抽屉内，逐组和全选分别验证 3 项及 6 项，未提交。

### 仓管配件申请主列表
- 待备料筛选在分页前包含部分备齐，两项数量不能相加。卡片保留各自进度。360px 和 586px 核对列表，19 份待备料内含 5 份部分备齐，单独筛选为 5 份。npm run check 1278 通过、47 跳过。
- 主页车架号与派工号使用同一组对齐的复制入口，360px 实测 17 位车架号保持单行。排序框 104px 时文字被截断，改为 128px，窄屏独占一行。
- 申请卡片批次和负责项目使用同一行高与统一底部留白。552px 同行，360px 分行，多项目换行后对齐项目名。
- 负责项目按实际渲染行数折叠。独立样例验证 360px 下 1、3、8 项分别占一行、两行和超过两行，仅最后一组显示展开按钮，展开 88px、收起 44px。
- 本机折叠测试单 WT-DUMMY-FOLD-01（鲁B折叠01），仓管下查看李富强 8 项、维修工乙 1 项。旧多人脚本还校验未参与此场景的检验员，当前本地角色不匹配，本次只校验参与账号，未改角色。
- 仓管申请卡不再展示负责项目，批次跟随申请人。维修项目按负责人分组，每组默认 3 项，同状态合并显示。360px 测试单验证 3 项切换到 8 项再收起，不影响另一人。

### 委托单详情删除维修照片
- 单独打开 RepairPhotoPanel 的删除开关会把施工凭证列为可选。委托单详情删除请求显式传 purpose=supplement，前后端都限定本轮本人补传，服务端按补传权限和上传时保存的阶段校验。原施工删除规则不变。删除最后一张可删照片后按可删数量退出多选，否则有他人照片时会卡在多选状态。
- 前台账号的 DELETE 曾被 apiRouter 提前拒绝，需同时放行集合路径的 POST 和 DELETE，再由仓储校验。隔离库 Chrome 360px 已验证换行、间距、取消单删、全选本人 4 张、确认删除、下载总数刷新和退出多选。npm run check 1278 通过，47 跳过。额外派工集成测试的仓管待备料计数预期 2、实际 1，未改该断言。

### 必拍角度与操作留痕
- 普通委托单的斜前、斜后 45° 必拍位只允许同角度替换。仅隐藏删除菜单仍可用混选删除或其他角度的 replaceFileId 隐藏必拍原图。服务端在工单锁内拦截，纸质单选填规则保留。已有缺图需补拍。
- 操作留痕曾直接展示迁移快照和文件编号，浏览器还会收到整份事件数据。在 rowToWorkOrder 返回前生成摘要，原审计行不变。Chrome 360px 独立组件验证了必拍与仪表盘菜单，操作记录长标题换行、边距和间距。测试拦截路径需限定站点根 /api/，否则会把 src/shared/api 下的脚本当作图片。npm run check 1280 通过、47 跳过。

### 返工后删除本人误传的维修补充照片
- 取代此前仅限本轮的补传删除规则。委托单与派工台均允许有补传权限的人跨轮次删除自己补传的照片。施工凭证仍按当前轮次和原权限校验，外包管理同时可选施工凭证与本人历史补传，SQL 中跨轮次条件必须同时核对上传人和补传标记。
- 360px Chrome 隔离库实测返工前后各一张本人补传，批量删除响应准确命中这两张，原提检照片保留。npm run check 1280 通过、47 跳过。派工集成 52 个子项中仅仓管待备料计数预期 2 实际 1 未通过。

### 配件清单空白区手动添加
- 空清单整块按钮与有配件时的标题行入口共用添加逻辑。原 .parts-selected .ant-btn 会把按钮压缩到 28px，空清单按钮单独设为整行。加号图标会进入可访问名称，按钮显式指定“手动添加”。
- Chrome 模拟弹窗含换行维修项目，360/608px 下实测按钮宽 304/552px、高 56px，内边距 12px，区块间距 20/24px。点左侧空白可新增并聚焦名称，继续添加及常用配件选择正常。未提交工单。
- 配件清单后续改为每个手动添加项下方放整行添加按钮，移除标题入口，空清单或末行是常用配件时保留末尾入口。中间插入时不能用数组位置作为 React 行键，否则原有输入框被复用，新行无法正确获得焦点。使用独立行标识，提交时仅取配件数据。Chrome 360/608px 含长项目换行，按钮实测宽 304/552px、高 56px、距上行 10px，验证中间插入、原值保留和常用配件追加。
- 用户随后明确只保留清单底部一个整行按钮。移除逐行展开和中间插入，连续新增后按钮仍位于最后一项下方。Chrome 360/608px 验证了两次手动追加、常用配件追加和名称聚焦。删除按钮的 44px 点击区与表格最后一列等宽，该列取消横向内边距，避免撑出 2–4px。
- 删除最后一项后继续停留在「填写配件」。移除删除时的模式切换以及提交时把空清单当成「无需配件」的逻辑。空清单可重新添加，需显式选择「无需配件」才能按该模式提交。Chrome 360/608px 验证删除后重新添加并聚焦名称。

### 仓管配件卡片和维修状态
- 「所需配件」用卡片标题包住全部申请。维修工的项目状态按完整分组统计，避免折叠时把前三项的状态误读为整组状态。混合状态在组头显示各状态数量，在项目行保留状态标签。Chrome 360/608px 使用 3 项待开工和 5 项维修中的样例验证折叠、展开、项目名称换行、卡片内边距及间距。
- 配件申请详情只保留「所需配件」外层卡片，各申请人用分隔线分区，移除了内层卡片边框和重复内边距。360/608px 验证长名称换行、分区间距和混合状态。示例单 WT-DUMMY-MIXED-01（鲁B混合01）仅创建在本机开发库，仓管入口可查到两份配件申请，李富强 3 项待开工、5 项维修中。
- 配件必填和清单照片必填校验用 useActionFeedback 浮层消息。长表单底部的内联提示可能滚出视口。360/608px Chrome 确认消息位于弹窗上方且在屏幕范围内，失败时不提交。

### 提交校验浮层
- 派工、项目编辑、检验、配件申请、待确认项目及委托资料的即时校验复用 useActionFeedback。仓管编辑配件和纸质单派工号校验移除重复内联文案。仍保留工单状态提示、上传失败与重试入口、字段旁的具体错误及服务端失败明细。
- 派工弹窗的旧测试查找内联 Alert，改为验证浮层调用和请求未发送。表单编辑时原有清空错误语句不能替换为空浮层。360/608px Chrome 验证配件与行驶证弹窗，npm run check 1281 通过、47 跳过。

### 仓管主列表按工单合并
- 配件列表在服务端先按原工单汇总，再筛选、排序和分页。客户端跨页合并会漏掉申请人和待备数量。列表只传摘要，详情保留逐申请人操作及待办的申请人深链。待备料包含部分备齐，备料完成要求全部有效申请完成，申请时间取最近一份。照片清单与配件明细分别计数。
- Chrome 360/596px 用「鲁B折叠01」实测两位申请人、一张卡和 4 项待备料，打开详情仍显示两份申请。完整检查 1282 通过、47 跳过，隔离派工集成 53 通过。
- 复查发现列表已按工单汇总，详情顶部仍读默认申请人的状态，底部人数包含无需配件的记录，已完成批次也只按默认申请人筛选。回归需覆盖一人备齐一人待备、一人无需配件及非默认申请人补料。
- 已修复上述三处差异。详情使用原始工单汇总，申请人参数仅影响展示顺序和操作定位。已完成批次按当前维修轮次、申请人和批次匹配，同一申请的出库优先于备料。Chrome 360/596px 模拟多人申请，验证状态、人数、非默认申请人历史、标题换行及卡片间距。
- 点击配件申请卡片时，控制器 loading 包含详情人员请求，曾在列表上方插入 160px 加载区加 12px 间距。列表只订阅 list.loading，已有卡片时不再插入占位。Chrome 点击鲁B折叠01逐帧测量，745/360px 下卡片位移从 172px 降至 0，含人员请求延迟 450ms。
- 我的维修概览隐藏委托单号回退行，保留派工号和分隔线。配件弹窗批次标签与选项间隔 12px。Chrome 测量需等弹窗缩放动画结束，否则 12px 会被读成 2.4px。360/625px 验证含长维修项目换行。
- 常用配件的选中样式原先依赖 disabled，改为 aria-pressed 表达选中，再点复用行删除逻辑，已备齐或出库仍锁定。Chrome 360/625px 验证前三组默认展开、小水泵添加和移除、按钮换行与 8px 间距。
- 配件弹窗项目过多会挤出配件清单。默认预览 3 项，标题显示总数，可原位展开。只移除修改本人需求的说明。Chrome 360/625px 验证 9 项展开收起、长文本换行及批次标签间隔 18px。
- 派工详情通用 h3 样式会让历次维修标题贴住折叠列表。该标题单独留 12px 下内边距，移到任务信息之前。Chrome 360/625px 验证原始记录展开无横向溢出，区块间距 16px。
- 手机端全屏维修抽屉滑入时，第一下触摸可能落在禁止滑动的遮罩上，整个手势无法转交正文。派工和我的维修全屏抽屉取消进出动画，保留背景锁定。Chrome 360/625px 模拟点击 40ms 后滑动，修复前正文位移 0，修复后 318/316px，接口延迟 270ms 时也能滚动。

### 委托单详情布局
- 摘要只展示一次车主、顾问和派工号，修改入口分别放在委托与进度、车辆与客户标题旁。手机底部不重复放关闭按钮。长派工号要让文字自身换行，避免把复制按钮推到单独一行。Chrome 360/520/625/1100px 检查了布局，模拟长车主名、派工号、多状态，验证修改部门弹窗和查看派工单跳转。完整检查 1286 通过，47 跳过。
- 部门修改入口已移至部门标签旁，使用紧凑按钮，避免撑高字段行。Chrome 477/360px 验证按钮可打开弹窗及长部门名换行。
- 联系人按钮默认 border:0，悬停时组件恢复 1px 边框使宽度从 138px 跳至 140px。常态预留透明边框并扣除对应内边距。Chrome 477px 逐帧验证两个编辑按钮及图标、文字移入移出均无位移。
- 归档筛选区在窄屏要为跟进、日期快捷项、排序和百援筛选预留宽度，重置放在结果摘要避免挤动工具栏。Chrome 320/360/477/511px 测试日期、百援复选、筛选抽屉与换行。
- 手机快捷入口改为图标在上、文字在下，隐藏重复标题但保留区域名称。Chrome 320/360/450px 五项同排，高度 82px，最小点击区 56×64px，派工台跳转正常。
- 待办概览取消只展示前四项的限制，按权限等分一行。小于 400px 时显示待签字，保留完整可访问名称。Chrome 320/450/1024/1280px 验证五项同排及审批抽屉。
- 根据反馈撤回单行数字方案，恢复独立彩色图标卡片、完整名称、单位及前四项预览。450px 两列高度 190px，Chrome 验证展开收起及审批入口。
- 待办概览取消维修中和展开收起，仅调整概览数据源，派工台仍保留维修中。Chrome 320/474/1280px 验证管理员四项及审批入口。
- 2026-12-31 部署在 photoApprovalOverview.test.mjs 失败。删除展开状态后按第 3 个 useState 注入的出车审批数失效。改为模拟出车待审批接口并执行加载后重新渲染，保留 2+3=5 断言，并检查顾问不发起出车审批请求。仅测试改动，无线上开销。本地 npm run check 1286 通过、47 跳过。
