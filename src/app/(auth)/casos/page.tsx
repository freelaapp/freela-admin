/** A coluna da direita sem caso aberto (só aparece a partir de 1280 px). */
export default function CasesPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <p className="font-medium text-[#1d1d1b]">Escolha um caso na lista.</p>
      <p className="max-w-sm text-sm text-[#737373]">
        A lista mostra primeiro a vaga que vai começar sem ninguém. Depois, o prazo mais antigo.
      </p>
    </div>
  );
}
