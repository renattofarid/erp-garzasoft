import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Send, RefreshCcw, AlertCircle, Info, Plus, Trash2, CircleDollarSign, FilePlus2, Eye, FileCheck2, Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { WhatsAppIcon, PdfIcon, ZipIcon } from "@/components/icons/DocumentIcons";
import TitleComponent from "@/components/TitleComponent";
import DataTablePagination from "@/components/DataTablePagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorToast, successToast } from "@/lib/core.function";
import { openPdfFromFetcher } from "@/lib/pdf";
import { getAllClients, lookupClientByDni, lookupClientByRuc } from "@/pages/client/lib/client.actions";
import {
  ClientResource,
  getClientDisplayName,
} from "@/pages/client/lib/client.interface";
import {
  crearNuevaFacturaConNuevoCorrelativo,
  getComprobantes,
  getComprobantePdf,
  downloadComprobanteFile,
  reenviarPendientes,
  sincronizarFacturador,
  crearComprobanteLibre,
  asignarComprobanteACuentaPorCobrar,
  getCuentasPorCobrarDisponibles,
  generarFacturaDeCuota,
  getPreviewFacturaCuotaPdf,
} from "../lib/invoicing.actions";
import {
  ComprobanteResource,
  ComprobanteLibrePayload,
  InvoicingDescription,
  InvoicingIconName,
  InvoicingTitle,
  TipoDocumento,
} from "../lib/invoicing.interface";
import { WhatsAppComprobanteModal } from "./WhatsAppComprobanteModal";
import { ComprobanteRecoveryDialog } from "./ComprobanteRecoveryDialog";
import { CuentasPorCobrarResource } from "@/pages/accounts-receivable/lib/accounts-receivable.interface";
import { getCuentasPorCobrar } from "@/pages/accounts-receivable/lib/accounts-receivable.actions";

const estadoColor: Record<string, string> = {
  E: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
  R: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  M: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  T: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  X: "bg-red-500/15 text-red-400 border-red-500/30",
  I: "bg-red-500/15 text-red-400 border-red-500/30",
  V: "bg-red-500/15 text-red-400 border-red-500/30",
};

interface ClienteFacturable {
  cliente: ClientResource;
  ruc: string | null;
  ruta: string;
}

function listarClientesFacturables(clientes: ClientResource[]): ClienteFacturable[] {
  const candidatos: ClienteFacturable[] = [];
  const recorrer = (cliente: ClientResource, padres: ClientResource[]) => {
    const hijos = cliente.hijos_clientes || [];
    if (cliente.ruc) {
      candidatos.push({
        cliente,
        ruc: cliente.ruc,
        ruta: padres.map(getClientDisplayName).join(" · "),
      });
    } else if (hijos.length === 0 && !padres.some((padre) => padre.ruc)) {
      candidatos.push({
        cliente,
        ruc: null,
        ruta: padres.map(getClientDisplayName).join(" · "),
      });
    }

    hijos.forEach((hijo) => recorrer(hijo, [...padres, cliente]));
  };

  clientes.forEach((cliente) => recorrer(cliente, []));

  const prioridad = (cliente: ClientResource) => {
    if (cliente.tipo === "empresa") return 0;
    if (cliente.tipo === "corporacion") return 1;
    if (cliente.tipo === "local") return 2;
    return 0;
  };
  const porRuc = new Map<string, ClienteFacturable>();
  const sinRuc: ClienteFacturable[] = [];

  candidatos.forEach((candidato) => {
    if (!candidato.ruc) {
      sinRuc.push(candidato);
      return;
    }

    const clave = candidato.ruc.replace(/\D/g, "") || candidato.ruc;
    const existente = porRuc.get(clave);
    if (!existente || prioridad(candidato.cliente) < prioridad(existente.cliente)) {
      porRuc.set(clave, candidato);
    }
  });

  return [...porRuc.values(), ...sinRuc];
}

function obtenerRucClienteCuenta(cliente?: CuentasPorCobrarResource["contrato"]["cliente"] | null): string | null {
  return cliente?.ruc
    || cliente?.parent_cliente?.ruc
    || cliente?.parent_cliente?.parent_cliente?.ruc
    || null;
}

function obtenerConceptosCuota(cuota: CuentasPorCobrarResource) {
  const fecha = new Date(`${cuota.fecha_vencimiento}T00:00:00`);
  const mes = new Intl.DateTimeFormat("es-PE", { month: "long" }).format(fecha).toLocaleUpperCase("es-PE");
  const anio = String(fecha.getFullYear());
  const periodo = `${mes} ${anio}`;
  const periodicidad = cuota.contrato.periodicidad_cuota === "anual" ? "ANUAL" : "MENSUAL";
  const items = (cuota.contrato.contrato_producto_modulos || [])
    .filter((item) => Number(item.precio) > 0)
    .map((item) => {
      const nombreModulo = item.modulo?.nombre || item.producto?.nombre || `MÓDULO ${item.modulo_id}`;
      const descripcionPorDefecto = `CUOTA ${periodicidad} DE ${periodo} POR USO DE MÓDULO DE ${nombreModulo.toLocaleUpperCase("es-PE")}`;
      const plantilla = item.modulo?.descripcion_comprobante?.trim() || descripcionPorDefecto;
      return {
        concepto: plantilla.replace(/\{MES\}/gi, mes).replace(/\{AÑO\}|\{ANIO\}/gi, anio),
        monto: Number(item.precio),
      };
    });
  const totalConceptos = items.reduce((total, item) => total + item.monto, 0);
  if (!items.length) {
    return [{
      concepto: `Cuota del contrato ${cuota.contrato.numero} - vencimiento ${cuota.fecha_vencimiento}`,
      monto: Number(cuota.monto_total),
    }];
  }

  const montoCuota = Math.round(Number(cuota.monto_total) * 100) / 100;
  if (totalConceptos > 0 && Math.abs(totalConceptos - montoCuota) > 0.01) {
    let montoAsignado = 0;
    return items.map((item, index) => {
      const monto = index === items.length - 1
        ? Math.round((montoCuota - montoAsignado) * 100) / 100
        : Math.round((montoCuota * item.monto / totalConceptos) * 100) / 100;
      montoAsignado += monto;
      return { ...item, monto };
    });
  }
  return items;
}

export default function InvoicingPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [loading, setLoading] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [freeModalOpen, setFreeModalOpen] = useState(false);
  const [freeLoading, setFreeLoading] = useState(false);
  const [freeRecipientMode, setFreeRecipientMode] = useState<"registered" | "external">("registered");
  const [externalLookupLoading, setExternalLookupLoading] = useState(false);
  const [freeClientQuery, setFreeClientQuery] = useState("");
  const [freeClientPickerOpen, setFreeClientPickerOpen] = useState(false);
  const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false);
  const [whatsAppComprobante, setWhatsAppComprobante] =
    useState<ComprobanteResource | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryComprobante, setRecoveryComprobante] =
    useState<ComprobanteResource | null>(null);
  const [assignAccountOpen, setAssignAccountOpen] = useState(false);
  const [assignAccountLoading, setAssignAccountLoading] = useState(false);
  const [assignAccountSaving, setAssignAccountSaving] = useState(false);
  const [assignAccountQuery, setAssignAccountQuery] = useState("");
  const [assignAccountComprobante, setAssignAccountComprobante] = useState<ComprobanteResource | null>(null);
  const [assignAccountCuotas, setAssignAccountCuotas] = useState<CuentasPorCobrarResource[]>([]);
  const [assignAccountCuotaId, setAssignAccountCuotaId] = useState("");
  const [assignAccountPage, setAssignAccountPage] = useState(1);
  const [assignAccountLastPage, setAssignAccountLastPage] = useState(1);
  const [assignAccountTotal, setAssignAccountTotal] = useState(0);
  const [viewAccountOpen, setViewAccountOpen] = useState(false);
  const [viewAccountComprobante, setViewAccountComprobante] = useState<ComprobanteResource | null>(null);
  const [reissueLoadingId, setReissueLoadingId] = useState<number | null>(null);
  const [masivoCuotas, setMasivoCuotas] = useState<CuentasPorCobrarResource[]>([]);
  const [masivoCuotasLoading, setMasivoCuotasLoading] = useState(false);
  const [masivoCuotaIds, setMasivoCuotaIds] = useState<number[]>([]);
  const [masivoBusqueda, setMasivoBusqueda] = useState("");
  const [masivoPreview, setMasivoPreview] = useState<CuentasPorCobrarResource | null>(null);
  const [masivoPreviewPdfUrl, setMasivoPreviewPdfUrl] = useState<string | null>(null);
  const [masivoPreviewLoading, setMasivoPreviewLoading] = useState(false);
  const [masivoResultados, setMasivoResultados] = useState<Array<{ cuota: CuentasPorCobrarResource; comprobante?: ComprobanteResource; error?: string }>>([]);
  const [masivoEmitiendo, setMasivoEmitiendo] = useState(false);
  const [masivoSerie, setMasivoSerie] = useState("F010");
  const masivoCuotasDisponibles = useMemo(
    () => {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const candidatas = masivoCuotas.filter((cuota) => {
        const vencimiento = new Date(`${cuota.fecha_vencimiento}T00:00:00`);
        return !cuota.comprobante
          && cuota.situacion === "pendiente"
          && cuota.monto_pendiente > 0
          && vencimiento <= hoy
          && !cuota.contrato?.no_facturado
          && !cuota.contrato?.no_facturado_efectivo
          && /^\d{11}$/.test(obtenerRucClienteCuenta(cuota.contrato?.cliente) || "");
      }).sort((first, second) => {
        const dateDifference = new Date(`${first.fecha_vencimiento}T00:00:00`).getTime()
          - new Date(`${second.fecha_vencimiento}T00:00:00`).getTime();
        return dateDifference || first.id - second.id;
      });

      const primeraCuotaPorCliente = new Map<number, CuentasPorCobrarResource>();
      candidatas.forEach((cuota) => {
        const clienteId = cuota.contrato.cliente.id;
        if (!primeraCuotaPorCliente.has(clienteId)) primeraCuotaPorCliente.set(clienteId, cuota);
      });
      return [...primeraCuotaPorCliente.values()];
    },
    [masivoCuotas]
  );
  const masivoCuotasFiltradas = useMemo(() => {
    const normalizar = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-PE").trim();
    const consulta = normalizar(masivoBusqueda);
    if (!consulta) return masivoCuotasDisponibles;

    return masivoCuotasDisponibles.filter((cuota) => {
      const cliente = cuota.contrato.cliente;
      const campos = [
        cliente.razon_social,
        cliente.nombre_comercial,
        cliente.nombre_cliente,
        cliente.dueno_nombre,
        cliente.ruc,
        cliente.parent_cliente?.razon_social,
        cliente.parent_cliente?.nombre_comercial,
        cliente.parent_cliente?.ruc,
        String(cliente.id),
        String(cuota.id),
        cuota.contrato.numero,
        cuota.fecha_vencimiento,
        cuota.situacion,
        String(cuota.monto_total),
        String(cuota.monto_pagado),
        String(cuota.monto_pendiente),
        Number(cuota.monto_total).toFixed(2),
        Number(cuota.monto_pendiente).toFixed(2),
      ];
      return campos.some((campo) => normalizar(String(campo || "")).includes(consulta));
    });
  }, [masivoBusqueda, masivoCuotasDisponibles]);
  const todasLasCuotasSeleccionadas = masivoCuotasFiltradas.length > 0
    && masivoCuotasFiltradas.every((cuota) => masivoCuotaIds.includes(cuota.id));
  const masivoCuotasSeleccionadas = useMemo(
    () => masivoCuotasDisponibles.filter((cuota) => masivoCuotaIds.includes(cuota.id)),
    [masivoCuotasDisponibles, masivoCuotaIds]
  );

  const [comprobantes, setComprobantes] = useState<ComprobanteResource[]>([]);
  const comprobantesRequestVersion = useRef(0);
  const [clientes, setClientes] = useState<ClientResource[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [freeForm, setFreeForm] = useState<ComprobanteLibrePayload>({
    cliente_id: 0,
    tipo_documento: "F",
    serie: "F010",
    moneda: "PEN",
    forma_pago: "C",
    fecha_emision: new Date().toISOString().slice(0, 10),
    emitir: true,
    detalles: [{ descripcion: "", cantidad: 1, precio_unitario: 0, tipo_igv: "10", unidad: "NIU" }],
  });

  const clientesFacturables = useMemo(() => listarClientesFacturables(clientes), [clientes]);

  const freeClientsFiltered = useMemo(() => {
    const query = freeClientQuery.trim().toLowerCase();
    if (!query) return clientesFacturables.slice(0, 8);
    return clientesFacturables.filter(({ cliente, ruc, ruta }) => {
      const contactDocuments = (cliente.contactos_clientes || []).map((contacto) => contacto.dni || "").join(" ");
      return [getClientDisplayName(cliente), ruta, ruc || "", contactDocuments].some((value) => value.toLowerCase().includes(query));
    }).slice(0, 8);
  }, [clientesFacturables, freeClientQuery]);

  const freeSelectedClient = clientesFacturables.find(({ cliente }) => cliente.id === freeForm.cliente_id);
  const loadComprobantes = async () => {
    const requestVersion = ++comprobantesRequestVersion.current;
    setLoading(true);
    try {
      const response = await getComprobantes({ page, search, fechaInicio, fechaFin, perPage: pageSize });
      if (requestVersion !== comprobantesRequestVersion.current) return;
      setComprobantes(response.data || []);
      setTotalPages(response.meta?.last_page || 1);
      setTotalItems(response.meta?.total || 0);
    } catch {
      if (requestVersion !== comprobantesRequestVersion.current) return;
      errorToast("No se pudieron cargar los comprobantes.");
    } finally {
      if (requestVersion === comprobantesRequestVersion.current) setLoading(false);
    }
  };

  const openAssignAccountDialog = (comprobante: ComprobanteResource) => {
    setAssignAccountComprobante(comprobante);
    setAssignAccountCuotaId("");
    setAssignAccountQuery("");
    setAssignAccountPage(1);
    setAssignAccountOpen(true);
  };

  useEffect(() => {
    if (!assignAccountOpen || !assignAccountComprobante) return;

    let cancelled = false;
    const timeout = window.setTimeout(async () => {
      setAssignAccountLoading(true);
      try {
        const response = await getCuentasPorCobrarDisponibles(assignAccountComprobante.id, {
          page: assignAccountPage,
          per_page: 20,
          search: assignAccountQuery.trim() || undefined,
        });
        if (cancelled) return;
        setAssignAccountCuotas(response.data || []);
        setAssignAccountLastPage(response.meta?.last_page || 1);
        setAssignAccountTotal(response.meta?.total || 0);
      } catch (error: any) {
        if (!cancelled) errorToast(error?.response?.data?.message || "No se pudieron cargar las cuentas por cobrar disponibles.");
      } finally {
        if (!cancelled) setAssignAccountLoading(false);
      }
    }, assignAccountQuery.trim() ? 250 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [assignAccountOpen, assignAccountComprobante?.id, assignAccountQuery, assignAccountPage]);

  const submitAssignAccount = async () => {
    if (!assignAccountComprobante || !assignAccountCuotaId) {
      errorToast("Selecciona una cuenta por cobrar.");
      return;
    }
    setAssignAccountSaving(true);
    try {
      await asignarComprobanteACuentaPorCobrar(assignAccountComprobante.id, Number(assignAccountCuotaId));
      successToast("La factura se asignó a la cuenta por cobrar.");
      setAssignAccountOpen(false);
      await loadComprobantes();
    } catch (error: any) {
      errorToast(error?.response?.data?.message || "No se pudo asignar la factura.");
    } finally {
      setAssignAccountSaving(false);
    }
  };

  const openViewAccountDialog = (comprobante: ComprobanteResource) => {
    if (!comprobante.cuenta_por_cobrar) {
      errorToast("No se encontró información de la cuenta por cobrar asociada.");
      return;
    }
    setViewAccountComprobante(comprobante);
    setViewAccountOpen(true);
  };

  const handleCrearNuevaFactura = async (comprobante: ComprobanteResource) => {
    setReissueLoadingId(comprobante.id);
    try {
      const result = await crearNuevaFacturaConNuevoCorrelativo(comprobante.id);
      if (result.data.estado === "X") {
        errorToast(result.message || "La factura nueva se creó, pero el facturador la rechazó.");
      } else {
        successToast(result.message || `Se creó la nueva factura ${result.data.numero}.`);
      }
      await loadComprobantes();
    } catch (error: any) {
      errorToast(error?.response?.data?.message || "No se pudo crear la factura con un correlativo nuevo.");
    } finally {
      setReissueLoadingId(null);
    }
  };

  useEffect(() => {
    loadComprobantes();
  }, [page, pageSize, search, fechaInicio, fechaFin]);

  useEffect(() => {
    getAllClients()
      .then(setClientes)
      .catch(() => errorToast("No se pudieron cargar los clientes."));
  }, []);

  const updateFreeTipoDocumento = (tipo: TipoDocumento) => {
    setFreeForm((current) => ({ ...current, tipo_documento: tipo, serie: tipo === "F" ? "F010" : "B001" }));
  };

  const addFreeDetail = () => {
    setFreeForm((current) => ({
      ...current,
      detalles: [...current.detalles, { descripcion: "", cantidad: 1, precio_unitario: 0, tipo_igv: "10", unidad: "NIU" }],
    }));
  };

  const updateFreeDetail = (index: number, field: string, value: string | number) => {
    setFreeForm((current) => ({
      ...current,
      detalles: current.detalles.map((detail, detailIndex) => detailIndex === index ? { ...detail, [field]: value } : detail),
    }));
  };

  const removeFreeDetail = (index: number) => {
    setFreeForm((current) => ({ ...current, detalles: current.detalles.filter((_, detailIndex) => detailIndex !== index) }));
  };

  const submitComprobanteLibre = async () => {
    if (freeRecipientMode === "registered" && !freeForm.cliente_id) return errorToast("Selecciona un cliente.");
    if (freeRecipientMode === "external" && !/^\d{8,11}$/.test(freeForm.receptor_documento || "")) {
      return errorToast("Ingresa un DNI de 8 dígitos o RUC de 11 dígitos.");
    }
    if (!freeForm.detalles.every((detail) => detail.descripcion.trim() && detail.cantidad > 0 && detail.precio_unitario > 0)) {
      return errorToast("Completa la descripción, cantidad y precio de cada detalle.");
    }
    setFreeLoading(true);
    try {
      const payload = freeRecipientMode === "registered"
        ? { ...freeForm, receptor_documento: undefined, receptor_nombre: undefined, receptor_direccion: undefined }
        : { ...freeForm, cliente_id: undefined };
      const result = await crearComprobanteLibre(payload);
      setFreeModalOpen(false);
      successToast(result.estado === "X" ? result.error_text || "El facturador rechazó el comprobante." : "Comprobante creado y enviado al facturador.");
      await loadComprobantes();
    } catch (error: any) {
      const message = error?.response?.data?.message || Object.values(error?.response?.data?.errors || {})?.flat()?.[0] || "No se pudo crear el comprobante.";
      errorToast(String(message));
    } finally {
      setFreeLoading(false);
    }
  };

  const lookupExternalDocument = async () => {
    const identityDocument = freeForm.receptor_documento || "";
    const isDni = /^\d{8}$/.test(identityDocument);
    const isRuc = /^\d{11}$/.test(identityDocument);
    if (!isDni && !isRuc) return errorToast("Ingresa un DNI de 8 dígitos o un RUC de 11 dígitos.");
    setExternalLookupLoading(true);
    try {
      const response = isDni
        ? await lookupClientByDni(identityDocument)
        : await lookupClientByRuc(identityDocument);
      const data: any = response.data;
      const raw = data.raw || {};
      const dniName = data.nombre_completo || [data.nombres || raw.nombres, data.apepat || raw.apepat, data.apemat || raw.apemat].filter(Boolean).join(" ");
      const name = isDni ? dniName : data.razon_social || data.nombre_comercial;
      setFreeForm((current) => ({
        ...current,
        receptor_nombre: name || current.receptor_nombre,
        receptor_direccion: data.direccion || current.receptor_direccion,
      }));
      successToast(`Datos del ${isDni ? "DNI" : "RUC"} obtenidos correctamente.`);
    } catch (error: any) {
      errorToast(error?.response?.data?.message || `No se encontraron datos para ese ${isDni ? "DNI" : "RUC"}.`);
    } finally {
      setExternalLookupLoading(false);
    }
  };

  const submitMasivo = async () => {
    if (masivoCuotasSeleccionadas.length === 0) {
      errorToast("Selecciona al menos una cuenta por cobrar.");
      return;
    }
    setMasivoEmitiendo(true);
    setMasivoResultados([]);
    const resultados: typeof masivoResultados = [];
    try {
      for (const cuota of masivoCuotasSeleccionadas) {
        try {
          const comprobante = await generarFacturaDeCuota(cuota.id, masivoSerie);
          resultados.push({ cuota, comprobante });
        } catch (error: any) {
          resultados.push({ cuota, error: error?.response?.data?.message || "No se pudo generar la factura." });
        }
        setMasivoResultados([...resultados]);
      }
      const fallidos = resultados.filter((item) => item.error).length;
      if (fallidos) errorToast(`Finalizado: ${resultados.length - fallidos} correcto(s), ${fallidos} con error.`);
      else successToast("Facturas generadas desde las cuentas por cobrar seleccionadas.");
      await loadComprobantes();
    } finally {
      setMasivoEmitiendo(false);
    }
  };

  const cargarCuotasMasivas = async () => {
    setMasivoCuotasLoading(true);
    try {
      const first = await getCuentasPorCobrar({ params: { page: 1, per_page: 100 } });
      const pages = first.meta?.last_page || 1;
      const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
        getCuentasPorCobrar({ params: { page: index + 2, per_page: 100 } })
      ));
      setMasivoCuotas([...first.data, ...rest.flatMap((page) => page.data)]);
    } catch {
      errorToast("No se pudieron cargar las cuentas por cobrar.");
    } finally {
      setMasivoCuotasLoading(false);
    }
  };

  const toggleMasivoCuota = (id: number) => setMasivoCuotaIds((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  );

  const verPdfMasivo = async (comprobante: ComprobanteResource) => {
    try {
      await openPdfFromFetcher(() => getComprobantePdf(comprobante.id), "Generando PDF de la factura...");
    } catch {
      errorToast("No se pudo abrir el PDF de la factura.");
    }
  };

  const simularFacturaPdf = async (cuota: CuentasPorCobrarResource) => {
    setMasivoPreview(cuota);
    setMasivoPreviewPdfUrl(null);
    setMasivoPreviewLoading(true);
    try {
      const blob = await getPreviewFacturaCuotaPdf(cuota.id, masivoSerie);
      setMasivoPreviewPdfUrl(URL.createObjectURL(blob));
    } catch (error: any) {
      setMasivoPreview(null);
      errorToast(error?.response?.data?.message || "No se pudo generar la simulación PDF.");
    } finally {
      setMasivoPreviewLoading(false);
    }
  };

  const descargarCuotasExcel = () => {
    if (masivoCuotasDisponibles.length === 0) {
      errorToast("No hay cuotas disponibles para exportar.");
      return;
    }

    const escaparXml = (value: unknown) => String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
    const maxConceptos = Math.max(1, ...masivoCuotasDisponibles.map((cuota) => obtenerConceptosCuota(cuota).length));
    const encabezados = ["RUC", "RAZON SOCIAL", ...Array.from({ length: maxConceptos }, (_, index) => [`CONCEPTO${index + 1}`, `MONTO${index + 1}`]).flat()];
    const celdaTexto = (value: unknown) => `<Cell><Data ss:Type="String">${escaparXml(value)}</Data></Cell>`;
    const celdaMonto = (value: number) => `<Cell ss:StyleID="Monto"><Data ss:Type="Number">${Number(value || 0).toFixed(2)}</Data></Cell>`;
    const filas = [
      `<Row>${encabezados.map(celdaTexto).join("")}</Row>`,
      ...masivoCuotasDisponibles.map((cuota) => {
        const cliente = cuota.contrato.cliente;
        const nombre = cliente.razon_social || cliente.nombre_comercial || cliente.nombre_cliente || cliente.dueno_nombre || `Cliente ${cliente.id}`;
        const conceptos = obtenerConceptosCuota(cuota);
        const celdas = [celdaTexto(obtenerRucClienteCuenta(cliente)), celdaTexto(nombre)];
        for (let index = 0; index < maxConceptos; index += 1) {
          const concepto = conceptos[index];
          celdas.push(concepto ? celdaTexto(concepto.concepto) : celdaTexto(""));
          celdas.push(concepto ? celdaMonto(concepto.monto) : celdaTexto(""));
        }
        return `<Row>${celdas.join("")}</Row>`;
      }),
    ];
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Monto"><NumberFormat ss:Format="0.00"/></Style></Styles><Worksheet ss:Name="Cuotas por facturar"><Table>${filas.join("")}</Table></Worksheet></Workbook>`;
    const blob = new Blob(["\ufeff", workbook], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cuotas-por-facturar-${new Date().toISOString().slice(0, 10)}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => () => {
    if (masivoPreviewPdfUrl) URL.revokeObjectURL(masivoPreviewPdfUrl);
  }, [masivoPreviewPdfUrl]);

  const handleReenviar = async () => {
    try {
      const response = await reenviarPendientes();
      const fallidos = response.data.filter((item) => !item.ok);
      if (fallidos.length > 0) {
        errorToast(
          `${fallidos.length} comprobante(s) continuaron con error.`,
          fallidos[0]?.message || "Revisa la respuesta del facturador."
        );
      } else {
        successToast("Pendientes reenviados correctamente.");
      }
      await loadComprobantes();
    } catch {
      errorToast("No se pudieron reenviar los pendientes.");
    }
  };

  const handleSincronizarFacturador = async () => {
    setSyncLoading(true);
    try {
      const response = await sincronizarFacturador({
        fecha_inicio: fechaInicio || undefined,
        fecha_fin: fechaFin || undefined,
      });
      const { consultados, actualizados, cdr_descargados, errores, sin_coincidencia = [], estados = {} } = response.data;
      const { fecha_inicio, fecha_fin } = response.periodo;
      const resumenEstados = Object.entries(estados)
        .map(([estado, cantidad]) => `${cantidad} ${estado}`)
        .join(", ");
      if (errores.length || sin_coincidencia.length) {
        errorToast(
          `Sincronización parcial: ${actualizados} comprobante(s) actualizado(s)${resumenEstados ? ` (${resumenEstados})` : ""}, ${cdr_descargados} CDR descargado(s).`,
          errores[0]?.mensaje || `${sin_coincidencia.length} comprobante(s) del facturador no coincidieron con registros locales.`
        );
      } else {
        successToast(
          `Facturador sincronizado (${fecha_inicio} a ${fecha_fin}): ${actualizados} comprobante(s) actualizado(s)${resumenEstados ? ` (${resumenEstados})` : ""}, ${cdr_descargados} CDR descargado(s) de ${consultados} consultado(s).`
        );
      }
      await loadComprobantes();
    } catch (error: any) {
      errorToast(error?.response?.data?.message || "No se pudieron sincronizar las facturas con el facturador.");
    } finally {
      setSyncLoading(false);
    }
  };

  const handleOpenPdf = async (id: number) => {
    try {
      await openPdfFromFetcher(
        () => getComprobantePdf(id),
        "Generando PDF del comprobante..."
      );
    } catch (err: any) {
      errorToast(err.message || "No se pudo abrir el PDF del comprobante.");
    }
  };

  const handleOpenWhatsAppModal = (comprobante: ComprobanteResource) => {
    setWhatsAppComprobante(comprobante);
    setWhatsAppModalOpen(true);
  };

  const handleReview = (comprobante: ComprobanteResource) => {
    setRecoveryComprobante(comprobante);
    setRecoveryOpen(true);
  };

  const handleDownloadZip = async (comprobante: ComprobanteResource) => {
    try {
      const blob = await downloadComprobanteFile(comprobante.id, "zip");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${comprobante.numero}-SUNAT.zip`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      errorToast("No se pudo descargar el ZIP devuelto por el facturador.");
    }
  };

  const handleDownloadCdr = async (comprobante: ComprobanteResource) => {
    try {
      const blob = await downloadComprobanteFile(comprobante.id, "cdr-xml");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${comprobante.numero}-CDR.xml`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      let message = "No se pudo obtener el CDR del facturador.";
      const body = err?.response?.data;
      if (body instanceof Blob) {
        try {
          const parsed = JSON.parse(await body.text());
          message = parsed?.message || message;
        } catch {
          // Mantener el mensaje general si la respuesta no es JSON.
        }
      } else if (typeof body?.message === "string") {
        message = body.message;
      }
      errorToast(message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <TitleComponent
          title={InvoicingTitle}
          subtitle={InvoicingDescription}
          icon={InvoicingIconName as any}
        />
        <div className="grid w-full shrink-0 gap-2 sm:grid-cols-2 md:w-[760px]">
            <Button variant="outline" className="w-full whitespace-nowrap" onClick={() => setFreeModalOpen(true)}>
              <Plus className="mr-2 size-4" />
              Crear comprobante libre
            </Button>
            <Button className="w-full whitespace-nowrap" onClick={() => { setMasivoCuotaIds([]); setMasivoBusqueda(""); setMasivoResultados([]); setModalOpen(true); void cargarCuotasMasivas(); }}>
              <Send className="mr-2 size-4" />
              Emisión masiva
            </Button>
            <Button variant="outline" className="w-full whitespace-nowrap" onClick={() => navigate("/empresa-emisora")}>
              Configurar emisor
            </Button>
            <Button variant="outline" className="w-full whitespace-nowrap" onClick={handleReenviar}>
              <RefreshCcw className="mr-2 size-4" />
              Reenviar pendientes
            </Button>
            <Button variant="outline" className="w-full whitespace-nowrap" onClick={handleSincronizarFacturador} disabled={syncLoading}>
              <RefreshCcw className={`mr-2 size-4 ${syncLoading ? "animate-spin" : ""}`} />
              {syncLoading ? "Sincronizando..." : "Sincronizar facturas"}
            </Button>
        </div>
      </div>

      <div className="grid gap-3 rounded-lg border bg-card p-3 md:grid-cols-[minmax(220px,1fr)_auto_auto] md:items-end">
        <div className="flex items-center gap-2 rounded-md border px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => {
              setPage(1);
              setSearch(event.target.value);
            }}
            placeholder="Buscar por cliente, RUC o serie"
            className="border-0 bg-transparent focus-visible:ring-0"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="fecha-inicio-facturacion">Fecha inicio</Label>
          <Input id="fecha-inicio-facturacion" type="date" value={fechaInicio} max={fechaFin || undefined} onChange={(event) => { setPage(1); setFechaInicio(event.target.value); }} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="fecha-fin-facturacion">Fecha fin</Label>
          <Input id="fecha-fin-facturacion" type="date" value={fechaFin} min={fechaInicio || undefined} onChange={(event) => { setPage(1); setFechaFin(event.target.value); }} />
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Numero</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Estado SUNAT</TableHead>
              <TableHead>Notificación WhatsApp</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center">
                  Cargando...
                </TableCell>
              </TableRow>
            ) : comprobantes.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center">
                  Sin comprobantes
                </TableCell>
              </TableRow>
            ) : (
              comprobantes.map((comprobante) => (
                <TableRow key={comprobante.id}>
                  <TableCell className="font-semibold">
                    {comprobante.numero}
                  </TableCell>
                  <TableCell>
                    {comprobante.cliente ? getClientDisplayName(comprobante.cliente) : `${comprobante.receptor_nombre || "Receptor externo"} — ${comprobante.receptor_documento || "sin documento"}`}
                  </TableCell>
                  <TableCell>
                    {comprobante.tipo_documento === "F" ? "Factura" : "Boleta"}
                  </TableCell>
                  <TableCell>{comprobante.fecha_emision}</TableCell>
                  <TableCell>
                    {comprobante.moneda} {Number(comprobante.total).toFixed(2)}
                  </TableCell>
                  <TableCell>
                    <Badge title={comprobante.error_text || undefined} className={estadoColor[comprobante.estado] || ""}>
                      {comprobante.estado_label}
                    </Badge>
                    {(comprobante.error_text || comprobante.mensaje_facturador) && (
                      <p
                        className={`mt-1 max-w-56 truncate text-xs ${["M", "T", "U"].includes(comprobante.estado) ? "text-emerald-600" : "text-red-600"}`}
                        title={comprobante.error_text || comprobante.mensaje_facturador || undefined}
                      >
                        {comprobante.error_text || comprobante.mensaje_facturador}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        comprobante.estado_envio_cliente === "enviado"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                          : comprobante.estado_envio_cliente === "error"
                          ? "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30"
                          : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      }
                    >
                      {comprobante.estado_envio_cliente_label || "Pendiente de notificación"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <TooltipProvider delayDuration={100} disableHoverableContent>
                      <div className="flex justify-end items-center gap-1.5">
                        {/* 1. Ver PDF (Rojo) */}
                        <Tooltip disableHoverableContent>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              size="icon"
                              className="size-8 rounded-full bg-[#E53935] hover:bg-[#D32F2F] text-white shadow-xs hover:shadow-md transition-all duration-150 hover:scale-110 active:scale-95 border-0 p-0"
                              aria-label="Ver y descargar PDF"
                              onMouseLeave={(e) => e.currentTarget.blur()}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                handleOpenPdf(comprobante.id);
                              }}
                            >
                              <PdfIcon className="size-4.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={6} className="font-medium shadow-md pointer-events-none">
                            Ver PDF
                          </TooltipContent>
                        </Tooltip>

                        {/* 2. Enviar por WhatsApp (Verde) */}
                        <Tooltip disableHoverableContent>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              size="icon"
                              className="size-8 rounded-full bg-[#43A047] hover:bg-[#388E3C] text-white shadow-xs hover:shadow-md transition-all duration-150 hover:scale-110 active:scale-95 border-0 p-0"
                              aria-label="Enviar por WhatsApp"
                              onMouseLeave={(e) => e.currentTarget.blur()}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                handleOpenWhatsAppModal(comprobante);
                              }}
                            >
                              <WhatsAppIcon className="size-4 text-white" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={6} className="font-medium shadow-md pointer-events-none">
                            Enviar WhatsApp
                          </TooltipContent>
                        </Tooltip>

                        {/* 3. Revisar / Detalle / Estado (Azul) o Error (Rojo carmesí) */}
                        <Tooltip disableHoverableContent>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              size="icon"
                              className={`size-8 rounded-full text-white shadow-xs hover:shadow-md transition-all duration-150 hover:scale-110 active:scale-95 border-0 p-0 ${
                                comprobante.estado === "X"
                                  ? "bg-[#D32F2F] hover:bg-[#B71C1C] animate-pulse ring-2 ring-red-400"
                                  : "bg-[#1E88E5] hover:bg-[#1976D2]"
                              }`}
                              aria-label={comprobante.estado === "X" ? "Ver error y corregir factura" : "Revisar factura y respuesta SUNAT"}
                              onMouseLeave={(e) => e.currentTarget.blur()}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                handleReview(comprobante);
                              }}
                            >
                              {comprobante.estado === "X" ? (
                                <AlertCircle className="size-4 text-white" />
                              ) : (
                                <Info className="size-4 text-white" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={6} className="font-medium shadow-md pointer-events-none">
                            {comprobante.estado === "X" ? "Ver error y corregir" : "Detalle y respuesta API"}
                          </TooltipContent>
                        </Tooltip>

                        {(["R", "I", "V", "X"] as string[]).includes(comprobante.estado)
                          && !comprobante.comprobante_origen_id
                          && !comprobante.reemplazado && (
                          <Tooltip disableHoverableContent>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                disabled={reissueLoadingId === comprobante.id}
                                className="size-8 rounded-full bg-emerald-600 text-white shadow-xs transition-all hover:scale-110 hover:bg-emerald-700 active:scale-95 disabled:opacity-60"
                                aria-label="Crear factura nueva con correlativo nuevo"
                                onClick={() => handleCrearNuevaFactura(comprobante)}
                              >
                                <FilePlus2 className={`size-4 ${reissueLoadingId === comprobante.id ? "animate-pulse" : ""}`} />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6}>
                              {reissueLoadingId === comprobante.id ? "Creando factura nueva…" : "Crear factura nueva, contado y correlativo siguiente"}
                            </TooltipContent>
                          </Tooltip>
                        )}

                        {comprobante.cuenta_por_cobrar && (
                          <Tooltip disableHoverableContent>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                className="size-8 rounded-full bg-sky-600 text-white shadow-xs transition-all hover:scale-110 hover:bg-sky-700 active:scale-95"
                                aria-label="Ver cuenta por cobrar asociada"
                                onClick={() => openViewAccountDialog(comprobante)}
                              >
                                <Eye className="size-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6}>Ver cuenta por cobrar asociada</TooltipContent>
                          </Tooltip>
                        )}

                        {!comprobante.cuota_id && (
                          <Tooltip disableHoverableContent>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                className="size-8 rounded-full bg-violet-600 text-white shadow-xs transition-all hover:scale-110 hover:bg-violet-700 active:scale-95"
                                aria-label="Asignar a cuenta por cobrar"
                                onClick={() => openAssignAccountDialog(comprobante)}
                              >
                                <CircleDollarSign className="size-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6}>Asignar a cuenta por cobrar</TooltipContent>
                          </Tooltip>
                        )}

                        {["M", "T", "U"].includes(comprobante.estado) && (
                          <Tooltip disableHoverableContent>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                className="size-8 rounded-full bg-emerald-600 text-white shadow-xs transition-all hover:scale-110 hover:bg-emerald-700 active:scale-95"
                                aria-label="Descargar CDR SUNAT"
                                onClick={() => handleDownloadCdr(comprobante)}
                              >
                                <FileCheck2 className="size-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6}>Descargar CDR SUNAT</TooltipContent>
                          </Tooltip>
                        )}

                        {/* 4. Descargar ZIP SUNAT (Naranja) */}
                        {(comprobante.zip_path || ["M", "T"].includes(comprobante.estado)) && (
                          <Tooltip disableHoverableContent>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                className="size-8 rounded-full bg-[#FB8C00] hover:bg-[#F57C00] text-white shadow-xs hover:shadow-md transition-all duration-150 hover:scale-110 active:scale-95 border-0 p-0"
                                aria-label="Descargar archivo ZIP firmado SUNAT"
                                onMouseLeave={(e) => e.currentTarget.blur()}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  handleDownloadZip(comprobante);
                                }}
                              >
                                <ZipIcon className="size-4 text-white" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top" sideOffset={6} className="font-medium shadow-md pointer-events-none">
                              Descargar ZIP SUNAT
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TooltipProvider>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <DataTablePagination
        page={page}
        totalPages={totalPages}
        onPageChange={setPage}
        pageSize={pageSize}
        totalItems={totalItems}
        onPageSizeChange={setPageSize}
      />

      <WhatsAppComprobanteModal
        open={whatsAppModalOpen}
        onOpenChange={setWhatsAppModalOpen}
        comprobante={whatsAppComprobante}
        onSuccess={loadComprobantes}
      />

      <ComprobanteRecoveryDialog
        open={recoveryOpen}
        onOpenChange={setRecoveryOpen}
        comprobante={recoveryComprobante}
        onSuccess={loadComprobantes}
      />

      <Dialog open={freeModalOpen} onOpenChange={setFreeModalOpen}>
        <DialogContent className="max-h-[92vh] w-[94vw] overflow-hidden p-0 sm:max-w-[1100px]">
          <DialogHeader>
            <div className="border-b px-6 py-5">
              <DialogTitle>Crear comprobante libre</DialogTitle>
              <DialogDescription>
                Emite una factura o boleta para cualquier cliente registrado, sin asociarla a un contrato o cuota.
              </DialogDescription>
            </div>
          </DialogHeader>

          <div className="max-h-[calc(92vh-150px)] space-y-5 overflow-y-auto px-6 py-5">
            <section className="space-y-4 rounded-xl border bg-card/80 p-4 sm:p-5">
              <div className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Label className="text-sm font-semibold">Receptor del comprobante</Label>
                  <p className="mt-1 text-xs text-muted-foreground">Busca por nombre, RUC o DNI. No necesitas cargar toda la lista.</p>
                </div>
                <div className="flex w-full rounded-lg border bg-muted/40 p-1 text-xs sm:w-auto">
                  <button type="button" className={`flex-1 rounded-md px-3 py-2 transition ${freeRecipientMode === "registered" ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"}`} onClick={() => setFreeRecipientMode("registered")}>Cliente registrado</button>
                  <button type="button" className={`flex-1 rounded-md px-3 py-2 transition ${freeRecipientMode === "external" ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"}`} onClick={() => setFreeRecipientMode("external")}>RUC/DNI externo</button>
                </div>
              </div>

              {freeRecipientMode === "registered" ? (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={freeClientQuery}
                    placeholder="Buscar cliente por nombre, RUC o DNI..."
                    className="h-11 pl-9"
                    onFocus={() => setFreeClientPickerOpen(true)}
                    onChange={(event) => {
                      setFreeClientQuery(event.target.value);
                      setFreeForm((current) => ({ ...current, cliente_id: undefined }));
                      setFreeClientPickerOpen(true);
                    }}
                  />
                  {freeClientPickerOpen && (
                    <>
                      <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Cerrar resultados" onClick={() => setFreeClientPickerOpen(false)} />
                      <div className="absolute left-0 right-0 top-12 z-20 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-xl">
                        {freeClientsFiltered.length === 0 ? (
                          <p className="px-3 py-4 text-center text-sm text-muted-foreground">No se encontraron clientes.</p>
                        ) : freeClientsFiltered.map(({ cliente, ruc, ruta }) => (
                          <button
                            type="button"
                            key={cliente.id}
                            className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left hover:bg-accent"
                            onClick={() => {
                              setFreeForm((current) => ({ ...current, cliente_id: cliente.id }));
                              setFreeClientQuery(`${getClientDisplayName(cliente)} — ${ruc || "sin RUC"}`);
                              setFreeClientPickerOpen(false);
                            }}
                          >
                            <span className="min-w-0"><span className="block truncate text-sm font-medium">{getClientDisplayName(cliente)}</span><span className="block truncate text-xs text-muted-foreground">{ruta ? `${ruta} · ` : ""}RUC: {ruc || "Sin RUC"}</span></span>
                            {freeForm.cliente_id === cliente.id && <span className="text-primary">✓</span>}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {freeSelectedClient && !freeClientPickerOpen && <p className="mt-2 rounded-md bg-primary/5 px-3 py-2 text-xs text-primary">Seleccionado: <strong>{getClientDisplayName(freeSelectedClient.cliente)}</strong> · RUC {freeSelectedClient.ruc || "sin RUC"}</p>}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex gap-2 lg:col-span-1"><Input placeholder="RUC (11) o DNI (8)" value={freeForm.receptor_documento || ""} onChange={(event) => setFreeForm((current) => ({ ...current, receptor_documento: event.target.value.replace(/\D/g, "").slice(0, 11) }))} /><Button type="button" variant="outline" size="icon" onClick={lookupExternalDocument} disabled={externalLookupLoading} title="Consultar RUC o DNI">{externalLookupLoading ? "…" : <Search className="size-4" />}</Button></div>
                  <Input className="lg:col-span-2" placeholder="Razón social o nombre (opcional)" value={freeForm.receptor_nombre || ""} onChange={(event) => setFreeForm((current) => ({ ...current, receptor_nombre: event.target.value }))} />
                  <Input placeholder="Dirección (opcional)" value={freeForm.receptor_direccion || ""} onChange={(event) => setFreeForm((current) => ({ ...current, receptor_direccion: event.target.value }))} />
                </div>
              )}
              <p className="text-xs text-muted-foreground">Factura: RUC de 11 dígitos. Boleta: DNI de 8 o RUC de 11 dígitos.</p>
            </section>

            <section className="grid gap-3 rounded-xl border bg-card/80 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
              <div className="space-y-2"><Label>Tipo de comprobante</Label><select value={freeForm.tipo_documento} onChange={(event) => updateFreeTipoDocumento(event.target.value as TipoDocumento)} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="F">Factura</option><option value="B">Boleta</option></select></div>
              <div className="space-y-2"><Label>Serie</Label><Input value={freeForm.serie} onChange={(event) => setFreeForm((current) => ({ ...current, serie: event.target.value.toUpperCase() }))} /></div>
              <div className="space-y-2"><Label>Fecha de emisión</Label><Input type="date" value={freeForm.fecha_emision} max={new Date().toISOString().slice(0, 10)} onChange={(event) => setFreeForm((current) => ({ ...current, fecha_emision: event.target.value }))} /></div>
              <div className="space-y-2"><Label>Forma de pago</Label><div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm">Contado</div></div>
            </section>

            <div className="rounded-xl border bg-card/80 p-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Detalles del comprobante</h3>
                  <p className="text-xs text-muted-foreground">Los precios se registran con IGV incluido.</p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={addFreeDetail}><Plus className="mr-1 size-4" />Agregar detalle</Button>
              </div>
              <div className="space-y-3">
                {freeForm.detalles.map((detail, index) => (
                  <div key={index} className="grid gap-2 rounded-lg border bg-background/60 p-3 sm:grid-cols-[minmax(0,1fr)_100px_140px_175px_40px] sm:items-end">
                    <div className="space-y-1"><Label className="text-xs">Glosa / descripción</Label><Input value={detail.descripcion} onChange={(event) => updateFreeDetail(index, "descripcion", event.target.value)} placeholder="Servicio o producto" /></div>
                    <div className="space-y-1"><Label className="text-xs">Cantidad</Label><Input type="number" min="0.01" step="0.01" value={detail.cantidad} onChange={(event) => updateFreeDetail(index, "cantidad", Number(event.target.value))} /></div>
                    <div className="space-y-1"><Label className="text-xs">Precio unitario</Label><Input type="number" min="0.01" step="0.01" value={detail.precio_unitario} onChange={(event) => updateFreeDetail(index, "precio_unitario", Number(event.target.value))} /></div>
                    <div className="min-w-0 space-y-1"><Label className="text-xs">IGV</Label><select value={detail.tipo_igv || "10"} onChange={(event) => updateFreeDetail(index, "tipo_igv", event.target.value)} className="h-10 w-full min-w-0 rounded-md border bg-background px-2 text-xs whitespace-nowrap"><option value="10">Gravado 18%</option><option value="20">Exonerado</option><option value="30">Inafecto</option></select></div>
                    <Button type="button" variant="ghost" size="icon" disabled={freeForm.detalles.length === 1} onClick={() => removeFreeDetail(index)} title="Eliminar detalle"><Trash2 className="size-4 text-destructive" /></Button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t px-6 py-4">
            <Button variant="outline" onClick={() => setFreeModalOpen(false)}>Cancelar</Button>
            <Button onClick={submitComprobanteLibre} disabled={freeLoading}>{freeLoading ? "Emitiendo..." : "Crear y emitir"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="flex h-[92vh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]">
          <DialogHeader className="shrink-0 border-b px-8 pb-5 pt-7">
            <DialogTitle className="text-2xl">Emisión masiva desde cuentas por cobrar</DialogTitle>
            <DialogDescription>La descripción y el importe se generan desde cada cuota y su contrato.</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col space-y-4 overflow-y-auto px-8 py-5">
            <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border p-4">
              <div className="space-y-2"><Label htmlFor="serie-masiva">Serie de factura</Label><Input id="serie-masiva" className="w-32" value={masivoSerie} onChange={(event) => setMasivoSerie(event.target.value.toUpperCase())} /></div>
              <div className="min-w-[260px] flex-1 space-y-2"><Label htmlFor="buscar-cuota-masiva">Buscar cuotas</Label><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="buscar-cuota-masiva" className="pl-9" placeholder="Cliente, RUC, cuota, contrato, fecha o monto" value={masivoBusqueda} onChange={(event) => setMasivoBusqueda(event.target.value)} /></div></div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-muted-foreground">{masivoCuotasFiltradas.length} cuota(s) vencida(s) sin factura · máximo una por cliente · {masivoCuotasFiltradas.filter((cuota) => masivoCuotaIds.includes(cuota.id)).length} seleccionada(s)</p>
                <Button type="button" variant="outline" onClick={descargarCuotasExcel} disabled={masivoCuotasLoading || masivoCuotasDisponibles.length === 0}><Download className="mr-2 size-4" />Descargar Excel</Button>
                <Button type="button" variant="outline" onClick={() => setMasivoCuotaIds(todasLasCuotasSeleccionadas ? masivoCuotaIds.filter((id) => !masivoCuotasFiltradas.some((cuota) => cuota.id === id)) : [...new Set([...masivoCuotaIds, ...masivoCuotasFiltradas.map((cuota) => cuota.id)])])} disabled={masivoCuotasLoading || masivoCuotasFiltradas.length === 0}>{todasLasCuotasSeleccionadas ? "Deseleccionar resultados" : "Seleccionar resultados"}</Button>
              </div>
            </div>
            {masivoCuotasLoading ? <p className="py-10 text-center text-muted-foreground">Cargando cuentas por cobrar...</p> : (
              <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
                {masivoCuotasFiltradas.map((cuota) => {
                  const cliente = cuota.contrato.cliente;
                  const nombre = cliente.razon_social || cliente.nombre_comercial || cliente.nombre_cliente || cliente.dueno_nombre || `Cliente ${cliente.id}`;
                  return <div key={cuota.id} className="rounded-lg border p-3">
                    <label className="flex cursor-pointer items-start gap-3">
                      <Checkbox checked={masivoCuotaIds.includes(cuota.id)} onCheckedChange={() => toggleMasivoCuota(cuota.id)} />
                      <span className="min-w-0 flex-1"><span className="block font-semibold">{nombre}</span><span className="block text-sm text-muted-foreground">Cuota #{cuota.id} · Contrato {cuota.contrato.numero} · Vence {cuota.fecha_vencimiento}</span><span className="block text-sm font-medium">Saldo: S/ {Number(cuota.monto_pendiente).toFixed(2)}</span></span>
                    </label>
                    <Button size="sm" variant="outline" className="mt-3" onClick={() => void simularFacturaPdf(cuota)}><Eye className="mr-2 size-4" />Simular factura</Button>
                  </div>;
                })}
              </div>
            )}
            {masivoResultados.length > 0 && <section className="space-y-2 rounded-lg border p-4"><h3 className="font-semibold">Resultado de emisión</h3>{masivoResultados.map((item) => <div key={item.cuota.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm"><span>Cuota #{item.cuota.id} · Contrato {item.cuota.contrato.numero}: {item.error || item.comprobante?.numero || "Factura creada"}</span>{item.comprobante && <Button size="sm" variant="outline" onClick={() => void verPdfMasivo(item.comprobante!)}><Eye className="mr-2 size-4" />Ver PDF</Button>}</div>)}</section>}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t px-8 py-4"><Button variant="outline" onClick={() => setModalOpen(false)}>Cerrar</Button><Button onClick={() => void submitMasivo()} disabled={masivoEmitiendo || masivoCuotasSeleccionadas.length === 0}>{masivoEmitiendo ? "Generando facturas..." : `Generar ${masivoCuotasSeleccionadas.length} factura(s)`}</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(masivoPreview)} onOpenChange={(open) => { if (!open) { setMasivoPreview(null); setMasivoPreviewPdfUrl(null); } }}>
        <DialogContent className="flex h-[90vh] w-[92vw] max-w-[92vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[92vw]">
          <DialogHeader className="shrink-0 border-b px-6 py-4"><DialogTitle>Simulación PDF de factura</DialogTitle><DialogDescription>{masivoPreview ? `Cuota #${masivoPreview.id} · Contrato ${masivoPreview.contrato.numero}. Vista previa: no guarda ni emite comprobantes.` : "Generando vista previa..."}</DialogDescription></DialogHeader>
          <div className="min-h-0 flex-1 bg-muted/40 p-2">{masivoPreviewLoading ? <div className="grid h-full place-items-center text-muted-foreground">Generando PDF de simulación...</div> : masivoPreviewPdfUrl ? <iframe title="PDF de simulación de factura" src={masivoPreviewPdfUrl} className="h-full w-full rounded-md border bg-white" /> : <div className="grid h-full place-items-center text-muted-foreground">No se pudo cargar el PDF.</div>}</div>
        </DialogContent>
      </Dialog>

      <Dialog open={viewAccountOpen} onOpenChange={setViewAccountOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Cuenta por cobrar asociada</DialogTitle>
            <DialogDescription>
              Detalle de la cuenta vinculada a la factura {viewAccountComprobante?.numero}.
            </DialogDescription>
          </DialogHeader>
          {viewAccountComprobante?.cuenta_por_cobrar && (() => {
            const cuenta = viewAccountComprobante.cuenta_por_cobrar;
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Cuenta por cobrar</p>
                    <p className="mt-1 font-semibold">#{cuenta.id}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Situación</p>
                    <p className="mt-1 font-semibold capitalize">{cuenta.situacion}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Contrato</p>
                    <p className="mt-1 font-semibold">{cuenta.contrato_numero || `#${cuenta.contrato_id}`}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Cliente</p>
                    <p className="mt-1 truncate font-semibold" title={cuenta.cliente || undefined}>{cuenta.cliente || "—"}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Monto total</p>
                    <p className="mt-1 font-semibold">{viewAccountComprobante.moneda} {cuenta.monto_total.toFixed(2)}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Monto pagado</p>
                    <p className="mt-1 font-semibold">{viewAccountComprobante.moneda} {cuenta.monto_pagado.toFixed(2)}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Saldo pendiente</p>
                    <p className="mt-1 font-semibold">{viewAccountComprobante.moneda} {cuenta.monto_pendiente.toFixed(2)}</p>
                  </div>
                  <div className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">Vencimiento</p>
                    <p className="mt-1 font-semibold">{cuenta.fecha_vencimiento || "—"}</p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button variant="outline" onClick={() => setViewAccountOpen(false)}>Cerrar</Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={assignAccountOpen} onOpenChange={setAssignAccountOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Asignar factura a cuenta por cobrar</DialogTitle>
            <DialogDescription>
              Factura {assignAccountComprobante?.numero} por {assignAccountComprobante?.moneda} {Number(assignAccountComprobante?.total || 0).toFixed(2)}. {assignAccountComprobante?.cuota_id ? "Selecciona una nueva cuenta pendiente; se reemplazará el vínculo anterior." : "Selecciona una cuenta pendiente sin factura asignada."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Input
              value={assignAccountQuery}
              onChange={(event) => {
                setAssignAccountQuery(event.target.value);
                setAssignAccountPage(1);
              }}
              placeholder="Buscar por RUC, cliente o contrato"
            />
            {assignAccountLoading ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Cargando cuentas por cobrar…</p>
            ) : assignAccountCuotas.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">No hay cuentas pendientes disponibles.</p>
            ) : (
              <select
                value={assignAccountCuotaId}
                onChange={(event) => setAssignAccountCuotaId(event.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="">Selecciona una cuenta por cobrar</option>
                {assignAccountCuotas.map((cuota) => (
                  <option key={cuota.id} value={cuota.id}>
                    {`${cuota.situacion === "vencido" ? "Vencida" : "Pendiente"} · Contrato ${cuota.contrato?.numero || "-"} · ${getClientDisplayName(cuota.contrato?.cliente)} · RUC ${obtenerRucClienteCuenta(cuota.contrato?.cliente) || "sin RUC"} · Cuota ${cuota.id} · Vence ${cuota.fecha_vencimiento} · Saldo S/ ${Number(cuota.monto_pendiente).toFixed(2)}`}
                  </option>
                ))}
              </select>
            )}
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{assignAccountTotal} cuenta(s) disponible(s)</span>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" disabled={assignAccountLoading || assignAccountPage <= 1} onClick={() => setAssignAccountPage((page) => Math.max(1, page - 1))}>Anterior</Button>
                <span>{assignAccountPage} / {assignAccountLastPage}</span>
                <Button type="button" size="sm" variant="outline" disabled={assignAccountLoading || assignAccountPage >= assignAccountLastPage} onClick={() => setAssignAccountPage((page) => page + 1)}>Siguiente</Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">La asignación vincula la factura con la cuota seleccionada; no modifica su saldo pendiente.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAssignAccountOpen(false)} disabled={assignAccountSaving}>Cancelar</Button>
            <Button onClick={submitAssignAccount} disabled={assignAccountSaving || assignAccountLoading || !assignAccountCuotaId}>
              {assignAccountSaving ? "Asignando…" : "Asignar factura"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
