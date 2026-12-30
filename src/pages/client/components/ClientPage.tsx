import { useEffect, useState } from "react";
import { useClients } from "../lib/client.hook.ts";
import TitleComponent from "@/components/TitleComponent";
import ClientActions from "./ClientActions.tsx";
import ClientTable from "./ClientTable.tsx";
import ClientOptions from "./ClientOptions.tsx";
import {
  ClientDescription,
  ClientIconName,
  ClientTitle,
} from "../lib/client.interface.ts";
import { deleteClient } from "../lib/client.actions.ts";
import { SimpleDeleteDialog } from "@/components/SimpleDeleteDialog";
import { successToast, errorToast } from "@/lib/core.function";
import { ClientColumns } from "./ClientColumns.tsx";
import DataTablePagination from "@/components/DataTablePagination.tsx";
import ClientCredentialsDialog from "./ClientCredentialsDialog.tsx";
import { useClientStore } from "../lib/client.store.ts";

export default function ClientPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [credentialsId, setCredentialsId] = useState<number | null>(null);

  const { data, meta, isLoading, refetch } = useClients();
  const invalidateClientCache = useClientStore((state) => state.invalidateClientCache);
  const rootClients = (data || []).filter(
    (client) => !client.parent_cliente_id
  );

  useEffect(() => {
    refetch({ page, search, per_page: pageSize });
  }, [page, pageSize, search]);

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await deleteClient(deleteId);
      invalidateClientCache();
      await refetch();
      successToast("Cliente eliminado correctamente.");
    } catch {
      errorToast("Error al eliminar el Cliente.");
    } finally {
      setDeleteId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <TitleComponent
          title={ClientTitle}
          subtitle={ClientDescription}
          icon={ClientIconName}
        />
        <ClientActions />
      </div>

      <ClientTable
        isLoading={isLoading}
        columns={ClientColumns({
          onDelete: setDeleteId,
          onCredentials: setCredentialsId,
        })}
        data={rootClients}
      >
        <ClientOptions search={search} setSearch={setSearch} />
      </ClientTable>

      <DataTablePagination
        page={page}
        
        totalPages={meta?.last_page || 1}
        onPageChange={setPage}
        pageSize={pageSize}
        totalItems={meta?.total}
        onPageSizeChange={setPageSize}
      />

      {deleteId !== null && (
        <SimpleDeleteDialog
          open={true}
          onOpenChange={(open) => !open && setDeleteId(null)}
          onConfirm={handleDelete}
        />
      )}

      {credentialsId !== null && (
        <ClientCredentialsDialog
          clientId={credentialsId}
          open={true}
          onOpenChange={(open) => !open && setCredentialsId(null)}
        />
      )}
    </div>
  );
}
