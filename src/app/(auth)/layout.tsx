"use client";

import { AdminLayout } from "@/components/shared/admin-layout";
import { BackToCases } from "@/components/shared/back-to-cases";
import { MetaHealthStrip } from "@/components/shared/meta-health-strip";
import { useAuthGuard } from "@/modules/auth/application/use-auth-guard";
import { Skeleton } from "@/components/ui/skeleton";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isHydrated, mustChangePassword } = useAuthGuard(true);

  // Com a senha temporária o guard leva para /trocar-senha: nada do painel
  // aparece (nem pisca) antes da troca.
  if (!isHydrated || mustChangePassword) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f7f7f7]">
        <div className="space-y-4 w-64">
          <Skeleton className="h-8 w-32 mx-auto" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4 mx-auto" />
        </div>
      </div>
    );
  }

  // Faixa vermelha quando a Meta recusa as mensagens (07/12/2026): vale em todas as telas do painel.
  // Abaixo dela, a volta para Casos: só nas cinco telas que viraram Casos.
  return (
    <AdminLayout
      notice={
        <>
          <MetaHealthStrip />
          <BackToCases />
        </>
      }
    >
      {children}
    </AdminLayout>
  );
}
