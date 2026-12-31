import { cn } from "@/lib/utils";

/** Logo da Freela Food (contrato da marca, §3). Nunca escreva o nome no lugar dele. */
export function BrandLogo({
  fundo,
  rotulo,
  altura = 48,
  className,
}: {
  /** Cor de trás: escolhe o logo mostarda (escuro) ou o preto (claro). */
  fundo: "claro" | "escuro";
  /** "Admin" ou "Consultor", em texto ao lado. No menu fica de fora: o selo do produto já diz. */
  rotulo?: string;
  /** 48 é o mínimo do logo. */
  altura?: 48 | 64;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- arquivo local já no tamanho certo */}
      <img
        src={fundo === "escuro" ? "/logo-freela-food-mostarda.png" : "/logo-freela-food-preto.png"}
        alt="Freela Food"
        // Os arquivos têm 760×385.
        width={Math.round((altura * 760) / 385)}
        height={altura}
      />
      {rotulo && (
        <span className={cn("text-sm font-semibold", fundo === "escuro" ? "text-[#d4d4d4]" : "text-[#111111]")}>
          {rotulo}
        </span>
      )}
    </span>
  );
}
