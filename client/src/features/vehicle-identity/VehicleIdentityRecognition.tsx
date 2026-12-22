import { ArchiveSummary } from './VehicleCorrection';
import { VehicleScanIllustration } from "./VehicleScanIllustration";
import { ScanLine } from "lucide-react";
import { useState } from "react";
import { Alert, Button, Input, Modal, Spin } from "antd";
import { VehicleHistoryLookupResult, VehicleLookupInput } from "../../../../shared/types";
import { ImageSourcePicker } from "../../shared/ui/ImageSourcePicker";
import { IdentifierKind, IdentifierRecognitionState } from "./useVehicleIdentityRecognition";
import { VehicleReferenceAutocomplete } from "./VehicleReferenceAutocomplete";

type Props = {
  disabled?: boolean;
  history?: VehicleHistoryLookupResult;
  historyLoading: boolean;
  historyError: string;
  onConfirmPlate: (plate: string) => void;
  onRetry: () => void;
  onManualLicenseLookup: (input: VehicleLookupInput) => Promise<void>;
};

const plateChoiceTitle = "请选择润丰档案中的车牌原文";

export function VehicleIdentityRecognition({ disabled, history, historyLoading, historyError, onConfirmPlate, onRetry, onManualLicenseLookup }: Props) {
  const [dismissedChoices, setDismissedChoices] = useState<string[]>();
  const choices = history?.plateChoices;
  const rows=history?.archives || [];
  const score=(plate:string)=>rows.some(row=>row.plate===plate && row.modelLegacyCode && row.vin)?1:0;
  const plateChoiceError = history?.status === "conflict" && history.message !== plateChoiceTitle ? history.message : undefined;
  const [testLicense, setTestLicense] = useState<VehicleLookupInput>({ plate: "", vin: "", model: "", owner: "" });

  async function submitTestLicense() {
    await onManualLicenseLookup(testLicense);
  }

  return (
    <div className="vehicle-identity-section">
      {import.meta.env.DEV ? (
        <details className="vehicle-test-tools">
          <summary>开发测试工具</summary>
        <div className="vehicle-test-license">
          <strong>DEV 行驶证匹配测试</strong>
          <span>模拟行驶证 OCR 返回，不上传图片、不创建 OCR 记录。</span>
          <div className="vehicle-test-license-fields">
            <Input aria-label="测试行驶证车牌号码" disabled={disabled || historyLoading} placeholder="车牌号码" value={testLicense.plate} onChange={(event) => setTestLicense((current) => ({ ...current, plate: event.target.value }))} />
            <Input aria-label="测试行驶证VIN" disabled={disabled || historyLoading} placeholder="VIN/底盘号" value={testLicense.vin} onChange={(event) => setTestLicense((current) => ({ ...current, vin: event.target.value }))} />
            <VehicleReferenceAutocomplete
              kind="model"
              ariaLabel="测试行驶证车型"
              disabled={disabled || historyLoading}
              placeholder="车型，例如大众"
              value={testLicense.model || ""}
              code=""
              onChange={(value) => setTestLicense((current) => ({ ...current, model: value }))}
              onClear={() => setTestLicense((current) => ({ ...current, model: "" }))}
              onSelect={(candidate) => setTestLicense((current) => ({ ...current, model: candidate.value }))}
            />
            <VehicleReferenceAutocomplete
              kind="organization"
              ariaLabel="测试行驶证所有人"
              disabled={disabled || historyLoading}
              placeholder="所有人/所属单位，例如水务公司"
              value={testLicense.owner || ""}
              code=""
              onChange={(value) => setTestLicense((current) => ({ ...current, owner: value }))}
              onClear={() => setTestLicense((current) => ({ ...current, owner: "" }))}
              onSelect={(candidate) => setTestLicense((current) => ({ ...current, owner: candidate.value }))}
            />
          </div>
          <Button
            disabled={disabled || historyLoading || (!testLicense.plate?.trim() && !testLicense.vin?.trim())}
            loading={historyLoading}
            onClick={() => void submitTestLicense()}
          >
            模拟识别并匹配
          </Button>
        </div>
        </details>
      ) : null}
      {historyLoading ? <div className="vehicle-history-loading"><Spin size="small" />正在查询公司系统车辆档案…</div> : null}
      {choices?.length ? (
        <>
          <Modal title={plateChoiceTitle} open={dismissedChoices !== choices}
            centered footer={null} onCancel={() => setDismissedChoices(choices)}>
            {plateChoiceError ? <Alert showIcon type="error" title={plateChoiceError} style={{ marginBottom: 12 }} /> : null}
            <div aria-label="润丰车牌候选" className="archive-choices">
              {[...choices].sort((a,b)=>score(b)-score(a)).map(plate => rows.some(row=>row.plate===plate) ? (
                <button type="button" className="archive-choice" key={plate} disabled={disabled || historyLoading}
                  onClick={()=>onConfirmPlate(plate)}>
                  {rows.filter(row=>row.plate===plate).map(row=><ArchiveSummary key={row.id} record={row}/>)}
                </button>
              ) : (
                <Button key={plate} disabled={disabled || historyLoading} style={{ whiteSpace: "pre", margin: 4 }}
                  onClick={() => onConfirmPlate(plate)}>{plate}</Button>
              ))}
            </div>
          </Modal>
          {dismissedChoices === choices && <div style={{ display: "grid", gap: 12 }}>
            {plateChoiceError ? <Alert showIcon type="error" title={plateChoiceError} /> : null}
            <Button disabled={disabled} onClick={() => setDismissedChoices(undefined)}>选择润丰车牌</Button>
            {plateChoiceError ? <Button disabled={disabled || historyLoading} onClick={onRetry}>重新查询</Button> : null}
          </div>}
        </>
      ) : history ? (
        <Alert
          showIcon
          type={history.status === "conflict" ? "error" : history.found ? "success" : "info"}
          title={history.message}
          action={history.found && history.vehicle && ((!history.models?.length && (!history.vehicle.model || !history.vehicle.modelLegacyCode))
            || (!(history.organizations?.length) && (!history.vehicle.organization?.name || !history.vehicle.organization.code)))
            ? <Button disabled={disabled} onClick={onRetry}>重新查询</Button> : undefined}
          description={history.status === "conflict"
            ? <Button disabled={disabled || historyLoading} onClick={onRetry} style={{ marginTop: 8 }}>重新查询</Button>
            : history.vehicle
            ? `车型：${(history.models?.length ?? 0) > 1 ? `${history.models?.length} 个可选车型` : history.vehicle.model || "-"}；所属单位：${(history.organizations?.length ?? 0) > 1 ? `${history.organizations?.length} 个可选单位` : history.vehicle.organization?.name || "-"}；VIN：${history.vehicle.vin || "-"}`
            : undefined}
        />
      ) : null}
      {historyError ? <Alert showIcon type="warning" title="请重新核对车辆档案" description={historyError} action={<Button disabled={disabled} onClick={onRetry}>重新查询</Button>} /> : null}
    </div>
  );
}

export function IdentifierScanner({ kind, disabled, state, onScan }: {
  kind: IdentifierKind;
  disabled: boolean;
  state: IdentifierRecognitionState;
  onScan: (kind: IdentifierKind, file: File) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const title = kind === "plate" ? "识别车牌号" : "识别 VIN 码";
  return (
    <>
      <Button type="primary" ghost icon={<ScanLine size={18} />} aria-label={title}
        disabled={disabled} loading={state.status === "识别中"}
        onMouseDown={event => event.preventDefault()} onClick={() => setOpen(true)}>
        识别
      </Button>
      <Modal open={open} title={title} footer={null} centered width={380} onCancel={() => setOpen(false)}>
        <div className="identifier-scanner">
          <span>{kind === "plate" ? "请将完整车牌置于画面中央" : "请对准车架上的 17 位识别码"}</span>
          <ImageSourcePicker
            disabled={disabled}
            label={title}
            cameraArtwork={<VehicleScanIllustration kind={kind} />}
            primaryActionLabel="拍照识别"
            galleryActionLabel="相册选择"
            onSelect={file => {
              setOpen(false);
              return onScan(kind, file);
            }}
          />
        </div>
      </Modal>
    </>
  );
}
