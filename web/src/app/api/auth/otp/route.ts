import { sendLoginCode } from "@/lib/users";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { email?: string };
  const email = String(body.email ?? "").trim();
  if (!email.includes("@")) {
    return Response.json({ error: "Zadejte e-mail." }, { status: 400 });
  }
  try {
    await sendLoginCode(email);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "E-mail se nepodařilo odeslat." },
      { status: 500 },
    );
  }
  return Response.json({
    ok: true,
    message: "Pokud je e-mail v evidenci, poslali jsme kód.",
  });
}
