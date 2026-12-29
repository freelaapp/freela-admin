"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { CaseProblem } from "@/modules/admin/application/cases-presentation";
import { cn } from "@/lib/utils";

import { FOCUS, ProblemNotice, TOUCH } from "../../_components/case-states";
import { useNoteDrafts } from "../../_components/note-drafts";

/** O começo de frase de "Escrever o que foi dito"; `key` muda a cada toque. */
export interface NoteSeed {
  text: string;
  key: number;
}

export interface NoteFormProps {
  caseId: string;
  onSubmit: (note: string) => Promise<CaseProblem | null>;
  onReload: () => void;
  seed: NoteSeed | null;
}

const MAX = 1000;

export function NoteForm({ caseId, onSubmit, onReload, seed }: NoteFormProps) {
  const drafts = useNoteDrafts();
  const [text, setText] = useState(() => drafts?.get(caseId) ?? "");
  useEffect(() => {
    if (text) drafts?.set(caseId, text);
    else drafts?.delete(caseId);
  }, [drafts, caseId, text]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<CaseProblem | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const busy = useRef(false);

  const applied = useRef(0);
  useEffect(() => {
    if (!seed || applied.current === seed.key) return;
    applied.current = seed.key;
    setText((old) => (old.trim() ? `${old}\n${seed.text}` : seed.text).slice(0, MAX));
    field.current?.focus();
  }, [seed]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const note = text.trim();
    if (!note || busy.current) return;
    busy.current = true;
    setSaving(true);
    setSaved(false);
    setProblem(null);
    const failed = await onSubmit(note);
    // Direto no rascunho: a pessoa pode já ter saído deste caso.
    if (!failed && drafts?.get(caseId)?.trim() === note) drafts.delete(caseId);
    busy.current = false;
    setSaving(false);
    setProblem(failed);
    setSaved(!failed);
    if (!failed) setText("");
    field.current?.focus({ preventScroll: true });
  };

  return (
    <form onSubmit={save} className="space-y-2 border-t border-[#e5e5e5] p-4">
      <label htmlFor="case-note" className="block text-base font-semibold">
        Anotar
      </label>
      <p id="case-note-hint" className="text-[#525252]">
        Fica no histórico, com o seu nome. Não escreva CPF, senha nem chave Pix.
      </p>
      <textarea
        id="case-note"
        ref={field}
        aria-describedby="case-note-hint"
        rows={3}
        maxLength={MAX}
        readOnly={saving}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        className={cn("w-full rounded-md border border-[#e5e5e5] px-3 py-2 text-base lg:text-sm", FOCUS)}
      />
      {text.length >= 900 && (
        <p className="text-[#525252]">
          {text.length} de {MAX}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="submit"
          variant="outline"
          className={TOUCH}
          disabled={!text.trim() || saving}
          aria-describedby={text.trim() ? undefined : "case-note-empty"}
        >
          {saving ? "Registrando…" : "Guardar nota"}
        </Button>
        {!text.trim() && (
          <p id="case-note-empty" className="text-[#525252]">
            Escreva a nota para guardar.
          </p>
        )}
      </div>
      <p role="status">{saved ? "Nota guardada." : ""}</p>
      <ProblemNotice problem={problem} onReload={onReload} />
    </form>
  );
}
