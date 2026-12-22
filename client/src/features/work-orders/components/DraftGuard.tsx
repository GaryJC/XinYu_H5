import { Button, Modal } from "antd";
import { useEffect, useState } from "react";
import type { WorkbenchController } from "../../workbench/useWorkbenchController";

export function useDraftGuard(controller: WorkbenchController) {
  const { currentUser, activeNav, hasUnsavedChanges, selectedOrder, startNewOrder, actionLoading } = controller;
  const [destination, setDestination] = useState<string>();
  const [saving, setSaving] = useState(false);
  const editing = activeNav === "委托开单";
  const uploading = !!controller.preRepairPhotos.uploading || controller.paperPhotos.uploading ||
    controller.licenseHistory.busy || controller.ocrState.vehicleLicense.status === "识别中" ||
    Object.values(controller.identifierRecognition).some(item => item.status === "识别中");
  const guard = editing && (hasUnsavedChanges || uploading);
  useEffect(() => setDestination(undefined), [currentUser?.id, activeNav]);
  useEffect(() => {
    if (!guard) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [guard]);

  function proceed(target: string, discard = false) {
    setDestination(undefined);
    if (target === "新建委托") {
      startNewOrder();
      window.scrollTo(0, 0);
    } else {
      if (discard) {
        if (selectedOrder) controller.selectOrder(selectedOrder);
        else startNewOrder();
      }
      controller.setActiveNav(target);
    }
  }
  function request(target: string) {
    if (editing && (actionLoading || saving)) return;
    if (guard && target !== activeNav) setDestination(target);
    else proceed(target);
  }
  async function save() {
    if (!destination || saving || uploading) return;
    setSaving(true);
    try {
      if (await controller.saveDraft()) proceed(destination);
      else setDestination(undefined);
    } finally {
      setSaving(false);
    }
  }
  const creating = destination === "新建委托";
  const pendingPaper = controller.draft.paperOrder?.mode === "pending";
  const cancel = () => setDestination(undefined);
  const dialog = <Modal open={!!destination} centered title={uploading ? "照片处理中" : "委托单有未保存的修改"}
    onCancel={cancel} closable={!saving} keyboard={!saving} mask={{closable:false}} footer={null}>
    <p style={{margin:"12px 0 20px",lineHeight:1.65}}>
      {uploading ? "请等待照片处理完成后再操作。" : pendingPaper ? "请返回开单页创建纸质委托书，或放弃本次修改。"
        : selectedOrder?.status === "待客户签字" ? "保存后原签字链接将失效，需要重新发送。" :
        creating ? "要先保存这张委托单，再新建一张吗？" : "要先保存这张委托单，再前往" + destination + "吗？"}
    </p>
    <div style={{display:"grid", gap:10}}>
      {!uploading && !pendingPaper && <Button type="primary" size="large" loading={saving} onClick={save}>{creating ? "保存并新建" : "保存并离开"}</Button>}
      <Button size="large" disabled={saving} onClick={cancel}>继续编辑</Button>
      {!uploading && <Button type="text" danger size="large" disabled={saving} onClick={()=>destination && proceed(destination,true)}>{creating ? "放弃修改并新建" : "放弃修改并离开"}</Button>}
    </div>
  </Modal>;
  return { dialog, request };
}
