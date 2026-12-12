import type { MemberDTO } from "@ai-comprovantes/shared";
import { formatBRL } from "@ai-comprovantes/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserPlus, Users, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  Spinner,
  useToast,
} from "../components/ui";
import { api } from "../lib/api";
import { centsToBrlInput, parseBrlToCents } from "../lib/format";

export function Members() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MemberDTO | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const members = useQuery({ queryKey: ["members", true], queryFn: () => api.members(true) });
  const aliases = useQuery({ queryKey: ["aliases"], queryFn: () => api.aliases() });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["members"] });
    void queryClient.invalidateQueries({ queryKey: ["aliases"] });
    void queryClient.invalidateQueries({ queryKey: ["matrix"] });
  };

  const save = useMutation({
    mutationFn: async (values: { fullName: string; expectedAmountCents: number }) =>
      editing ? api.updateMember(editing.id, values) : api.createMember(values),
    onSuccess: () => {
      toast("success", editing ? "Membro atualizado" : "Membro cadastrado");
      setFormOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (err) =>
      toast("error", "Não foi possível salvar", err instanceof Error ? err.message : undefined),
  });

  const toggleActive = useMutation({
    mutationFn: (m: MemberDTO) => api.updateMember(m.id, { active: !m.active }),
    onSuccess: (_d, m) => {
      toast("info", m.active ? "Membro desativado" : "Membro reativado");
      invalidate();
    },
    onError: () => toast("error", "Falha ao atualizar membro"),
  });

  const deleteAlias = useMutation({
    mutationFn: (id: string) => api.deleteAlias(id),
    onSuccess: () => {
      toast("info", "Alias removido");
      invalidate();
    },
    onError: () => toast("error", "Falha ao remover alias"),
  });

  const addAlias = useMutation({
    mutationFn: (input: { memberId: string; aliasName: string }) => api.createAlias(input),
    onSuccess: () => {
      toast("success", "Alias adicionado");
      invalidate();
    },
    onError: () => toast("error", "Falha ao adicionar alias"),
  });

  if (members.isPending) return <Spinner label="Carregando membros…" />;

  const memberList = members.data?.members ?? [];
  const aliasList = aliases.data?.aliases ?? [];
  const aliasesByMember = new Map<string, typeof aliasList>();
  for (const a of aliasList) {
    const arr = aliasesByMember.get(a.memberId) ?? [];
    arr.push(a);
    aliasesByMember.set(a.memberId, arr);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-zinc-400">
          {memberList.filter((m) => m.active).length} ativos · pagadores terceiros viram{" "}
          <strong className="text-zinc-200">aliases</strong> para confirmação automática.
        </p>
        <Button
          variant="primary"
          className="ml-auto"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <UserPlus className="h-4 w-4" /> Novo membro
        </Button>
      </div>

      {memberList.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="Nenhum membro cadastrado"
            description="Cadastre o primeiro membro para começar a receber e conferir comprovantes."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <UserPlus className="h-4 w-4" /> Cadastrar membro
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {memberList.map((m) => {
            const memberAliases = aliasesByMember.get(m.id) ?? [];
            const expanded = expandedId === m.id;
            return (
              <Card key={m.id} className={`p-5 ${m.active ? "" : "opacity-60"}`}>
                <div className="flex items-start gap-3">
                  <span className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-400/10 text-base font-bold text-teal-300">
                    {m.fullName
                      .split(" ")
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display font-bold text-zinc-50">{m.fullName}</p>
                    <p className="text-sm text-zinc-400">{formatBRL(m.expectedAmountCents)}/mês</p>
                  </div>
                  <Badge tone={m.active ? "emerald" : "rose"}>
                    {m.active ? "ativo" : "inativo"}
                  </Badge>
                </div>

                <div className="mt-4">
                  <p className="text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                    Pagadores terceiros (aliases)
                  </p>
                  {memberAliases.length === 0 ? (
                    <p className="mt-1.5 text-sm text-zinc-600">Nenhum alias.</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {memberAliases.map((a) => (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/25 bg-teal-400/10 py-1 pr-1.5 pl-3 text-xs font-medium text-teal-200"
                        >
                          {a.aliasName}
                          <button
                            type="button"
                            aria-label={`Remover alias ${a.aliasName}`}
                            onClick={() => deleteAlias.mutate(a.id)}
                            className="rounded-full p-0.5 transition hover:bg-white/10"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {expanded && (
                  <AddAliasForm
                    busy={addAlias.isPending}
                    onAdd={(aliasName) => addAlias.mutate({ memberId: m.id, aliasName })}
                  />
                )}

                <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setEditing(m);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Editar
                  </Button>
                  <Button variant="ghost" onClick={() => setExpandedId(expanded ? null : m.id)}>
                    <Plus className="h-3.5 w-3.5" /> Alias
                  </Button>
                  <Button
                    variant={m.active ? "danger" : "secondary"}
                    className="ml-auto"
                    disabled={toggleActive.isPending}
                    onClick={() => toggleActive.mutate(m)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {m.active ? "Desativar" : "Reativar"}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <MemberFormModal
        open={formOpen}
        editing={editing}
        busy={save.isPending}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSubmit={(values) => save.mutate(values)}
      />
    </div>
  );
}

function AddAliasForm({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (aliasName: string) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        const v = value.trim();
        if (v.length < 2) return;
        onAdd(v);
        setValue("");
      }}
    >
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Nome de quem paga por ele…"
        aria-label="Novo alias"
      />
      <Button type="submit" variant="primary" disabled={busy || value.trim().length < 2}>
        Adicionar
      </Button>
    </form>
  );
}

function MemberFormModal({
  open,
  editing,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editing: MemberDTO | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (values: { fullName: string; expectedAmountCents: number }) => void;
}) {
  const toast = useToast();
  const [fullName, setFullName] = useState("");
  const [amount, setAmount] = useState("150,00");

  useEffect(() => {
    if (open) {
      setFullName(editing?.fullName ?? "");
      setAmount(editing ? centsToBrlInput(editing.expectedAmountCents) : "150,00");
    }
  }, [open, editing]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = parseBrlToCents(amount);
    if (fullName.trim().length < 2) {
      toast("error", "Nome inválido");
      return;
    }
    if (cents === null) {
      toast("error", "Valor inválido", "Use o formato 150,00.");
      return;
    }
    onSubmit({ fullName: fullName.trim(), expectedAmountCents: cents });
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={editing ? "Editar membro" : "Novo membro"}
      description="O valor é a mensalidade esperada — usado como referência no painel e nos cenários demo."
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="member-name">Nome completo</Label>
          <Input
            id="member-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ex.: Ana Souza"
            required
          />
        </div>
        <div>
          <Label htmlFor="member-amount">Mensalidade esperada (R$)</Label>
          <Input
            id="member-amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="150,00"
            inputMode="decimal"
            required
          />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Salvando…" : editing ? "Salvar alterações" : "Cadastrar membro"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
