"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Building2,
  Building,
  Briefcase,
  Home,
  ClipboardList,
  ClipboardCheck,
  TrendingUp,
  BookOpen,
  GraduationCap,
  Ticket,
  Star,
  DollarSign,
  BarChart3,
  Shield,
  Handshake,
  Store,
  Megaphone,
  MessageCircle,
  PhoneCall,
  Settings,
  Volume2,
  VolumeX,
  Menu,
  Inbox,
  X,
  LogOut,
  Wallet,
  UserCog,
  ChevronDown,
  BadgePercent,
  Network,
  Gift,
  Trophy,
  Send,
  Repeat,
  ShieldCheck,
  Shuffle,
  Activity,
  MapPin,
  Crown,
  LifeBuoy,
  Flag,
  Hourglass,
  Layers,
  UserX,
  Gavel,
  Gauge,
  MapPinHouse,
  MessagesSquare,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CasesNavItem, CasesShortcut, ReplacedByCases } from "@/components/shared/cases-nav";
import { hasNavCount, NavCount } from "@/components/shared/nav-count";
import { AdminSearchBox } from "@/components/shared/admin-search-box";
import { WhenQueryClient } from "@/components/shared/when-query-client";
import { useMapEnabled } from "@/modules/admin/application/use-map-enabled";
import { REPLACED_SCREENS } from "@/modules/admin/application/replaced-screens";
import { useAddressReviewEnabled } from "@/modules/admin/application/use-address-review";
import { useSupportRequestsEnabled } from "@/modules/admin/application/use-support-requests";
import { useNewVacancyChime } from "@/modules/admin/application/use-new-vacancy-chime";
import { useAuth } from "@/modules/auth/application/use-auth";
import {
  buildProducts,
  productIdFromPath,
  type NavItem,
} from "@/modules/shared/domain/products";
import { CASES_PERMISSIONS } from "@/modules/auth/domain/permissions";

/**
 * Nav da vertical de SERVIÇOS (as rotas ficam na raiz por retrocompatibilidade).
 *
 * `permission` marca as áreas controladas por `admins.permissions`: sem a chave,
 * o item some do menu (e a página redireciona para o dashboard). Itens sem
 * `permission` seguem abertos a qualquer usuário do painel logado.
 */
const navItems: NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, path: "/dashboard" },
  // Central de casos: o item se desenha sozinho (`CasesNavItem`) e só aparece com a Central ligada.
  // Quando ele aparece, somem os cinco itens de `REPLACED_SCREENS`.
  { label: "Casos", icon: Inbox, path: "/casos", permissionAny: CASES_PERMISSIONS },
  { label: "Engajamento", icon: Activity, path: "/engajamento" },
  { label: "Freelancers", icon: Users, path: "/freelancers", permission: "FREELANCERS" },
  // Fluxo v2, fatia G: quem não pode se candidatar (mesma chave das infrações, FREELANCERS).
  { label: "Suspensões", icon: UserX, path: "/suspensoes", permission: "FREELANCERS" },
  // D5, fatia C2: as faltas sem aviso para o suporte confirmar ou trocar (mesma chave).
  { label: "Ocorrências", icon: Gavel, path: "/ocorrencias", permission: "FREELANCERS" },
  // Aula obrigatória dos freelancers (turmas, chamada, configurações).
  { label: "Orientação de uso", icon: ClipboardCheck, path: "/onboarding", permission: "ORIENTATION" },
  { label: "Empresas", icon: Building2, path: "/empresas", permission: "COMPANIES" },
  // Nasce só para SUPER_ADMIN: a chave SUBSCRIPTIONS não existe em nenhum admin
  // até ser concedida em /usuarios-painel. É o default certo — conceder cortesia
  // muda o que se cobra de um cliente.
  { label: "Assinaturas", icon: BadgePercent, path: "/assinaturas", permission: "SUBSCRIPTIONS" },
  // Montar a rede de um cliente e dar a "semana sem taxa" (mesma chave de Assinaturas).
  { label: "Redes", icon: Network, path: "/redes", permission: "SUBSCRIPTIONS" },
  // Reunião de 30/11: o Freela em Casa sai do menu (só os dois itens que são só do Casa; os
  // itens mistos ficam). As páginas e as rotas continuam no ar — tirar o `hidden` traz de volta.
  { label: "Contratantes — Casa", icon: Building, path: "/contratantes-casa", hidden: true },
  { label: "Vagas Empresa", icon: Briefcase, path: "/jobs", permission: "JOBS" },
  { label: "Mapa", icon: MapPin, path: "/mapa", permission: "JOBS" },
  // Lote de 01/12, item 7: empresas sem endereço exato no mapa (sem início automático). Mesma
  // chave do "Editar Empresa" (COMPANIES); só aparece com ADMIN_ADDRESS_FIX_ENABLED ligada na API.
  { label: "Endereços a conferir", icon: MapPinHouse, path: "/enderecos-a-conferir", permission: "COMPANIES" },
  // Quem não respondeu ao "Você vai mesmo?" (3 h antes): o suporte liga.
  { label: "Confirmação do dia", icon: PhoneCall, path: "/confirmacao-do-dia", permission: "JOBS" },
  // Fluxo v2, fatia C2: as vagas que o sistema não resolveu sozinho (mesma chave de Vagas).
  { label: "Fila do suporte", icon: LifeBuoy, path: "/fila-do-suporte", permission: "JOBS" },
  // Cartão 410d1ab9: os pedidos de ajuda que os freelancers abrem pelo site (mesma chave de Vagas).
  // Só aparece com SUPPORT_REQUESTS_ENABLED ligada na API. O menu acende pelo caminho exato, então
  // este item e a "Fila do suporte" nunca acendem juntos.
  { label: "Solicitações", icon: MessagesSquare, path: "/fila-do-suporte/solicitacoes", permission: "JOBS" },
  // B6, D1: o serviço que a empresa contestou em até 48 h (mesma chave de Vagas).
  { label: "Contestações", icon: Flag, path: "/contestacoes", permission: "JOBS" },
  // Rodízio (F3 do risco trabalhista): limite de turnos do mesmo freelancer com a mesma empresa (mesma chave de Vagas).
  { label: "Rodízio", icon: Gauge, path: "/rodizio", permission: "JOBS" },
  // Vagas em lote, fatia 1: os lotes dos próximos dias, só leitura (mesma chave de Vagas).
  { label: "Lotes", icon: Layers, path: "/lotes", permission: "JOBS" },
  { label: "Vagas — Casa", icon: Home, path: "/vagas-casa", permission: "CASA_VACANCIES", hidden: true },
  { label: "Vagas Fixas / CLT", icon: ClipboardList, path: "/vagas-fixas", permission: "FIXED_JOBS" },
  {
    label: "Freela VIP",
    icon: Crown,
    path: "/freela-vip",
    permissionAny: ["VIP_ADMIN", "VIP_READONLY", "VIP_BACKGROUND", "VIP_APPROVE"],
  },
  { label: "Pipeline", icon: TrendingUp, path: "/pipeline" },
  // Cidades, Cargos e Cargos por Cidade saíram em 11/08/2026: não eram usadas e
  // não carregavam nada. O catálogo de cargos vive em /catalogo, que é a tela
  // mantida.
  { label: "Catálogo", icon: BookOpen, path: "/catalogo" },
  { label: "Preços por região", icon: MapPin, path: "/precos-regiao" },
  { label: "Cargos semelhantes", icon: Shuffle, path: "/cargos-similares" },
  { label: "Cupons", icon: Ticket, path: "/cupons" },
  { label: "Treinamentos", icon: GraduationCap, path: "/treinamentos" },
  { label: "Avaliações", icon: Star, path: "/avaliacoes" },
  { label: "Financeiro", icon: DollarSign, path: "/financeiro", permission: "FINANCE" },
  { label: "Carteiras", icon: Wallet, path: "/carteiras", permission: "WALLETS" },
  { label: "Seguro IZA", icon: ShieldCheck, path: "/seguro", permission: "INSURANCE" },
  // Canais, integrações, schedulers e contestações de presença. Resolver uma
  // contestação conclui/estorna um job, por isso segue a chave de Vagas.
  { label: "Verificação de serviços", icon: Activity, path: "/verificacao-servicos", permission: "JOBS" },
  { label: "Relatórios", icon: BarChart3, path: "/relatorios" },
  { label: "Usuários", icon: Shield, path: "/usuarios", permission: "USERS" },
  // B6, D3: contas paradas há 12 meses (só leitura; mesma regra da API: qualquer uma das três áreas).
  { label: "Contas paradas", icon: Hourglass, path: "/contas-paradas", permissionAny: ["USERS", "FREELANCERS", "COMPANIES"] },
  {
    // Consultores continua super-admin-only (a tela mexe em comissão e acesso do
    // consultor). A permissão CONSULTANTS existe no catálogo, mas só passa a
    // valer aqui quando a página deixar de ser exclusiva do super-admin.
    label: "Consultores",
    icon: Handshake,
    path: "/consultores",
    superAdminOnly: true,
  },
  {
    label: "Parcerias",
    icon: Store,
    path: "/parcerias",
    permission: "PARTNERSHIPS",
  },
  // Nascem só para SUPER_ADMIN: a chave REFERRALS não existe em nenhum admin
  // até alguém conceder. Aprovar recompensa é autorizar dinheiro saindo, e
  // disparar campanha é falar com cliente pelo número da empresa.
  {
    label: "Indicações",
    icon: Gift,
    path: "/indicacoes",
    permission: "REFERRALS",
  },
  // Meta do mês (API ADR-034): aprovar = pagar o bônus. Mesma chave das Indicações.
  {
    label: "Bônus do mês",
    icon: Trophy,
    path: "/bonus-do-mes",
    permission: "REFERRALS",
  },
  {
    label: "Campanhas",
    icon: Send,
    path: "/campanhas",
    permission: "REFERRALS",
  },
  {
    label: "Campanhas automáticas",
    icon: Repeat,
    path: "/campanhas-automaticas",
    permission: "REFERRALS",
  },
  {
    label: "Propagandas",
    icon: Megaphone,
    path: "/propagandas",
    permission: "ADVERTISEMENTS",
  },
  {
    label: "Grupos WhatsApp",
    icon: MessageCircle,
    path: "/grupos-whatsapp",
    permission: "WHATSAPP_GROUPS",
  },
  {
    label: "Usuários do painel",
    icon: UserCog,
    path: "/usuarios-painel",
    superAdminOnly: true,
  },
  { label: "Configurações", icon: Settings, path: "/configuracoes" },
];

function getInitials(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return value.slice(0, 2).toUpperCase();
}

export function AdminLayout({
  children,
  notice,
}: {
  children: React.ReactNode;
  /** Faixa de aviso acima da barra do topo, em todas as telas (ex.: Meta parada). */
  notice?: React.ReactNode;
}) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const content = useRef<HTMLElement>(null);
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const { user, logout, isSuperAdmin, hasPermission } = useAuth();
  // Alerta de vaga nova: vive no layout para valer em qualquer tela do painel,
  // não só na de Vagas. Ver use-new-vacancy-chime.
  const chime = useNewVacancyChime();
  // O "Mapa" só aparece com a chave MAP_ADMIN_ENABLED ligada na API.
  const { enabled: mapEnabled } = useMapEnabled(hasPermission("JOBS"));
  // "Endereços a conferir" só aparece com ADMIN_ADDRESS_FIX_ENABLED ligada na API (lote 01/12, item 7).
  const { enabled: addressReviewEnabled } = useAddressReviewEnabled(hasPermission("COMPANIES"));
  // "Solicitações" só aparece com SUPPORT_REQUESTS_ENABLED ligada na API (cartão 410d1ab9).
  const { enabled: supportRequestsEnabled } = useSupportRequestsEnabled(hasPermission("JOBS"));

  // A vertical vem da URL (não de estado guardado): link compartilhado e refresh
  // caem sempre na mesma tela.
  const products = buildProducts(navItems);
  const activeProductId = productIdFromPath(pathname);
  const activeProduct =
    products.find((p) => p.id === activeProductId) ?? products[0];
  // Item some do menu quando o admin não tem a permissão da área. Enquanto
  // `GET /v1/admins/me` não responde, `hasPermission` é falso — o item aparece
  // logo que a sessão resolve (preferimos "aparecer depois" a "sumir depois").
  const visibleNavItems = activeProduct.nav.filter(
    (item) =>
      !item.hidden &&
      (!item.superAdminOnly || isSuperAdmin) &&
      (item.path !== "/mapa" || mapEnabled) &&
      (item.path !== "/enderecos-a-conferir" || addressReviewEnabled) &&
      (item.path !== "/fila-do-suporte/solicitacoes" || supportRequestsEnabled) &&
      (!item.permission || hasPermission(item.permission)) &&
      (!item.permissionAny || item.permissionAny.some((p) => hasPermission(p))),
  );

  const displayName = user?.name || "Admin";
  const displayEmail = user?.email || "";
  const initials = getInitials(displayName || displayEmail || "AD");

  return (
    <div className="relative flex h-screen overflow-hidden bg-[#f7f7f7] print:block print:h-auto print:overflow-visible print:bg-white">
      {/* Para quem usa o teclado: sem isto são dezenas de Tabs pelo menu até o conteúdo. */}
      <a
        href="#conteudo"
        onClick={(event) => {
          event.preventDefault();
          content.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded focus:bg-white focus:px-4 focus:py-3 focus:font-medium focus:text-[#1d1d1b] focus:outline-3 focus:outline-[#1d1d1b]"
      >
        Pular para o conteúdo
      </a>
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 bg-[#1d1d1b] text-[#d4d4d4] flex flex-col transition-transform duration-200 lg:relative lg:translate-x-0 print:hidden",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Logo */}
        <div className="flex items-center gap-2 px-6 h-16 border-b border-[#333333]">
          <span className="text-lg font-bold text-white tracking-tight">
            FREELA
          </span>
          <span className="text-xs font-medium text-[#eca826] bg-[#eca826]/10 px-1.5 py-0.5 rounded">
            {activeProduct.badge}
          </span>
          <button
            className="ml-auto lg:hidden text-[#d4d4d4]"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Seletor de vertical */}
        <div className="px-3 pt-3 relative">
          <button
            type="button"
            onClick={() => setProductMenuOpen((v) => !v)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-[#2e2e2e] text-sm font-medium text-white hover:bg-[#3a3a3a] transition-colors cursor-pointer"
          >
            <activeProduct.icon className="w-4 h-4 shrink-0 text-[#eca826]" />
            <span className="truncate">{activeProduct.label}</span>
            <ChevronDown
              className={cn(
                "w-4 h-4 ml-auto shrink-0 transition-transform",
                productMenuOpen && "rotate-180",
              )}
            />
          </button>
          {productMenuOpen && (
            <div className="absolute left-3 right-3 mt-1 z-10 rounded-lg bg-[#2e2e2e] border border-[#3a3a3a] overflow-hidden shadow-lg">
              {products.map((product) => (
                <Link
                  key={product.id}
                  href={product.basePath}
                  onClick={() => {
                    setProductMenuOpen(false);
                    setSidebarOpen(false);
                  }}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2.5 text-sm transition-colors",
                    product.id === activeProduct.id
                      ? "bg-[#eca826] text-[#1d1d1b]"
                      : "text-[#d4d4d4] hover:bg-[#3a3a3a] hover:text-white",
                  )}
                >
                  <product.icon className="w-4 h-4 shrink-0" />
                  {product.label}
                  {product.comingSoon && (
                    <span className="ml-auto text-[10px] uppercase tracking-wide opacity-70">
                      em breve
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="relative flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleNavItems.map((item) => {
            const active = pathname === item.path;
            if (item.path === "/casos") {
              return (
                <WhenQueryClient key={item.path}>
                  <CasesNavItem pathname={pathname} onNavigate={() => setSidebarOpen(false)} />
                </WhenQueryClient>
              );
            }
            const link = (
              <Link
                key={item.path}
                href={item.path}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150",
                  active
                    ? "bg-[#eca826] text-[#1d1d1b]"
                    : "text-[#d4d4d4] hover:bg-[#2e2e2e] hover:text-white"
                )}
              >
                <item.icon className="w-5 h-5 shrink-0" />
                {item.label}
                {item.comingSoon && (
                  <span className="ml-auto text-[10px] uppercase tracking-wide opacity-60">
                    em breve
                  </span>
                )}
                {hasNavCount(item.path) && (
                  <WhenQueryClient>
                    <NavCount path={item.path} active={active} />
                  </WhenQueryClient>
                )}
              </Link>
            );
            return REPLACED_SCREENS.some(({ path }) => path === item.path) ? (
              <ReplacedByCases key={item.path}>{link}</ReplacedByCases>
            ) : (
              link
            );
          })}
        </nav>

        {/* Footer */}
        <div className="px-4 py-4 border-t border-[#333333]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-[#2e2e2e] flex items-center justify-center text-xs font-semibold text-white">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate">{displayName}</p>
              <p className="text-xs text-[#737373] truncate">{displayEmail}</p>
            </div>
            <button
              onClick={logout}
              className="p-1.5 rounded-lg hover:bg-[#2e2e2e] text-[#737373] transition-colors"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        {notice}
        {/* Top bar */}
        <header className="relative h-16 bg-white border-b border-[#e5e5e5] flex items-center px-4 lg:px-6 gap-4 shrink-0 print:hidden">
          <button
            className="lg:hidden text-[#1d1d1b]"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="w-6 h-6" />
          </button>

          {/* Busca do topo (L12). A rota é de Serviços: nas outras verticais não há o que buscar. */}
          {activeProduct.id === "servicos" && (
            <WhenQueryClient>
              <AdminSearchBox />
            </WhenQueryClient>
          )}

          <div className="flex items-center gap-3 ml-auto">
            {/* Atalho da Central: no celular o menu fica escondido. */}
            <WhenQueryClient>
              <CasesShortcut />
            </WhenQueryClient>
            {/* Alerta sonoro de vaga nova. Fica no layout (não numa página) para
                valer com o painel aberto em qualquer tela — inclusive na TV. */}
            <button
              onClick={chime.alternar}
              className={`relative p-2 rounded-lg hover:bg-[#f7f7f7] transition-colors ${
                chime.ativo ? "text-[#eca826]" : "text-[#a3a3a3]"
              }`}
              title={
                chime.bloqueado
                  ? "Som bloqueado pelo navegador — clique para liberar"
                  : chime.ativo
                    ? "Som de vaga nova ligado — clique para desligar"
                    : "Som de vaga nova desligado — clique para ligar"
              }
              aria-pressed={chime.ativo}
              aria-label="Alerta sonoro de vaga nova"
            >
              {chime.ativo ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              {chime.bloqueado && chime.ativo ? (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 bg-[#ef4444] rounded-full"
                  aria-hidden
                />
              ) : null}
            </button>
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-[#e5e5e5]">
              <div className="w-8 h-8 rounded-full bg-[#eca826]/10 flex items-center justify-center text-xs font-semibold text-[#eca826]">
                {initials}
              </div>
              <span className="text-sm font-medium text-[#1d1d1b]">{displayName}</span>
            </div>
          </div>
        </header>

        {/* Content */}
        <main
          ref={content}
          id="conteudo"
          tabIndex={-1}
          className="relative flex-1 outline-none overflow-y-auto p-4 lg:p-6 print:static print:overflow-visible print:p-0"
        >
          <div className="animate-in fade-in duration-200">{children}</div>
        </main>
      </div>
    </div>
  );
}
