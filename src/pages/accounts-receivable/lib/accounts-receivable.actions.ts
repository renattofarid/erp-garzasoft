import { AxiosRequestConfig } from "axios";
import { api } from "@/lib/config";
import { per_page } from "@/lib/core.function";
import {
  getCuentasPorCobrarProps,
  CuentasPorCobrarResource,
  CuentasPorCobrarResourceById,
  CuentasPorCobrarResponse,
  PagoResponse,
  PagoResource,
} from "./accounts-receivable.interface";

const ENDPOINT_CUOTAS = "cuotas";
const ENDPOINT_PAGOS = "pagos";

// CUOTAS ENDPOINTS
export async function getCuentasPorCobrar({
  params,
}: getCuentasPorCobrarProps): Promise<CuentasPorCobrarResponse> {
  const config: AxiosRequestConfig = {
    params: {
      per_page,
      ...params,
    },
  };
  const { data } = await api.get<CuentasPorCobrarResponse>(
    ENDPOINT_CUOTAS,
    config
  );
  return data;
}

export async function getAllCuentasPorCobrar(): Promise<
  CuentasPorCobrarResource[]
> {
  const config: AxiosRequestConfig = {
    params: {
      all: true,
    },
  };
  const { data } = await api.get<CuentasPorCobrarResource[]>(
    ENDPOINT_CUOTAS,
    config
  );
  return data;
}

export async function findCuentaPorCobrarById(
  id: number
): Promise<CuentasPorCobrarResourceById> {
  const response = await api.get<CuentasPorCobrarResourceById>(
    `${ENDPOINT_CUOTAS}/${id}`
  );
  return response.data;
}

export async function storeCuentaPorCobrar(
  data: any
): Promise<CuentasPorCobrarResponse> {
  const response = await api.post<CuentasPorCobrarResponse>(
    ENDPOINT_CUOTAS,
    data
  );
  return response.data;
}

export async function updateCuentaPorCobrar(
  id: number,
  data: any
): Promise<CuentasPorCobrarResponse> {
  const response = await api.put<CuentasPorCobrarResponse>(
    `${ENDPOINT_CUOTAS}/${id}`,
    data
  );
  return response.data;
}

export async function deleteCuentaPorCobrar(id: number): Promise<any> {
  const { data } = await api.delete<any>(`${ENDPOINT_CUOTAS}/${id}`);
  return data;
}

export async function reenviarFacturaCuota(id: number): Promise<any> {
  const { data } = await api.post<any>(`${ENDPOINT_CUOTAS}/${id}/reenviar-factura`);
  return data;
}

export async function generarFacturaCuota(id: number): Promise<any> {
  const { data } = await api.post<any>(`${ENDPOINT_CUOTAS}/${id}/generar-factura`);
  return data;
}

export async function revertirPagoCuota(id: number): Promise<any> {
  const { data } = await api.post<any>(`${ENDPOINT_CUOTAS}/${id}/revertir-pago`);
  return data;
}

export async function downloadFacturaZip(comprobanteId: number): Promise<Blob> {
  const { data } = await api.get(
    `comprobantes/${comprobanteId}/download-zip`,
    { responseType: "blob" }
  );
  return data;
}

// PAGOS ENDPOINTS
export async function getPagos(
  params?: Record<string, any>
): Promise<PagoResponse> {
  const config: AxiosRequestConfig = {
    params: {
      ...params,
      per_page,
    },
  };
  const { data } = await api.get<PagoResponse>(ENDPOINT_PAGOS, config);
  return data;
}

export async function findPagoById(id: number): Promise<PagoResource> {
  const response = await api.get<PagoResource>(`${ENDPOINT_PAGOS}/${id}`);
  return response.data;
}

export async function storePago(data: FormData): Promise<any> {
  const response = await api.post<any>(ENDPOINT_PAGOS, data, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
}

export async function updatePago(id: number, data: FormData): Promise<any> {
  const response = await api.put<any>(`${ENDPOINT_PAGOS}/${id}`, data, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
}

export async function deletePago(id: number): Promise<any> {
  const { data } = await api.delete<any>(`${ENDPOINT_PAGOS}/${id}`);
  return data;
}

export async function approvePago(id: number, observacion_revision?: string): Promise<any> {
  const { data } = await api.post<any>(`${ENDPOINT_PAGOS}/${id}/aprobar`, { observacion_revision });
  return data;
}

export async function rejectPago(id: number, observacion_revision?: string): Promise<any> {
  const { data } = await api.post<any>(`${ENDPOINT_PAGOS}/${id}/rechazar`, { observacion_revision });
  return data;
}
