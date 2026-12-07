import { redirect } from "next/navigation";

/** A lista de grupos virou a tela inicial do Freela VIP. */
export default function VipGroupsRedirect() {
  redirect("/freela-vip");
}
