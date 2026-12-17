import { AxiosRequestConfig } from "axios";

import { api } from "@/lib/config";
import { openPdfFromFetcher } from "@/lib/pdf";
import {
  getContractProps,
  ContractMutationResponse,
  ContractResourceById,
  ContractResponse,
  ActiveContractsResponse,
  ContratoDocumentoResource,
} from "./contract.interface.ts";
import { per_page } from "@/lib/core.function";

const ENDPOINT = "contratos";

export async function getContract({
  params,
}: getContractProps): Promise<ContractResponse> {
  const config: AxiosRequestConfig = {
    params: {
      per_page: params?.per_page ?? per_page,
      ...params,
    },
  };
  const { data } = await api.get<ContractResponse>(ENDPOINT, config);
  return data;
}

export async function getAllContracts({
  params,
}: getContractProps): Promise<ContractResponse> {
  const config: AxiosRequestConfig = {
    params: {
      ...params,
    },
  };
  const { data } = await api.get<ContractResponse>(ENDPOINT, config);
  return data;
}

export async function getActiveContractsByClient(
  clienteId: number,
  excludeId?: number
): Promise<ActiveContractsResponse> {
  const { data } = await api.get<ActiveContractsResponse>(
    `${ENDPOINT}/vigentes`,
    {
      params: {
        cliente_id: clienteId,
        ...(excludeId ? { exclude_id: excludeId } : {}),
      },
    }
  );

  return data;
}

export async function findContractById(
  id: number
): Promise<ContractResourceById> {
  const response = await api.get<ContractResourceById>(`${ENDPOINT}/${id}`);
  return response.data;
}

export async function storeContract(data: any): Promise<ContractMutationResponse> {
  const response = await api.post<ContractMutationResponse>(ENDPOINT, data);
  return response.data;
}

export async function updateContract(
  id: number,
  data: any
): Promise<ContractMutationResponse> {
  const response = await api.put<ContractMutationResponse>(`${ENDPOINT}/${id}`, data);
  return response.data;
}

export async function saveContractActaVariables(
  id: number,
  actaVariables: Record<string, string>
): Promise<ContractMutationResponse> {
  const response = await api.put<ContractMutationResponse>(
    `${ENDPOINT}/${id}/acta-variables`,
    { acta_variables: actaVariables }
  );
  return response.data;
}

export async function uploadContractDocuments(
  id: number,
  files: File[],
  metadata: {
    categoria: ContratoDocumentoResource["categoria"];
    pin?: string;
    fecha_vencimiento?: string;
  }
): Promise<ContratoDocumentoResource[]> {
  const formData = new FormData();
  files.forEach((file) => formData.append("documentos[]", file));
  formData.append("categoria", metadata.categoria);
  if (metadata.pin) formData.append("pin", metadata.pin);
  if (metadata.fecha_vencimiento) formData.append("fecha_vencimiento", metadata.fecha_vencimiento);
  const { data } = await api.post<{ data: ContratoDocumentoResource[] }>(
    ENDPOINT + "/" + id + "/documentos",
    formData,
    {
      // Sobrescribe el encabezado JSON global para que Axios envíe el boundary
      // y el contenido binario real del FormData.
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }
  );
  return data.data;
}

export async function getContractDocuments(
  id: number
): Promise<ContratoDocumentoResource[]> {
  const { data } = await api.get<{ data: ContratoDocumentoResource[] }>(
    ENDPOINT + "/" + id + "/documentos"
  );
  return data.data;
}

export async function getContractCertificateData(
  id: number
): Promise<{ fecha_vencimiento: string | null; pin: string | null }> {
  const { data } = await api.get<{ data: { fecha_vencimiento: string | null; pin: string | null } }>(
    `${ENDPOINT}/${id}/certificado-digital`
  );
  return data.data;
}

export async function saveContractCertificateData(
  id: number,
  fechaVencimiento: string,
  pin: string
): Promise<void> {
  await api.put(`${ENDPOINT}/${id}/certificado-digital`, {
    fecha_vencimiento: fechaVencimiento,
    pin,
  });
}

export async function downloadContractDocument(id: number): Promise<Blob> {
  const response = await api.get("documentos-contrato/" + id + "/descargar", {
    responseType: "blob",
  });
  return response.data;
}

export async function deleteContractDocument(id: number): Promise<void> {
  await api.delete("documentos-contrato/" + id);
}

export async function deleteContract(
  id: number,
  payload?: { motivo_anulacion?: string; fecha_anulacion: string }
): Promise<any> {
  const { data } = await api.delete<any>(`${ENDPOINT}/${id}`, {
    data: payload,
  });
  return data;
}

export async function getContractPdf(id: number): Promise<Blob> {
  const response = await api.get(`${ENDPOINT}/${id}/pdf`, {
    responseType: "blob",
  });

  return response.data;
}

export async function openContractPdf(id: number): Promise<void> {
  return openPdfFromFetcher(
    () => getContractPdf(id),
    "Generando PDF del Contrato..."
  );
}

export async function getContractWord(id: number): Promise<Blob> {
  const response = await api.get(`${ENDPOINT}/${id}/word`, {
    responseType: "blob",
  });

  return response.data;
}

export async function downloadContractWord(
  id: number,
  numero = "contrato",
  manualDocument?: Pick<ContratoDocumentoResource, "id" | "nombre_original">
): Promise<void> {
  const blob = manualDocument
    ? await downloadContractDocument(manualDocument.id)
    : await getContractWord(id);
  const cleanNumber = numero.replace(/[^a-zA-Z0-9_-]/g, "_");
  const filename = manualDocument?.nombre_original || `contrato-${cleanNumber}.docx`;
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

export async function getNextContractNumber(
  yearOrParams?: number | string | { year?: number | string; fecha_inicio?: string }
): Promise<string> {
  const params =
    typeof yearOrParams === "object"
      ? yearOrParams
      : yearOrParams
      ? { year: yearOrParams }
      : {};

  const response = await api.get<{ status: number; data: { numero: string } }>(
    `${ENDPOINT}/siguiente-numero`,
    { params }
  );

  return response.data.data.numero;
}

export async function saveContractSignatures(
  id: number,
  payload: {
    firma_arrendador?: string | null;
    firma_cliente?: string | null;
    guardar_como_default_arrendador?: boolean;
  }
): Promise<ContractMutationResponse> {
  const { data } = await api.post<ContractMutationResponse>(
    `${ENDPOINT}/${id}/firmas`,
    payload
  );
  return data;
}

export async function signContractByClient(
  id: number,
  firma_cliente: string | null
): Promise<ContractMutationResponse> {
  const { data } = await api.post<ContractMutationResponse>(
    `${ENDPOINT}/${id}/firmar-cliente`,
    { firma_cliente }
  );
  return data;
}

export async function getFacturadorActivo(): Promise<any> {
  const { data } = await api.get<{ status: number; data: any }>(
    "facturadores/activo"
  );
  return data.data;
}
