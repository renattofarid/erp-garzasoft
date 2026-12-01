import { Links, Meta } from "@/lib/pagination.interface";
import { Calculator } from "lucide-react";
import type { ComprobanteResource } from "@/pages/invoicing/lib/invoicing.interface";

export const CuentasPorCobrarIcon = Calculator;
export const CuentasPorCobrarRoute = "/cuentas-por-cobrar";
export const CuentasPorCobrarAddRoute = "/cuentas-por-cobrar/agregar";
export const CuentasPorCobrarEditRoute = "/cuentas-por-cobrar/editar";
export const CuentasPorCobrarIconName = "Calculator";
export const CuentasPorCobrarTitle = "Cuentas por Cobrar";
export const CuentasPorCobrarDescription =
  "Gestiona las cuentas por cobrar del sistema.";
export const CuentasPorCobrarDescriptionAdd =
  "Crea una nueva cuenta por cobrar.";
export const CuentasPorCobrarDescriptionEdit =
  "Edita una cuenta por cobrar existente.";

export interface CuentasPorCobrarResponse {
  data: CuentasPorCobrarResource[];
  links: Links;
  meta: Meta;
}

export type SituacionCuota = "pendiente" | "pagado" | "vencido";

export interface CuentasPorCobrarResource {
  id: number;
  contrato_id: number;
  monto_total: number;
  monto_pagado: number;
  monto_pendiente: number;
  fecha_vencimiento: string;
  fecha_pago: string | null;
  situacion: SituacionCuota;
  created_at: string;
  updated_at: string;
  contrato: Contrato;
  pagos_cuota?: PagoResource[]; // Para los pagos asociados
  comprobante?: ComprobanteResource | null;
  pago_manual?: {
    estado: "pendiente" | "aprobado" | "rechazado" | null;
    pago_id?: number | null;
    comentario?: string | null;
  };
}

export interface Contrato {
  id: number;
  fecha_inicio: string;
  fecha_fin: string;
  numero: string;
  cliente_id: number;
  tipo_contrato: string;
  periodicidad_cuota?: string | null;
  total: string;
  forma_pago: string;
  no_facturado?: boolean;
  no_facturado_efectivo?: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  cliente: Cliente;
  contrato_producto_modulos?: ContratoProductoModuloItem[];
}

export interface ContratoProductoModuloItem {
  id: number;
  precio: number;
  producto_id: number;
  modulo_id: number;
  producto?: {
    id: number;
    nombre?: string;
    name?: string;
    color?: string | null;
    logo?: string | null;
  } | null;
  modulo?: {
    id: number;
    nombre?: string;
    descripcion_comprobante?: string | null;
    precio_unitario?: number;
    producto_id?: number;
  } | null;
}

export interface Cliente {
  id: number;
  parent_cliente_id?: number | null;
  tipo: string;
  ruc: string | null;
  razon_social: string | null;
  nombre_comercial?: string | null;
  nombre_cliente?: string | null;
  dueno_nombre: string;
  dueno_celular: string | null;
  dueno_email: string | null;
  representante_nombre: string | null;
  representante_celular: string | null;
  representante_email: string | null;
  parent_cliente?: Cliente | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CuentasPorCobrarResourceById {
  status: number;
  message: string;
  data: CuentasPorCobrarResource;
}

export interface getCuentasPorCobrarProps {
  params?: Record<string, any>;
}

// Interface para pagos
export interface PagoResponse {
  data: PagoResource[];
  links: Links;
  meta: Meta;
}

export interface PagoResource {
  id: number;
  cuota_id: number;
  fecha_pago: string;
  monto_pagado: number;
  comprobante: string;
  created_at: string;
  updated_at: string;
  metodo_pago?: "manual" | "online";
  estado_revision?: "pendiente" | "aprobado" | "rechazado";
  motivo_rechazo?: string | null;
  revisado_at?: string | null;
  cuota?: CuentasPorCobrarResource;
}
