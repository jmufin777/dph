import { appPublicUrl } from "./host";

function fromAddress() {
  return process.env.EMAIL_FROM || "DB3000 <noreply@db3000.cz>";
}

export async function sendMail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("Chybí RESEND_API_KEY.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`E-mail se nepodařilo odeslat (${res.status}): ${body.slice(0, 200)}`);
  }
}

export function loginEmailContent(input: {
  email: string;
  code: string;
  token: string;
  workspaces: string[];
}) {
  const base = appPublicUrl();
  const link = `${base}/prihlaseni?email=${encodeURIComponent(input.email)}&token=${encodeURIComponent(input.token)}`;
  const names = input.workspaces.length ? input.workspaces.join(", ") : "Evidence DPH";
  const subject = `Evidence DPH · ${names}`;
  const text = [
    `Přihlášení do Evidence DPH`,
    names !== "Evidence DPH" ? `Prostor: ${names}` : "",
    ``,
    `Kód: ${input.code}`,
    ``,
    `Nebo otevřete odkaz: ${link}`,
    ``,
    `Kód platí omezenou dobu. Pokud jste o něj nežádali, e-mail ignorujte.`,
  ]
    .filter((line) => line !== "")
    .join("\n");
  const html = `
    <div style="font-family:Georgia,serif;background:#f3ead8;padding:24px;color:#1c1915">
      <div style="max-width:440px;margin:0 auto;background:#fffdf7;border:1px solid #c9b89a;padding:24px">
        <p style="margin:0 0 8px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#9b2c2c">Evidence DPH</p>
        <h1 style="margin:0 0 12px;font-size:28px">${escapeHtml(names)}</h1>
        <p style="margin:0 0 16px;color:#5c5346">Kód pro přihlášení:</p>
        <p style="margin:0 0 20px;font-size:32px;letter-spacing:.2em;font-weight:700">${input.code}</p>
        <p style="margin:0 0 20px">
          <a href="${link}" style="display:inline-block;background:#1c1915;color:#f3ead8;text-decoration:none;padding:10px 18px;border-radius:999px">Otevřít náhled</a>
        </p>
        <p style="margin:0;color:#8a7d68;font-size:13px">Pokud jste o kód nežádali, e-mail ignorujte.</p>
      </div>
    </div>
  `;
  return { subject, html, text };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
