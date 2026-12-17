import { useEffect, useState } from "react";
import { Download, Eye, EyeOff, FileUp, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorToast, successToast } from "@/lib/core.function";
import {
  deleteContractDocument,
  downloadContractDocument,
  getContractDocuments,
  getContractCertificateData,
  saveContractCertificateData,
  uploadContractDocuments,
} from "../lib/contract.actions";
import type { ContratoDocumentoResource } from "../lib/contract.interface";

interface Props {
  contractId: number | null;
  contractNumber?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const formatSize = (bytes?: number | null) => {
  if (!bytes) return "Tamaño no disponible";
  if (bytes < 1024 * 1024) return Math.ceil(bytes / 1024) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
};

const categoryLabel: Record<ContratoDocumentoResource["categoria"], string> = {
  contrato: "Contrato",
  alta_servicio: "Alta de servicio",
  facturacion_electronica: "Facturación electrónica",
  certificado_digital: "Certificado digital",
};

export default function ContractDocumentsDialog({
  contractId,
  contractNumber,
  open,
  onOpenChange,
}: Props) {
  const [documents, setDocuments] = useState<ContratoDocumentoResource[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState<ContratoDocumentoResource["categoria"]>("alta_servicio");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [expirationDate, setExpirationDate] = useState("");
  const [savingExpiry, setSavingExpiry] = useState(false);

  useEffect(() => {
    if (!open || !contractId) return;
    setLoading(true);
    Promise.all([getContractDocuments(contractId), getContractCertificateData(contractId)])
      .then(([loadedDocuments, certificate]) => {
        setDocuments(loadedDocuments);
        const savedCertificate = loadedDocuments.find((document) => document.categoria === "certificado_digital");
        setExpirationDate(certificate.fecha_vencimiento || savedCertificate?.fecha_vencimiento || "");
        setPin(certificate.pin || savedCertificate?.pin || "");
      })
      .catch(() => errorToast("No se pudieron cargar los documentos."))
      .finally(() => setLoading(false));
  }, [contractId, open]);

  const handleSaveExpiry = async () => {
    if (!contractId || !expirationDate) return;
    setSavingExpiry(true);
    try {
      await saveContractCertificateData(contractId, expirationDate, pin);
      successToast("Fecha de vencimiento y PIN guardados correctamente.");
    } catch (error: any) {
      errorToast(error?.response?.data?.message || "No se pudieron guardar la fecha y el PIN.");
    } finally {
      setSavingExpiry(false);
    }
  };

  const handleUpload = async () => {
    if (!contractId || selectedFiles.length === 0) return;
    setUploading(true);
    try {
      const uploaded = await uploadContractDocuments(contractId, selectedFiles, {
        categoria: category,
        pin: category === "certificado_digital" ? pin : undefined,
        fecha_vencimiento: category === "certificado_digital" ? expirationDate : undefined,
      });
      setDocuments((current) => [...uploaded, ...current]);
      setSelectedFiles([]);
      setPin("");
      setShowPin(false);
      setExpirationDate("");
      successToast("Documentos subidos correctamente.");
    } catch (error: any) {
      errorToast(error?.response?.data?.message || "No se pudieron subir los documentos.");
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (document: ContratoDocumentoResource) => {
    try {
      const blob = await downloadContractDocument(document.id);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = document.nombre_original;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      errorToast("No se pudo descargar el documento.");
    }
  };

  const handleDelete = async (document: ContratoDocumentoResource) => {
    if (!window.confirm("¿Eliminar \"" + document.nombre_original + "\"?")) return;
    try {
      await deleteContractDocument(document.id);
      setDocuments((current) => current.filter((item) => item.id !== document.id));
      successToast("Documento eliminado.");
    } catch {
      errorToast("No se pudo eliminar el documento.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-2rem)]">
        <DialogHeader className="min-w-0 shrink-0 border-b px-4 py-4 pr-12 text-left sm:px-6">
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="h-5 w-5 text-primary" />
            Subir documentos
          </DialogTitle>
          <DialogDescription className="break-words pr-2">
            Adjunta el alta y cualquier otro documento del contrato {contractNumber || ""}.
            El cliente podrá consultarlos desde su portal.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 min-w-0 w-full flex-1 space-y-5 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="grid min-w-0 gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="min-w-0">
              <label className="text-sm font-semibold">Categoría del documento</label>
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value as ContratoDocumentoResource["categoria"])}
                className="mt-1 h-10 w-full min-w-0 max-w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="alta_servicio">Alta de servicio</option>
                <option value="facturacion_electronica">Alta de facturación electrónica</option>
                <option value="certificado_digital">Certificado digital</option>
                <option value="contrato">Contrato (reemplaza el PDF generado en el portal)</option>
              </select>
            </div>
            {category === "certificado_digital" && (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="text-sm font-semibold">PIN del certificado</label>
                  <div className="relative mt-1">
                    <input
                      type={showPin ? "text" : "password"}
                      value={pin}
                      onChange={(event) => setPin(event.target.value)}
                      aria-label="PIN del certificado"
                      className="h-10 w-full rounded-md border bg-background px-3 pr-10 text-sm"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={showPin ? "Ocultar PIN" : "Mostrar PIN"}
                      aria-pressed={showPin}
                      title={showPin ? "Ocultar PIN" : "Mostrar PIN"}
                      onClick={() => setShowPin((visible) => !visible)}
                      className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="text-sm font-semibold">Fecha de vencimiento</label>
                  <input type="date" value={expirationDate} onChange={(event) => setExpirationDate(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm" />
                </div>
              </div>
            )}
            {category === "certificado_digital" && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">Guarda la vigencia y el PIN sin adjuntar el certificado.</p>
                <Button type="button" variant="outline" onClick={handleSaveExpiry} disabled={!expirationDate || savingExpiry}>
                  {savingExpiry && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Guardar PIN y fecha
                </Button>
              </div>
            )}
          </div>

          <label className="flex min-h-32 w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 p-5 text-center hover:bg-primary/10">
            <FileUp className="h-8 w-8 text-primary" />
            <span className="font-semibold">Seleccionar documentos</span>
            <span className="text-xs text-muted-foreground">
              Puedes seleccionar varios archivos (máximo 50 MB cada uno).
            </span>
            <input
              type="file"
              multiple
              className="sr-only"
              accept={category === "contrato" ? undefined : ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.jpg,.jpeg,.png,.webp,.zip,.pfx,.p12,.pem,.cer,.crt"}
              onChange={(event) => setSelectedFiles(Array.from(event.target.files || []))}
            />
          </label>

          {selectedFiles.length > 0 && (
            <div className="min-w-0 space-y-2 rounded-lg border p-3">
              <p className="text-sm font-semibold">Pendientes de subir</p>
              {selectedFiles.map((file) => (
                <div key={file.name + "-" + file.size} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{file.name}</span>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setSelectedFiles((files) => files.filter((item) => item !== file))}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="min-w-0 space-y-2">
            <p className="text-sm font-semibold">Documentos disponibles</p>
            {loading ? (
              <p className="text-sm text-muted-foreground">Cargando documentos...</p>
            ) : documents.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                Aún no hay documentos cargados para este contrato.
              </p>
            ) : (
              documents.map((document) => (
                <div key={document.id} className="flex w-full min-w-0 items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{document.nombre_original}</p>
                    <p className="text-xs text-muted-foreground">{categoryLabel[document.categoria]} · {formatSize(document.tamanio)}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="outline" size="icon" title="Descargar" onClick={() => handleDownload(document)}>
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="outline" size="icon" title="Eliminar" onClick={() => handleDelete(document)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {selectedFiles.length > 0 && (
          <DialogFooter className="shrink-0 border-t bg-background px-4 py-3 sm:px-6">
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-muted-foreground">
                {selectedFiles.length} archivo{selectedFiles.length === 1 ? "" : "s"} seleccionado{selectedFiles.length === 1 ? "" : "s"}
              </span>
              <Button type="button" className="w-full sm:w-auto" onClick={handleUpload} disabled={uploading}>
                {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
                {uploading ? "Subiendo..." : "Subir seleccionados"}
              </Button>
            </div>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
