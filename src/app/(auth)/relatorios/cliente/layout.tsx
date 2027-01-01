import { Inter, Montserrat } from "next/font/google";

// As duas fontes do documento (pedido, item 5). Ficam aqui, e não no layout geral, para só esta tela baixar.
// Sem `weight`, vem a versão variável: com pesos fixos, a resposta do Google às vezes para o `next build`.
const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-report-title",
});
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-report-text",
});

export default function ClientReportLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${montserrat.variable} ${inter.variable}`}>{children}</div>;
}
