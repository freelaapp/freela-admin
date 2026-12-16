"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import {
  canRemoveGroupStore,
  type GroupStoreRow,
  vipRemoveStoreConfirm,
} from "@/modules/admin/application/vip-groups-presentation";

/**
 * "Lojas do grupo": muda as lojas de um grupo VIP já criado. Tirar uma loja pede confirmação; o grupo nunca
 * fica sem loja. As lojas livres (sem grupo) são as que podem entrar. A API também valida tudo.
 */
export function ManageGroupStoresDialog({
  stores,
  freeStores,
  isAdding,
  isRemoving,
  onAdd,
  onRemove,
  onClose,
}: {
  stores: GroupStoreRow[];
  freeStores: Array<{ id: string; name: string }>;
  isAdding: boolean;
  isRemoving: boolean;
  onAdd: (storeId: string) => void;
  onRemove: (storeId: string) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState("");
  const busy = isAdding || isRemoving;
  const removable = canRemoveGroupStore(stores.length);

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Lojas do grupo VIP</DialogTitle>
          <DialogDescription>
            Quem está na lista recebe as vagas de todas as lojas do grupo e fica na frente na ordem dos candidatos delas. A primeira loja é a principal.
          </DialogDescription>
        </DialogHeader>

        <ul aria-label="Lojas do grupo" className="max-h-[55vh] space-y-1 overflow-y-auto">
          {stores.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#e5e5e5] px-3 py-2 text-sm">
              <span>
                {s.name}
                {s.isPrimary && stores.length > 1 && <span className="ml-2 text-[11px] text-[#737373]">principal</span>}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={!removable || busy}
                title={removable ? undefined : "O grupo precisa ter pelo menos uma loja."}
                onClick={() => {
                  if (window.confirm(vipRemoveStoreConfirm(s.name, s.isPrimary && stores.length > 1))) onRemove(s.id);
                }}
              >
                Tirar
              </Button>
            </li>
          ))}
        </ul>

        <div className="space-y-1.5">
          <label htmlFor="mgs-add" className="text-sm font-medium">Colocar mais uma loja</label>
          <div className="flex flex-wrap gap-2">
            <NativeSelect id="mgs-add" className="min-w-0 flex-1" value={choice} disabled={busy} onChange={(e) => setChoice(e.target.value)}>
              <option value="">{freeStores.length === 0 ? "Nenhuma loja livre" : "Escolha a loja…"}</option>
              {freeStores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </NativeSelect>
            <Button
              disabled={!choice || busy}
              onClick={() => {
                onAdd(choice);
                setChoice("");
              }}
            >
              {isAdding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Colocar"}
            </Button>
          </div>
          <p className="text-[12px] text-[#737373]">Só aparecem lojas Premium que ainda não estão em nenhum grupo.</p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
