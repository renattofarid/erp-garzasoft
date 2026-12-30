import { AxiosRequestConfig } from "axios";
import { api } from "@/lib/config";
import { per_page } from "@/lib/core.function";
import {
  ActualizarComprobantePayload,
  ComprobanteResource,
  ComprobanteResponse,
  EmisionMasivaPayload,
  EmisionMasivaResult,
  ComprobanteLibrePayload,
} from "./invoicing.interface";
import type { CuentasPorCobrarResponse } from "@/pages/accounts-receivable/lib/accounts-receivable.interface";

const ENDPOINT = "comprobantes";

export async function asignarComprobanteACuentaPorCobrar(comprobanteId: number, cuotaId: number): Promise<ComprobanteResource> {
  const { data } = await api.post<{ data: ComprobanteResource }>(
    `${ENDPOINT}/${comprobanteId}/asignar-cuenta-por-cobrar`,
    { cuota_id: cuotaId }
  );
  return data.data;
}

export async function getCuentasPorCobrarDisponibles(
  comprobanteId: number,
  params: { page?: number; per_page?: number; search?: string }
): Promise<CuentasPorCobrarResponse> {
  const { data } = await api.get<CuentasPorCobrarResponse>(
    `${ENDPOINT}/${comprobanteId}/cuentas-por-cobrar-disponibles`,
    { params }
  );
  return data;
}

export async function generarFacturaDeCuota(cuotaId: number, serie = "F010"): Promise<ComprobanteResource> {
  const { data } = await api.post<{ data: ComprobanteResource }>(`cuotas/${cuotaId}/generar-factura`, { serie });
  return data.data;
}

export async function getPreviewFacturaCuotaPdf(cuotaId: number, serie = "F010"): Promise<Blob> {
  const { data } = await api.get<Blob>(`cuotas/${cuotaId}/factura-preview-pdf`, {
    params: { serie },
    responseType: "blob",
  });
  return data;
}

export async function crearComprobanteLibre(
  payload: ComprobanteLibrePayload
): Promise<ComprobanteResource> {
  const { data } = await api.post<{ data: ComprobanteResource }>(ENDPOINT, payload);
  return data.data;
}

export async function getComprobantes({
  page,
  search,
  fechaInicio,
  fechaFin,
  perPage,
}: {
  page?: number;
  search?: string;
  fechaInicio?: string;
  fechaFin?: string;
  perPage?: number;
}): Promise<ComprobanteResponse> {
  const config: AxiosRequestConfig = {
    params: {
      page,
      search,
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      per_page: perPage ?? per_page,
    },
  };
  const { data } = await api.get<ComprobanteResponse>(ENDPOINT, config);
  return data;
}

export async function emitirMasivo(
  payload: EmisionMasivaPayload
): Promise<{ data: EmisionMasivaResult[]; message: string }> {
  const { data } = await api.post<{ data: EmisionMasivaResult[]; message: string }>(
    `${ENDPOINT}/emision-masiva`,
    payload
  );
  return data;
}

export async function reenviarPendientes(): Promise<{
  data: Array<{ id: number; ok: boolean; message?: string | null }>;
}> {
  const { data } = await api.post(`${ENDPOINT}/reenviar-pendientes`);
  return data;
}

export async function sincronizarFacturador(fechas: { fecha_inicio?: string; fecha_fin?: string } = {}): Promise<{
  message: string;
  periodo: { fecha_inicio: string; fecha_fin: string };
  data: {
    consultados: number;
    actualizados: number;
    cdr_descargados: number;
    estados: Record<string, number>;
    sin_coincidencia: Array<{ facturador: string; id_solicitud?: string | null; nombre_solicitud?: string | null; tipo_documento?: string | null }>;
    errores: Array<{ facturador: string; mensaje: string; comprobante?: string }>;
  };
}> {
  const { data } = await api.post(`${ENDPOINT}/sincronizar-facturador`, fechas);
  return data;
}

export async function getComprobantePdf(id: number): Promise<Blob> {
  try {
    const { data } = await api.get(`${ENDPOINT}/${id}/pdf`, {
      responseType: "blob",
    });
    return data;
  } catch (error: any) {
    const body = error?.response?.data;
    if (body instanceof Blob) {
      const text = await body.text();
      let message: string | undefined;
      try {
        const response = JSON.parse(text);
        message = response?.message;
      } catch {
        // La respuesta no era JSON.
      }
      if (message) throw new Error(message);
    }
    throw error;
  }
}

export async function getComprobante(id: number): Promise<ComprobanteResource> {
  const { data } = await api.get<{ data: ComprobanteResource }>(`${ENDPOINT}/${id}`);
  return data.data;
}

export async function actualizarComprobante(
  id: number,
  payload: ActualizarComprobantePayload
): Promise<ComprobanteResource> {
  const { data } = await api.put<{ data: ComprobanteResource }>(`${ENDPOINT}/${id}`, payload);
  return data.data;
}

export async function emitirComprobante(id: number): Promise<ComprobanteResource> {
  const { data } = await api.post<{ data: ComprobanteResource }>(`${ENDPOINT}/${id}/emitir`);
  return data.data;
}

export async function crearNuevaFacturaConNuevoCorrelativo(id: number): Promise<{
  message: string;
  cuenta_por_cobrar_asignada: boolean;
  data: ComprobanteResource;
}> {
  const { data } = await api.post(`${ENDPOINT}/${id}/nueva-factura-correlativo`);
  return data;
}

export async function downloadComprobanteFile(
  id: number,
  type: "xml" | "cdr" | "cdr-xml" | "zip"
): Promise<Blob> {
  const suffix = {
    xml: "download-xml",
    cdr: "download-cdr",
    "cdr-xml": "download-cdr-xml",
    zip: "download-zip",
  }[type];
  const { data } = await api.get(`${ENDPOINT}/${id}/${suffix}`, {
    responseType: "blob",
  });
  return data;
}

export async function enviarComprobanteWhatsApp(
  id: number,
  celular?: string
): Promise<{ status: number; message: string; data: any }> {
  const { data } = await api.post<{ status: number; message: string; data: any }>(
    `${ENDPOINT}/${id}/enviar-whatsapp`,
    { celular }
  );
  return data;
}

export async function envioMasivoWhatsApp(): Promise<{
  status: number;
  message: string;
  data: { totales: number; enviados: number; fallidos: number };
}> {
  const { data } = await api.post<{
    status: number;
    message: string;
    data: { totales: number; enviados: number; fallidos: number };
  }>(`${ENDPOINT}/envio-masivo-whatsapp`);
  return data;
}

export async function deleteComprobante(id: number): Promise<any> {
  const { data } = await api.delete(`${ENDPOINT}/${id}`);
  return data;
}
