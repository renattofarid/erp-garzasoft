import { Links, Meta } from "@/lib/pagination.interface";
import { ClientResource } from "@/pages/client/lib/client.interface";

export const InvoicingRoute = "/facturacion";
export const InvoicingTitle = "Facturacion electronica";
export const InvoicingDescription = "Emite comprobantes SUNAT a clientes registrados.";
export const InvoicingIconName = "FileText";

export type TipoDocumento = "F" | "B";
export type EstadoComprobante = "E" | "R" | "M" | "T" | "I" | "U" | "V" | "X";

export interface ComprobanteDetalle {
  id?: number;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal?: string;
  igv?: string;
  total?: string;
  tipo_igv?: string;
  unidad?: string;
}

export interface ComprobanteResource {
  id: number;
  cliente_id: number | null;
  receptor_documento?: string | null;
  receptor_nombre?: string | null;
  receptor_direccion?: string | null;
  cliente?: ClientResource;
  tipo_documento: TipoDocumento;
  serie: string;
  correlativo: string;
  numero: string;
  moneda: string;
  forma_pago: "C" | "D";
  fecha_emision: string;
  subtotal: string;
  igv: string;
  total: string;
  estado: EstadoComprobante;
  estado_label: string;
  solicitud_facturador_id?: string | null;
  nombre_documento?: string | null;
  xml_path?: string | null;
  cdr_path?: string | null;
  zip_path?: string | null;
  tiene_cdr_aceptado?: boolean;
  pdf_path?: string | null;
  cuota_id?: number | null;
  contrato_id?: number | null;
  cuenta_por_cobrar?: {
    id: number;
    contrato_id: number;
    contrato_numero?: string | null;
    cliente?: string | null;
    monto_total: number;
    monto_pagado: number;
    monto_pendiente: number;
    fecha_vencimiento?: string | null;
    fecha_pago?: string | null;
    situacion: string;
    coincidencia_unica?: boolean;
  } | null;
  comprobante_origen_id?: number | null;
  reemplazado?: boolean;
  error_text?: string | null;
  error_code?: string | null;
  mensaje_facturador?: string | null;
  sunat_response?: Record<string, any> | null;
  sunat_request?: Record<string, any> | null;
  facturador_modo?: "simulacion" | "produccion" | null;
  facturador_configurado?: boolean;
  estado_envio_cliente?: "pendiente" | "enviado" | "error";
  estado_envio_cliente_label?: string;
  fecha_envio_cliente?: string | null;
  celular_envio_cliente?: string | null;
  error_envio_cliente?: string | null;
  detalles?: ComprobanteDetalle[];
}

export interface ComprobanteResponse {
  data: ComprobanteResource[];
  links: Links;
  meta: Meta;
}

export interface EmisionMasivaPayload {
  cliente_ids: number[];
  tipo_documento: TipoDocumento;
  serie?: string;
  moneda: string;
  forma_pago: "C";
  emitir: boolean;
  detalles: ComprobanteDetalle[];
}

export interface ComprobanteLibrePayload {
  cliente_id?: number;
  receptor_documento?: string;
  receptor_nombre?: string;
  receptor_direccion?: string;
  tipo_documento: TipoDocumento;
  serie: string;
  moneda: string;
  forma_pago: "C";
  fecha_emision?: string;
  emitir: boolean;
  detalles: ComprobanteDetalle[];
}

export interface ActualizarComprobantePayload {
  cliente_id: number | null;
  receptor_documento?: string | null;
  receptor_nombre?: string | null;
  receptor_direccion?: string | null;
  tipo_documento: TipoDocumento;
  serie: string;
  correlativo: string;
  moneda: string;
  forma_pago: "C";
  fecha_emision: string;
  detalles: ComprobanteDetalle[];
}

export interface EmisionMasivaResult {
  cliente_id: number;
  ok: boolean;
  message?: string;
  comprobante?: ComprobanteResource;
}
