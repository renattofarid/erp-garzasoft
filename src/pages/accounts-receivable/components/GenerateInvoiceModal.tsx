import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  Upload,
  Send,
  FileCheck,
  ShieldCheck,
  Building2,
  Hash,
  Calendar,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CuentasPorCobrarResource } from "../lib/accounts-receivable.interface";
import { api } from "@/lib/config";
import { errorToast, successToast } from "@/lib/core.function";
import { format } from "date-fns";
import { extractInvoicePdf, InvoicePdfData } from "../lib/invoicePdfParser";

interface GenerateInvoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cuota: CuentasPorCobrarResource | null;
  onSuccess: () => void;
}

interface CorrelativoData {
  serie: string;
  ultimo_correlativo: string;
  siguiente_correlativo: string;
  facturador?: {
    id?: number;
    modo?: string;
    ruc?: string;
    razon_social?: string;
  };
}

const formatCorrelativo = (value: string | number) => String(value).replace(/\D/g, "").slice(0, 8).padStart(8, "0");

interface SistemaDetalleFactura {
  contrato_producto_modulo_id: number;
  producto_id: number;
  modulo_id: number;
  descripcion: string;
  precio_unitario: number;
}

const formatoMoneda = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function crearDetallesPorModulo(cuota: CuentasPorCobrarResource): SistemaDetalleFactura[] {
  const fecha = cuota.fecha_vencimiento?.slice(0, 10) || "";
  const [year, month] = fecha.split("-");
  const nombreMes = year && month
    ? new Intl.DateTimeFormat("es-PE", { month: "long", timeZone: "UTC" })
        .format(new Date(`${year}-${month}-01T00:00:00Z`))
        .toLocaleUpperCase("es-PE")
    : "PERIODO ACTUAL";
  const periodicidad = cuota.contrato?.periodicidad_cuota === "anual" ? "ANUAL" : "MENSUAL";

  return (cuota.contrato?.contrato_producto_modulos || [])
    .map((item) => {
      const nombreModulo = item.modulo?.nombre || item.producto?.nombre || item.producto?.name || `MÓDULO ${item.modulo_id}`;
      const plantilla = item.modulo?.descripcion_comprobante?.trim()
        || `CUOTA ${periodicidad} DE {MES} {AÑO} POR USO DE MÓDULO DE ${nombreModulo}`;
      return {
        contrato_producto_modulo_id: item.id,
        producto_id: item.producto_id,
        modulo_id: item.modulo_id,
        descripcion: plantilla
          .replace(/\{MES\}/gi, nombreMes)
          .replace(/\{AÑO\}|\{ANIO\}/gi, year || "")
          .replace(/\{MODULO\}/gi, nombreModulo)
          .trim()
          .toLocaleUpperCase("es-PE"),
        precio_unitario: Number(item.precio || 0),
      };
    })
    .filter((item) => item.precio_unitario > 0);
}

export function GenerateInvoiceModal({
  open,
  onOpenChange,
  cuota,
  onSuccess,
}: GenerateInvoiceModalProps) {
  const [activeMode, setActiveMode] = useState<"sistema" | "manual">("sistema");
  const [loadingCorrelativo, setLoadingCorrelativo] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Datos Correlativo Facturador
  const [correlativoInfo, setCorrelativoInfo] = useState<CorrelativoData | null>(null);
  const correlativoRequestId = useRef(0);

  // Formulario Modo Sistema
  const [sistemaSerie, setSistemaSerie] = useState("F010");
  const [sistemaCorrelativo, setSistemaCorrelativo] = useState("");
  const [sistemaDescripcion, setSistemaDescripcion] = useState("");
  const [sistemaDetalles, setSistemaDetalles] = useState<SistemaDetalleFactura[]>([]);
  const [sistemaFechaEmision, setSistemaFechaEmision] = useState(
    format(new Date(), "yyyy-MM-dd")
  );

  // Formulario Modo Manual (PDF)
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [manualSerie, setManualSerie] = useState("F010");
  const [manualCorrelativo, setManualCorrelativo] = useState("");
  const [manualFechaEmision, setManualFechaEmision] = useState(
    format(new Date(), "yyyy-MM-dd")
  );
  const [manualMontoTotal, setManualMontoTotal] = useState("");
  const [manualInvoice, setManualInvoice] = useState<InvoicePdfData | null>(null);
  const [readingPdf, setReadingPdf] = useState(false);

  // Cargar información del correlativo al abrir el modal
  useEffect(() => {
    if (open && cuota) {
      setSistemaFechaEmision(format(new Date(), "yyyy-MM-dd"));
      const [year, month, day] = cuota.fecha_vencimiento.slice(0, 10).split("-");
      setSistemaDescripcion(
        `Cuota del contrato ${cuota.contrato?.numero} - vencimiento ${day}/${month}/${year}`
      );
      setSistemaDetalles(crearDetallesPorModulo(cuota));
      setManualFechaEmision(format(new Date(), "yyyy-MM-dd"));
      setManualMontoTotal(Number(cuota.monto_pendiente || cuota.monto_total || 0).toFixed(2));
      setPdfFile(null);
      setManualInvoice(null);

      fetchSiguienteCorrelativo("F010");
    }
  }, [open, cuota]);

  const fetchSiguienteCorrelativo = async (serie: string) => {
    const serieNormalizada = serie.trim().toUpperCase();
    const requestId = ++correlativoRequestId.current;
    setSistemaSerie(serieNormalizada);
    setSistemaCorrelativo("");

    if (!/^F\d{3}$/.test(serieNormalizada)) {
      setCorrelativoInfo(null);
      setLoadingCorrelativo(false);
      return;
    }

    try {
      setLoadingCorrelativo(true);
      const res = await api.get("cuotas/siguiente-correlativo", {
        params: { tipo_documento: "F", serie: serieNormalizada },
      });

      const info: CorrelativoData = res.data?.data;
      if (requestId !== correlativoRequestId.current) return;
      setCorrelativoInfo(info);
      setSistemaSerie(info.serie || serieNormalizada);
      setSistemaCorrelativo(formatCorrelativo(info.siguiente_correlativo || "00000001"));
    } catch {
      if (requestId === correlativoRequestId.current) {
        setCorrelativoInfo(null);
        setSistemaCorrelativo("");
      }
    } finally {
      if (requestId === correlativoRequestId.current) setLoadingCorrelativo(false);
    }
  };

  const handlePdfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      errorToast("Seleccione un archivo en formato PDF.");
      return;
    }

    setPdfFile(file);
    setManualInvoice(null);
    setReadingPdf(true);
    try {
      const extracted = await extractInvoicePdf(file);
      setManualInvoice(extracted);
      setManualSerie(extracted.serie);
      setManualCorrelativo(extracted.correlativo);
      setManualFechaEmision(extracted.fechaEmision);
      setManualMontoTotal(extracted.total.toFixed(2));
      successToast(`Factura leída: ${extracted.detalles.length} concepto(s), total ${extracted.moneda} ${extracted.total.toFixed(2)}.`);
    } catch (err: any) {
      setPdfFile(null);
      errorToast(err?.message || "No se pudieron extraer los datos del PDF. Verifique que sea una factura legible.");
      e.target.value = "";
    } finally {
      setReadingPdf(false);
    }
  };

  const handleSubmitSistema = async () => {
    if (!cuota) return;

    try {
      setSubmitting(true);
      const payload = {
        modo: "sistema",
        serie: sistemaSerie,
        fecha_emision: sistemaFechaEmision,
        descripcion: sistemaDescripcion,
        detalles: sistemaDetalles.map(({ contrato_producto_modulo_id, descripcion }) => ({
          contrato_producto_modulo_id,
          descripcion,
        })),
      };

      const res = await api.post(`cuotas/${cuota.id}/generar-factura`, payload);
      successToast(res.data?.message || "Factura generada exitosamente en el facturador.");
      onOpenChange(false);
      onSuccess();
    } catch (err: any) {
      errorToast(err?.response?.data?.message || "No se pudo generar la factura.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitManual = async () => {
    if (!cuota) return;

    const correlativoFormateado = formatCorrelativo(manualCorrelativo);
    if (!manualSerie || !manualCorrelativo || correlativoFormateado === "00000000") {
      errorToast("Ingrese la serie y el correlativo de la factura.");
      return;
    }

    try {
      setSubmitting(true);
      const formData = new FormData();
      formData.append("modo", "manual");
      formData.append("serie", manualSerie.toUpperCase());
      formData.append("correlativo", correlativoFormateado);
      formData.append("fecha_emision", manualFechaEmision);
      formData.append("monto_total", manualMontoTotal);
      if (manualInvoice) {
        formData.append("tipo_documento", manualInvoice.tipoDocumento);
        formData.append("moneda", manualInvoice.moneda);
        formData.append("forma_pago", manualInvoice.formaPago);
        formData.append("subtotal", String(manualInvoice.subtotal));
        formData.append("igv", String(manualInvoice.igv));
        formData.append("receptor_documento", manualInvoice.documentoReceptor);
        formData.append("receptor_nombre", manualInvoice.receptor);
        formData.append("receptor_direccion", manualInvoice.direccionReceptor);
        formData.append("detalles", JSON.stringify(manualInvoice.detalles));
        formData.append("metadata_pdf", JSON.stringify({
          emisor: manualInvoice.emisor,
          ruc_emisor: manualInvoice.rucEmisor,
          direccion_emisor: manualInvoice.direccionEmisor,
          inafecta: manualInvoice.inafecta,
          exonerada: manualInvoice.exonerada,
          total_en_letras: manualInvoice.totalEnLetras,
          detalles: manualInvoice.detalles,
        }));
      }

      if (pdfFile) {
        formData.append("pdf_file", pdfFile);
      }

      const res = await api.post(`cuotas/${cuota.id}/generar-factura`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      successToast(res.data?.message || "Factura manual cargada y vinculada.");
      onOpenChange(false);
      onSuccess();
    } catch (err: any) {
      errorToast(err?.response?.data?.message || "No se pudo vincular la factura manual.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!cuota) return null;

  const cliente = cuota.contrato?.cliente;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] p-6 gap-4">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold">
                Emisión de Factura Electrónica
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Contrato <strong className="text-foreground">{cuota.contrato?.numero}</strong> • {cliente?.razon_social || cliente?.nombre_comercial} • Monto S/. {Number(cuota.monto_pendiente || cuota.monto_total || 0).toFixed(2)}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs value={activeMode} onValueChange={(v) => setActiveMode(v as any)} className="w-full">
          <TabsList className="grid grid-cols-2 w-full h-11 p-1 bg-muted/70">
            <TabsTrigger value="sistema" className="text-xs font-bold gap-2">
              <Send className="h-4 w-4 text-amber-500" />
              <span>Generar con Facturador (Sistema)</span>
            </TabsTrigger>

            <TabsTrigger value="manual" className="text-xs font-bold gap-2">
              <Upload className="h-4 w-4 text-blue-500" />
              <span>Subir PDF Manual</span>
            </TabsTrigger>
          </TabsList>

          {/* MODO 1: GENERAR CON FACTURADOR AUTOMÁTICO DE GARZASOFT */}
          <TabsContent value="sistema" className="space-y-4 pt-4 outline-none">
            <div className="rounded-xl bg-muted/40 p-3.5 border border-border/70 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Building2 className="h-4 w-4 text-primary" />
                  <span>Emisor Activo:</span>
                  <span className="font-bold">{correlativoInfo?.facturador?.razon_social || "Garzasoft Facturador"}</span>
                </div>
                <Badge
                  variant="outline"
                  className={
                    correlativoInfo?.facturador?.modo === "produccion"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] uppercase font-bold"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] uppercase font-bold"
                  }
                >
                  <ShieldCheck className="h-3 w-3 mr-1" />
                  Modo: {correlativoInfo?.facturador?.modo || "Producción"}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                <div className="flex justify-between p-2 rounded-lg bg-background border border-border/50">
                  <span className="text-muted-foreground">Último Correlativo Emitido:</span>
                  <strong className="font-mono text-foreground">
                    {loadingCorrelativo ? "Cargando..." : (correlativoInfo?.ultimo_correlativo ?? "—")}
                  </strong>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-background border border-border/50">
                  <span className="text-muted-foreground">Siguiente Correlativo:</span>
                  <strong className="font-mono text-emerald-600 font-bold">
                    {loadingCorrelativo ? "Cargando..." : (correlativoInfo?.siguiente_correlativo ?? "—")}
                  </strong>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <Hash className="h-3.5 w-3.5 text-muted-foreground" /> Serie
                </Label>
                <Input
                  value={sistemaSerie}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setSistemaSerie(val);
                    fetchSiguienteCorrelativo(val);
                  }}
                  className="h-9 font-mono text-xs uppercase"
                  placeholder="F010"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <Hash className="h-3.5 w-3.5 text-muted-foreground" /> Correlativo a Generar
                </Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={sistemaCorrelativo}
                  readOnly
                  className="h-9 font-mono text-xs font-bold text-emerald-600"
                  placeholder="Esperando correlativo"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-muted-foreground" /> Fecha Emisión
                </Label>
                <Input
                  type="date"
                  value={sistemaFechaEmision}
                  onChange={(e) => setSistemaFechaEmision(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Descripción del comprobante</Label>
              {sistemaDetalles.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-border">
                  <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-3 bg-muted/50 px-3 py-2 text-[11px] font-semibold text-muted-foreground">
                    <span>Detalle por módulo</span>
                    <span className="text-right">Importe</span>
                  </div>
                  <div className="max-h-52 divide-y overflow-y-auto">
                    {sistemaDetalles.map((detalle, index) => (
                      <div key={detalle.contrato_producto_modulo_id} className="grid grid-cols-[minmax(0,1fr)_100px] items-center gap-3 p-2.5">
                        <Textarea
                          value={detalle.descripcion}
                          onChange={(event) => setSistemaDetalles((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, descripcion: event.target.value } : item))}
                          maxLength={250}
                          rows={2}
                          className="min-h-14 resize-y text-xs"
                          aria-label={`Descripción del módulo ${index + 1}`}
                        />
                        <span className="text-right font-mono text-xs font-semibold">S/. {formatoMoneda.format(detalle.precio_unitario)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between border-t bg-muted/30 px-3 py-2 text-xs font-semibold">
                    <span>Total según módulos del contrato</span>
                    <span className="font-mono">S/. {formatoMoneda.format(sistemaDetalles.reduce((total, detalle) => total + detalle.precio_unitario, 0))}</span>
                  </div>
                </div>
              ) : (
                <Textarea
                  value={sistemaDescripcion}
                  onChange={(e) => setSistemaDescripcion(e.target.value)}
                  maxLength={255}
                  rows={2}
                  className="min-h-16 resize-y text-xs"
                  placeholder="Descripción que aparecerá en la factura"
                />
              )}
              <p className="text-[11px] text-muted-foreground">
                {sistemaDetalles.length > 0
                  ? "Cada módulo genera un detalle y usa el precio registrado en el contrato."
                  : "Puedes editar la descripción antes de emitir la factura."}
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleSubmitSistema}
                disabled={submitting || loadingCorrelativo || !/^F\d{3}$/.test(sistemaSerie) || !sistemaCorrelativo}
                className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Emitiendo a SUNAT...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" /> Generar y Emitir Factura
                  </>
                )}
              </Button>
            </DialogFooter>
          </TabsContent>

          {/* MODO 2: SUBIR FACTURA MANUALMENTE (PDF) CON LECTURA AUTOMÁTICA */}
          <TabsContent value="manual" className="space-y-4 pt-4 outline-none">
            <div className="space-y-2">
              <label className="border-2 border-dashed border-border rounded-xl p-5 text-center cursor-pointer hover:border-primary transition-colors bg-muted/20 flex flex-col items-center justify-center min-h-[120px]">
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={handlePdfChange}
                />
                {readingPdf ? <Loader2 className="h-7 w-7 text-primary mb-1.5 animate-spin" /> : <Upload className="h-7 w-7 text-muted-foreground mb-1.5" />}
                <p className="text-xs font-bold text-foreground">
                  {pdfFile ? pdfFile.name : "Haz clic o arrastra tu archivo PDF de la Factura"}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {readingPdf ? "Leyendo datos, conceptos e importes del PDF..." : pdfFile ? `PDF seleccionado (${(pdfFile.size / 1024).toFixed(1)} KB)` : "Formato soportado: PDF oficial (SUNAT / Garzasoft)"}
                </p>
              </label>
            </div>

            {manualInvoice && (
              <div className="max-h-56 space-y-2 overflow-auto rounded-lg border bg-muted/20 p-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Datos extraídos del comprobante</div>
                <p><strong>Comprobante:</strong> {manualInvoice.tipoDocumento}{manualInvoice.serie}-{manualInvoice.correlativo} · <strong>Fecha:</strong> {manualInvoice.fechaEmision} · <strong>Moneda:</strong> {manualInvoice.moneda}</p>
                <p><strong>Emisor:</strong> {manualInvoice.emisor} · RUC {manualInvoice.rucEmisor || "no detectado"} · {manualInvoice.direccionEmisor}</p>
                <p><strong>Receptor:</strong> {manualInvoice.receptor} · {manualInvoice.documentoReceptor || "sin documento"} · <strong>Dirección:</strong> {manualInvoice.direccionReceptor || "No consignada"}</p>
                <p><strong>Forma de pago:</strong> {manualInvoice.formaPago === "D" ? "Crédito" : "Contado"}</p>
                <div className="divide-y rounded border bg-background">
                  {manualInvoice.detalles.map((detail, index) => (
                    <div key={`${index}-${detail.descripcion}`} className="grid grid-cols-[1fr_auto] gap-2 p-2">
                      <span><strong>{index + 1}. {detail.descripcion}</strong><br />{detail.cantidad} {detail.unidad} · V.U. {detail.valor_unitario.toFixed(2)} · P.U. {detail.precio_unitario.toFixed(2)} · Dscto. {detail.descuento.toFixed(2)} · IGV {detail.igv.toFixed(2)}</span>
                      <span className="self-center font-mono">{manualInvoice.moneda} {detail.subtotal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                <p className="text-right">Gravada {manualInvoice.subtotal.toFixed(2)} · IGV {manualInvoice.igv.toFixed(2)} · Inafecta {manualInvoice.inafecta.toFixed(2)} · Exonerada {manualInvoice.exonerada.toFixed(2)} · <strong>Total {manualInvoice.moneda} {manualInvoice.total.toFixed(2)}</strong></p>
                {manualInvoice.totalEnLetras && <p><strong>En letras:</strong> {manualInvoice.totalEnLetras}</p>}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Serie Factura</Label>
                <Input
                  value={manualSerie}
                  onChange={(e) => setManualSerie(e.target.value.toUpperCase())}
                  className="h-9 font-mono text-xs uppercase"
                  placeholder="F010"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Correlativo</Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={manualCorrelativo}
                  onChange={(e) => setManualCorrelativo(e.target.value.replace(/\D/g, "").slice(0, 8))}
                  onBlur={() => setManualCorrelativo((current) => current ? formatCorrelativo(current) : current)}
                  className="h-9 font-mono text-xs font-bold text-foreground"
                  placeholder="00015440"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Fecha Emisión</Label>
                <Input
                  type="date"
                  value={manualFechaEmision}
                  onChange={(e) => setManualFechaEmision(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Monto Total S/.</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={manualMontoTotal}
                  onChange={(e) => setManualMontoTotal(e.target.value)}
                  className="h-9 font-mono text-xs font-bold"
                  placeholder="240.00"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleSubmitManual}
                disabled={submitting || readingPdf}
                className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Guardando...
                  </>
                ) : (
                  <>
                    <FileCheck className="h-4 w-4" /> Vincular Factura Manual
                  </>
                )}
              </Button>
            </DialogFooter>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
