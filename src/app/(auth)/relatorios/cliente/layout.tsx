import { Inter, Montserrat } from "next/font/google";

// As duas fontes do documento (pedido, item 5). Ficam aqui, e não no layout geral, para só esta tela baixar.
const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-report-title",
});
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-report-text",
});

export default function ClientReportLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${montserrat.variable} ${inter.variable}`}>{children}</div>;
}
