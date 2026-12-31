"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader } from "lucide-react";
import {
  CuentasPorCobrarSchema,
  cuentasPorCobrarSchemaCreate,
  cuentasPorCobrarSchemaUpdate,
} from "../lib/accounts-receivable.schema";
import { DatePickerFormField } from "@/components/DatePickerFormField";
import { FormSelect } from "@/components/FormSelect";
import { useAllContracts } from "@/pages/contract/lib/contract.hook";
import FormSkeleton from "@/components/FormSkeleton";
import { format, parse } from "date-fns";
import { getClientDisplayName } from "@/pages/client/lib/client.interface";
import { prodAssetURL } from "@/lib/config";

interface CuentasPorCobrarFormProps {
  defaultValues: Partial<CuentasPorCobrarSchema>;
  onSubmit: (data: CuentasPorCobrarSchema) => void;
  onCancel?: () => void;
  isSubmitting?: boolean;
  mode?: "create" | "update";
  onRevertPayment?: () => void;
}

export const CuentasPorCobrarForm = ({
  onCancel,
  defaultValues,
  onSubmit,
  isSubmitting = false,
  mode = "create",
  onRevertPayment,
}: CuentasPorCobrarFormProps) => {
  const { data: contracts, isLoading } = useAllContracts();
  const canEditPendingAmount = mode === "update"
    && defaultValues.situacion === "pendiente"
    && (defaultValues.pagos_cuota?.length || 0) === 0;

  const getComprobanteType = (url?: string | null) => {
    if (!url) return "unknown";

    const cleanUrl = url.split("?")[0].toLowerCase();

    if (cleanUrl.endsWith(".pdf")) return "pdf";
    if (
      cleanUrl.endsWith(".png") ||
      cleanUrl.endsWith(".jpg") ||
      cleanUrl.endsWith(".jpeg") ||
      cleanUrl.endsWith(".webp")
    ) {
      return "image";
    }

    return "unknown";
  };

  const resolveComprobanteUrl = (path?: string | null) => {
    if (!path) return "";

    if (/^https?:\/\//i.test(path)) {
      return path;
    }

    const normalizedPath = path.replace(/\\/g, "/");
    const publicStorageMarker = "/storage/app/public/";

    if (normalizedPath.includes(publicStorageMarker)) {
      const [, relativePath = ""] = normalizedPath.split(publicStorageMarker);
      return `${prodAssetURL}/storage/${relativePath}`.replace(/([^:]\/)\/+/g, "$1");
    }

    if (normalizedPath.startsWith("storage/")) {
      return `${prodAssetURL}/${normalizedPath}`.replace(/([^:]\/)\/+/g, "$1");
    }

    if (
      normalizedPath.startsWith("comprobantes/") ||
      normalizedPath.startsWith("/comprobantes/")
    ) {
      return `${prodAssetURL}/storage/${normalizedPath.replace(/^\/+/, "")}`.replace(
        /([^:]\/)\/+/g,
        "$1"
      );
    }

    return normalizedPath;
  };

  const form = useForm<CuentasPorCobrarSchema>({
    resolver: zodResolver(
      mode === "create"
        ? cuentasPorCobrarSchemaCreate
        : cuentasPorCobrarSchemaUpdate
    ),
    defaultValues: {
      contrato_id: 0,
      monto: 0,
      fecha_vencimiento: "",
      fecha_pago: null,
      situacion: "pendiente",
      ...defaultValues,
    },
    mode: "onChange",
  });

  if (isLoading) return <FormSkeleton />;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 w-full">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-modal rounded-lg">
          {mode !== "update" && (
          <FormSelect
            control={form.control}
            name="contrato_id"
            label="Contrato"
            placeholder="Selecciona un contrato"
            options={
              contracts?.map((contract) => ({
                label: `${contract.numero} - ${getClientDisplayName(
                  contract.cliente
                )}`,
                value: contract.id,
              })) || []
            }
          />
          )}

          <FormField
            control={form.control}
            name="monto"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Monto</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    disabled={mode === "update" && !canEditPendingAmount}
                    {...field}
                    onChange={(e) => field.onChange(Number(e.target.value))}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {mode !== "update" && <>
          <DatePickerFormField
            control={form.control}
            name="fecha_vencimiento"
            label="Fecha de Vencimiento"
            placeholder="Selecciona una fecha"
            captionLayout="dropdown"
            dateFormat="dd/MM/yyyy"
          />

          <DatePickerFormField
            control={form.control}
            name="fecha_pago"
            label="Fecha de Pago"
            placeholder="Selecciona una fecha (opcional)"
            captionLayout="dropdown"
            dateFormat="dd/MM/yyyy"
          />

          <FormSelect
            control={form.control}
            name="situacion"
            label="Situación"
            placeholder="Selecciona la situación"
            options={[
              { label: "Pendiente", value: "pendiente" },
              { label: "Pagado", value: "pagado" },
              { label: "Vencido", value: "vencido" },
            ]}
          />
          </>}
        </div>

        {mode === "update" && (
          <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            {canEditPendingAmount
              ? "Solo puedes modificar el monto de esta cuota pendiente."
              : "El monto solo se puede editar en cuotas pendientes que no tengan pagos ni factura asociada."}
          </p>
        )}

      {defaultValues.pagos_cuota &&
  defaultValues.pagos_cuota.length > 0 &&
  mode === "update" && (
    <div className="p-6 bg-modal rounded-xl shadow-lg border">
      <h3 className="font-semibold text-lg text-primary mb-4 flex items-center gap-2">
        <svg
          className="w-6 h-6 text-green-500"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4l3 3m6 1a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        Cuotas pagadas
      </h3>
      {/* SCROLL AGREGADO AQUÍ */}
      <ul className="space-y-4 overflow-y-auto max-h-[290px] pr-2">
        {defaultValues.pagos_cuota.map((pago) => (
          (() => {
            const comprobanteUrl = resolveComprobanteUrl(pago.comprobante);

            return (
          <li
            key={pago.id}
            className="bg-modal rounded-md px-4 py-3 border border-gray-200 space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col md:flex-row md:items-center gap-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                  Monto pagado:{" "}
                  <b className="ml-1">S/.{pago.monto_pagado}</b>
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800">
                  Fecha de pago:{" "}
                  <b className="ml-1">
                    {pago.fecha_pago
                      ? format(
                          parse(
                            pago.fecha_pago.split("T").shift() || "",
                            "yyyy-MM-dd",
                            new Date()
                          ),
                          "dd/MM/yyyy"
                        )
                      : "Sin fecha"}
                  </b>
                </span>
              </div>
              {pago.comprobante && (
                <a
                  href={comprobanteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 underline shrink-0"
                >
                  Abrir comprobante
                </a>
              )}
            </div>
            {pago.comprobante && (
              <div className="rounded-lg border border-white/10 bg-black/10 p-3">
                {getComprobanteType(comprobanteUrl) === "image" ? (
                  <img
                    src={comprobanteUrl}
                    alt={`Comprobante de pago ${pago.id}`}
                    className="max-h-[420px] w-full rounded-md object-contain bg-background"
                  />
                ) : getComprobanteType(comprobanteUrl) === "pdf" ? (
                  <iframe
                    src={comprobanteUrl}
                    title={`Comprobante PDF ${pago.id}`}
                    className="h-[420px] w-full rounded-md bg-background"
                  />
                ) : (
                  <div className="flex items-center justify-between gap-4 rounded-md border border-dashed px-4 py-6 text-sm text-muted-foreground">
                    <span>No se puede previsualizar este archivo aquí.</span>
                    <a
                      href={comprobanteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 underline"
                    >
                      Abrir archivo
                    </a>
                  </div>
                )}
              </div>
            )}
          </li>
            );
          })()
        ))}
      </ul>
    </div>
  )}

        <div className="flex gap-4 w-full justify-end">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>

          {defaultValues.situacion === "pagado" && mode === "update" ? (
            <Button type="button" variant="destructive" onClick={onRevertPayment}>
              <svg className="mr-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3" />
              </svg>
              Revertir pago y borrar comprobante
              </Button>
          ) : mode === "update" && !canEditPendingAmount ? (
            <Button type="button" variant="outline" onClick={onCancel}>Cerrar</Button>
          ) : (
            <Button
              type="submit"
              disabled={isSubmitting || !form.formState.isValid}
            >
              <Loader
                className={`mr-2 h-4 w-4 ${!isSubmitting ? "hidden" : ""}`}
              />
              {isSubmitting ? "Guardando" : "Guardar"}
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
};
