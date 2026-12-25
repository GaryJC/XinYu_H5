import type { CompanyVehicle, CompanyVehicleInput, CompanyVehicleImportRow } from '../../../../shared/types';
import { request } from '../../shared/api/httpClient';
export const companyVehicleApi = {
  importFile: (fileBase64:string,preview:boolean,revision?:string,confirmedModels?:string[]) => request<{rows?:CompanyVehicleImportRow[];count?:number;revision?:string}>('/api/company-vehicles/import',{method:'POST',body:{fileBase64,preview,revision,confirmedModels}}),
  list: (all = false) => request<CompanyVehicle[]>(`/api/company-vehicles${all ? '?all=true' : ''}`),
  setActive: (id:string,active:boolean) => request<CompanyVehicle>(`/api/company-vehicles/${encodeURIComponent(id)}`,{method:'PUT',body:{active}}),
  save: (input: CompanyVehicleInput, id?: string) => request<CompanyVehicle>(`/api/company-vehicles${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: input })
};
