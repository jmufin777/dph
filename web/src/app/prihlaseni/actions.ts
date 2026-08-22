"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { clearSessionCookie, setSessionCookie } from "@/lib/session";
import { consumeLogin } from "@/lib/users";

export async function verifyLogin(email: string, code?: string, token?: string) {
  const user = await consumeLogin(email, code || null, token || null);
  if (!user) return { ok: false as const, error: "Neplatný nebo prošlý kód." };
  const host = (await headers()).get("x-forwarded-host") || (await headers()).get("host");
  await setSessionCookie(user.email, host);
  redirect("/");
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/prihlaseni");
}
