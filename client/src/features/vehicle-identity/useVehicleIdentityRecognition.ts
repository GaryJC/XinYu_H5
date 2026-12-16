import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from "react";
import {
  VehicleHistoryLookupResult,
  VehicleLicenseOcrResult,
  VehicleLookupInput,
  VehicleReferenceCandidate,
  WorkOrderDraft
} from "../../../../shared/types";
import { workOrderApi } from "../work-orders/api/workOrderApi";
import { prepareOcrImage } from "../../shared/images/prepareOcrImage";

export type IdentifierKind = "plate" | "vin";
export type IdentifierRecognitionState = {
  status: "未识别" | "识别中" | "已识别" | "识别失败";
  value: string;
  error?: string;
};

const initialRecognitionState: Record<IdentifierKind, IdentifierRecognitionState> = {
  plate: { status: "未识别", value: "" },
  vin: { status: "未识别", value: "" }
};

type LookupOptions = { organization?: string; model?: string; fileId?: string; corrected?: boolean; activeLookup?: boolean };

type LookupHistory = VehicleHistoryLookupResult & { activeLookup?: boolean; missingArchiveModel?: boolean; vinMismatch?: { fileId: string; vin: string } };

function checkLicenseVin(history: VehicleHistoryLookupResult, input: VehicleLookupInput, fileId?: string): LookupHistory {
  if (!fileId || !input.plate || !input.vin || !history.archives?.length) return history;
  if (history.plateChoices?.length && !input.confirmedPlate) return history;
  // A VIN registered under a different plate requires resolving the plate conflict first.
  if (history.conflicts?.some(item => item.identifier === "vin")) return history;
  const plateKey = (value: string) => normalizeIdentifier(value).replace(/[·•.－—–]/g, "");
  const plate = plateKey(input.plate);
  const archives = history.archives.filter(row => input.confirmedPlate
    ? row.plate === input.confirmedPlate : plateKey(row.plate) === plate);
  const vin = input.vin;
  if (!archives.some(row => normalizeIdentifier(row.vin)) || archives.some(row => normalizeIdentifier(row.vin) === vin)) return history;
  return {
    ...history, archives, found: false, status: "conflict", plateChoices: undefined,
    message: "行驶证与润丰档案的车架号不一致，请核对原件后更正档案或重新扫描。",
    vinMismatch: { fileId, vin }
  };
}

type Options = {
  draft: WorkOrderDraft;
  setDraft: Dispatch<SetStateAction<WorkOrderDraft>>;
};

export function useVehicleIdentityRecognition({ draft, setDraft }: Options) {
  const vehicleRef = useRef(draft.vehicle);
  vehicleRef.current = draft.vehicle;
  const [identifierRecognition, setIdentifierRecognition] = useState(initialRecognitionState);
  const [vehicleHistory, setVehicleHistory] = useState<LookupHistory>();
  const [vehicleHistoryLoading, setVehicleHistoryLoading] = useState(false);
  const [vehicleHistoryError, setVehicleHistoryError] = useState("");

  const pendingPlateChoice = useRef<{ input: VehicleLookupInput; options: LookupOptions } | undefined>(undefined);
  const generation = useRef(0);
  useEffect(() => () => { generation.current += 1; }, []);

  function beginRequest() {
    const current = ++generation.current;
    setVehicleHistoryLoading(false);
    setIdentifierRecognition(previous => ({
      plate: previous.plate.status === "识别中" ? initialRecognitionState.plate : previous.plate,
      vin: previous.vin.status === "识别中" ? initialRecognitionState.vin : previous.vin
    }));
    return current;
  }

  function resetVehicleIdentityRecognition() {
    generation.current += 1;
    pendingPlateChoice.current = undefined;
    setIdentifierRecognition(initialRecognitionState);
    setVehicleHistory(undefined);
    setVehicleHistoryLoading(false);
    setVehicleHistoryError("");
  }

  async function scanVehicleIdentifier(kind: IdentifierKind, file: File) {
    const current = beginRequest();
    setIdentifierRecognition((current) => ({
      ...current,
      [kind]: { status: "识别中", value: "" }
    }));
    setVehicleHistoryError("");

    let value: string;
    try {
      const { imageBase64 } = await prepareOcrImage(file);
      if (current !== generation.current) return;
      const result = kind === "plate"
        ? await workOrderApi.recognizeLicensePlate(imageBase64)
        : await workOrderApi.recognizeVin(imageBase64);
      if (current !== generation.current) return;
      value = kind === "plate" ? result.value.trim().toUpperCase() : normalizeIdentifier(result.value);
      setIdentifierRecognition((current) => ({
        ...current,
        [kind]: { status: "已识别", value }
      }));
      setDraft((current) => ({
        ...current,
        vehicle: { ...current.vehicle, [kind]: value }
      }));
    } catch (error) {
      if (current !== generation.current) return;
      setIdentifierRecognition((current) => ({
        ...current,
        [kind]: {
          status: "识别失败",
          value: "",
          error: error instanceof Error ? error.message : `${kind === "plate" ? "车牌" : "VIN"}识别失败`
        }
      }));
      return;
    }

    await runVehicleLookup({ plate: vehicleRef.current.plate, vin: vehicleRef.current.vin, [kind]: value }, current, { activeLookup: !!value });
  }

  async function lookupDraftVehicle({ plate, vin }: VehicleLookupInput, savedOrganizationCode?: string, savedModelCode?: string) {
    if (!plate?.trim() && !vin?.trim()) {
      resetVehicleIdentityRecognition();
      return;
    }
    await runVehicleLookup({ plate, vin }, beginRequest(), { organization: savedOrganizationCode, model: savedModelCode });
  }

  async function lookupVehicleLicense(result: VehicleLicenseOcrResult, fileId?: string) {
    const current = beginRequest();
    const plate = (result.plate || vehicleRef.current.plate).trim().toUpperCase();
    const vin = normalizeIdentifier(result.vin || vehicleRef.current.vin);
    setIdentifierRecognition((current) => ({
      plate: plate ? { status: "已识别", value: plate } : current.plate,
      vin: vin ? { status: "已识别", value: vin } : current.vin
    }));
    await runVehicleLookup({ plate, vin, model: result.model, owner: result.owner }, current, {
      activeLookup: !!(result.plate?.trim() || result.vin?.trim()),
      fileId: result.plate && result.vin ? fileId : undefined
    });
  }

  async function lookupVehicleLicenseForDevelopment(input: VehicleLookupInput) {
    const current = beginRequest();
    const plate = (input.plate || vehicleRef.current.plate).trim().toUpperCase();
    const vin = normalizeIdentifier(input.vin || vehicleRef.current.vin);
    setIdentifierRecognition((current) => ({
      plate: plate ? { status: "已识别", value: plate } : current.plate,
      vin: vin ? { status: "已识别", value: vin } : current.vin
    }));
    setDraft((current) => ({
      ...current,
      vehicle: {
        ...current.vehicle,
        plate: plate || current.vehicle.plate,
        vin: vin || current.vehicle.vin,
        model: input.model?.trim() || current.vehicle.model,
        modelLegacyCode: input.model?.trim() ? "" : current.vehicle.modelLegacyCode
      },
      customer: input.owner?.trim()
        ? {
            ...current.customer,
            name: input.owner.trim(),
            legacyCode: ""
          }
        : current.customer
    }));
    await runVehicleLookup({ plate, vin, model: input.model, owner: input.owner }, current, {
      activeLookup: !!(input.plate?.trim() || input.vin?.trim())
    });
  }

  function selectVehicleReference(kind: "model" | "organization", candidate: VehicleReferenceCandidate) {
    setDraft((current) => applyReferenceCandidate(current, kind, candidate));
    setVehicleHistory((current) => {
      if (!current?.references?.[kind]) return current;
      return {
        ...current,
        references: {
          ...current.references,
          [kind]: {
            ...current.references[kind],
            status: "matched",
            selected: candidate
          }
        }
      };
    });
  }

  async function runVehicleLookup(input: VehicleLookupInput, current: number, options: LookupOptions = {}) {
    const { organization, model, corrected, fileId } = options;
    setVehicleHistory(undefined);
    setVehicleHistoryError("");
    setVehicleHistoryLoading(true);
    try {
      const history = checkLicenseVin(await workOrderApi.lookupVehicle(input), input, fileId);
      if (current !== generation.current) return;
      pendingPlateChoice.current = history.plateChoices?.length ? { input, options } : undefined;
      if (corrected && history.status==='new') throw new Error('未能重新匹配已更正的档案，请重新查询');
      const missingModel = history.status === "found" && history.found && history.vehicle
        && !history.vehicle.model?.trim() && !history.models?.some(item => item.name?.trim());
      setVehicleHistory({
        ...history,
        ...(options.activeLookup && { activeLookup: true, missingArchiveModel: !!missingModel }),
        ...(corrected && history.found && { message: '润丰档案已更新。' + history.message })
      });
      if (history.status !== "conflict") setDraft((current) => applyVehicleLookup(current, history, organization, model));
    } catch (error) {
      if (current === generation.current) setVehicleHistoryError(error instanceof Error ? error.message : "公司系统车辆查询失败");
    } finally {
      if (current === generation.current) setVehicleHistoryLoading(false);
    }
  }

  return {
    identifierRecognition,
    vehicleHistory,
    vehicleHistoryLoading,
    vehicleHistoryError,
    resetVehicleIdentityRecognition,
    scanVehicleIdentifier,
    lookupDraftVehicle,
    lookupEnteredVehicle() {
      const { plate, vin } = vehicleRef.current;
      if (!plate.trim() && !vin.trim()) return resetVehicleIdentityRecognition();
      return runVehicleLookup({ plate, vin }, beginRequest(), { activeLookup: true });
    },
    retryVehicleLookup() {
      const { plate, vin } = vehicleRef.current;
      return runVehicleLookup({ plate, vin }, beginRequest(), { activeLookup: vehicleHistory?.activeLookup });
    },
    invalidateVehicleCorrection(reason: string) {
      resetVehicleIdentityRecognition();
      setVehicleHistoryError(reason);
    },
    refreshCorrectedVehicle(input: VehicleLookupInput, organization?: string, model?: string) {
      setDraft(current=>({...current,vehicle:{...current.vehicle,plate:input.plate!,vin:input.vin!}}));
      return runVehicleLookup(input, beginRequest(), { organization, model, corrected: true, activeLookup: !!vehicleHistory?.vinMismatch });
    },
    confirmPlateChoice(plate: string) {
      const pending = pendingPlateChoice.current;
      if (pending && vehicleHistory?.plateChoices?.includes(plate)) {
        void runVehicleLookup({ ...pending.input, confirmedPlate: plate }, beginRequest(), pending.options);
      }
    },
    lookupVehicleLicense,
    lookupVehicleLicenseForDevelopment,
    selectVehicleReference
  };
}

export function applyVehicleLookup(draft: WorkOrderDraft, history: VehicleHistoryLookupResult, savedOrganizationCode?: string, savedModelCode?: string) {
  if (history.found && history.vehicle) {
    const organization = (history.organizations?.length ?? 0) > 1
      ? history.organizations?.find(item => item.code === savedOrganizationCode)
      : history.vehicle.organization;
    const organizationName = organization?.name?.trim() || "";
    const model = (history.models?.length ?? 0) > 1
      ? history.models?.find(item => item.code === savedModelCode)
      : { name: history.vehicle.model, code: history.vehicle.modelLegacyCode };
    return {
      ...draft,
      vehicle: {
        ...draft.vehicle,
        plate: history.vehicle.plate || draft.vehicle.plate,
        vin: history.vehicle.vin || draft.vehicle.vin,
        model: model?.name?.trim() || "",
        modelLegacyCode: model?.code || ""
      },
      customer: {
        ...draft.customer,
        name: organizationName,
        legacyCode: organization?.code || ""
      }
    };
  }

  let next = draft;
  const model = history.references?.model?.selected;
  const organization = history.references?.organization?.selected;
  if (model) next = applyReferenceCandidate(next, "model", model);
  if (organization) next = applyReferenceCandidate(next, "organization", organization);
  return next;
}

function applyReferenceCandidate(draft: WorkOrderDraft, kind: "model" | "organization", candidate: VehicleReferenceCandidate) {
  if (kind === "model") {
    return {
      ...draft,
      vehicle: {
        ...draft.vehicle,
        model: candidate.value,
        modelLegacyCode: candidate.code || ""
      }
    };
  }
  return {
    ...draft,
    customer: {
      ...draft.customer,
      name: candidate.value,
      legacyCode: candidate.code || ""
    }
  };
}

function normalizeIdentifier(value: string) {
  return value.trim().replace(/[\s-]/g, "").toUpperCase();
}
