import { createTransport, type Transporter } from "nodemailer-v10";

type SendPasswordResetEmailInput = {
  to: string;
  name: string;
  resetUrl: string;
};

type SendPasswordResetEmailResult = {
  delivered: boolean;
};

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;

  if (transporter) return transporter;

  const port = Number.parseInt(process.env.SMTP_PORT ?? "465", 10);
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : Number.isFinite(port)
      ? port === 465
      : true;

  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;

  transporter = createTransport({
    host,
    port: Number.isFinite(port) ? port : 465,
    secure,
    auth: user && password ? { user, pass: password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return transporter;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim());
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendPasswordResetEmail({
  to,
  name,
  resetUrl,
}: SendPasswordResetEmailInput): Promise<SendPasswordResetEmailResult> {
  const transport = getTransporter();

  if (!transport) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP не настроен: отправка писем для сброса пароля недоступна.");
    }
    return { delivered: false };
  }

  const from = process.env.EMAIL_FROM?.trim() || "DigitalMenu <no-reply@example.com>";
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(resetUrl);

  await transport.sendMail({
    from,
    to,
    subject: "Сброс пароля в DigitalMenu",
    text: [
      `Здравствуйте, ${name}!`,
      "",
      "Вы запросили сброс пароля в DigitalMenu. Ссылка действует 60 минут:",
      resetUrl,
      "",
      "Если вы не запрашивали сброс, просто проигнорируйте это письмо.",
      "",
      "— DigitalMenu",
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#1c1917;max-width:560px">
        <h2 style="margin:0 0 16px;font-size:20px">Сброс пароля в DigitalMenu</h2>
        <p>Здравствуйте, ${safeName}!</p>
        <p>Вы запросили сброс пароля. Ссылка действует <strong>60 минут</strong>:</p>
        <p style="margin:24px 0">
          <a href="${safeUrl}" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#b45309;color:#fff;text-decoration:none">
            Задать новый пароль
          </a>
        </p>
        <p style="font-size:13px;color:#78716c">
          Если кнопка не работает, скопируйте ссылку в браузер:<br>
          <a href="${safeUrl}" style="color:#b45309">${safeUrl}</a>
        </p>
        <p style="font-size:13px;color:#78716c">
          Если вы не запрашивали сброс, просто проигнорируйте письмо.
        </p>
      </div>
    `,
  });

  return { delivered: true };
}
