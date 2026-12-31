"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/modules/auth/application/use-auth";
import { CHANGE_PASSWORD_PATH } from "@/modules/auth/application/use-auth-guard";
import { adminLoginNoticeFromSearch } from "@/modules/auth/application/login-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandLogo } from "@/components/shared/brand-logo";

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, mustChangePassword } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  // Aviso vindo de outra tela (ex.: senha trocada). Lido no cliente.
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setNotice(adminLoginNoticeFromSearch(window.location.search));
  }, []);

  if (isAuthenticated) {
    router.replace(mustChangePassword ? CHANGE_PASSWORD_PATH : "/dashboard");
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const user = await login({ email, password });
      router.push(user.mustChangePassword ? CHANGE_PASSWORD_PATH : "/dashboard");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f7f7f7] px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold">
            <BrandLogo fundo="claro" altura={64} rotulo="Admin" />
          </CardTitle>
          <p className="text-sm text-[#737373]">
            Entre com suas credenciais de administrador
          </p>
        </CardHeader>
        <CardContent>
          {notice && (
            <p role="status" className="mb-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              {notice}
            </p>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@freela.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Entrando..." : "Entrar"}
            </Button>
          </form>
          <p className="mt-4 text-center text-sm text-[#737373]">
            Sou consultor →{" "}
            <Link href="/consultor/login" className="font-medium text-[#eca826] hover:underline">
              entrar no painel do consultor
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
