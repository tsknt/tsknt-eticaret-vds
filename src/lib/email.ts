export type EmailProvider = "brevo" | "ses" | "smtp" | "resend";

export type EmailConfig = {
  provider: EmailProvider;
  fromName: string;
  fromAddress: string;
  marketingFromAddress: string;
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure?: boolean | null;
  smtpUser?: string | null;
  smtpPass?: string | null;
  resendApiKey?: string | null;
};

export type EmailPayload = {
  to: string | string[];
  from?: string;
  subject: string;
  html: string;
  text?: string;
};

export type EmailSendResult = { ok: true; provider: EmailProvider; messageId?: string } | { ok: false; error: string };

const PROVIDERS: EmailProvider[] = ["brevo", "ses", "smtp", "resend"];

export function normalizeEmailProvider(value: string | null | undefined): EmailProvider {
  const v = (value ?? "").trim().toLowerCase();
  return PROVIDERS.includes(v as EmailProvider) ? (v as EmailProvider) : "smtp";
}

/** Reads email configuration from the single store_settings row (server-only). */
export async function getEmailConfig(): Promise<EmailConfig | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("store_settings")
    .select(
      "store_name, email_provider, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass, email_from_name, email_from_address, marketing_from_address, resend_api_key",
    )
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    provider: normalizeEmailProvider(data.email_provider),
    fromName: data.email_from_name?.trim() || data.store_name?.trim() || "Mağaza",
    fromAddress: data.email_from_address?.trim() || "",
    marketingFromAddress: data.marketing_from_address?.trim() || data.email_from_address?.trim() || "",
    smtpHost: data.smtp_host,
    smtpPort: data.smtp_port,
    smtpSecure: data.smtp_secure,
    smtpUser: data.smtp_user,
    smtpPass: data.smtp_pass,
    resendApiKey: data.resend_api_key,
  };
}

function defaultFrom(config: EmailConfig): string {
  return config.fromAddress ? `"${config.fromName}" <${config.fromAddress}>` : config.fromName;
}

async function sendViaSmtp(config: EmailConfig, payload: EmailPayload): Promise<EmailSendResult> {
  const nodemailer = await import("nodemailer");
  const host = config.smtpHost?.trim();
  const port = config.smtpPort ?? 587;
  const secure = config.smtpSecure ?? port === 465;
  const user = config.smtpUser?.trim() ?? "";
  const pass = config.smtpPass?.trim() ?? "";
  if (!host) return { ok: false, error: "SMTP sunucu adresi tanımlı değil" };
  const transporter = nodemailer.createTransport({ host, port, secure, auth: user ? { user, pass } : undefined });
  try {
    const info = await transporter.sendMail({
      from: payload.from || defaultFrom(config),
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
    return { ok: true, provider: config.provider, messageId: info.messageId };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "SMTP gönderimi başarısız" };
  }
}

async function sendViaResend(config: EmailConfig, payload: EmailPayload): Promise<EmailSendResult> {
  const apiKey = config.resendApiKey?.trim();
  if (!apiKey) return { ok: false, error: "Resend API anahtarı tanımlı değil" };
  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);
  const from = payload.from || defaultFrom(config);
  const result = await resend.emails.send({
    from,
    to: Array.isArray(payload.to) ? payload.to : [payload.to],
    subject: payload.subject,
    html: payload.html,
    ...(payload.text ? { text: payload.text } : {}),
  });
  if (result.error) return { ok: false, error: result.error.message };
  return { ok: true, provider: "resend", messageId: result.data?.id };
}

/** Sends an email through the configured provider and logs the result. */
export async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const config = await getEmailConfig();
  if (!config) return { ok: false, error: "E-posta ayarları tanımlı değil" };
  if (!config.fromAddress) return { ok: false, error: "Gönderen e-posta adresi tanımlı değil" };

  const recipients = Array.isArray(payload.to) ? payload.to : [payload.to];
  const primaryTo = recipients[0] ?? "";

  const { data: log } = await supabaseAdmin
    .from("email_logs")
    .insert({ template: "manual", to_address: primaryTo, subject: payload.subject, status: "pending", provider: config.provider })
    .select("id")
    .single();

  let result: EmailSendResult;
  if (config.provider === "resend") {
    result = await sendViaResend(config, payload);
  } else {
    result = await sendViaSmtp(config, payload);
  }

  if (log) {
    await supabaseAdmin
      .from("email_logs")
      .update({
        status: result.ok ? "sent" : "failed",
        error_message: result.ok ? null : result.error,
        updated_at: new Date().toISOString(),
      })
      .eq("id", log.id);
  }

  return result;
}

/** Low-level helper to send and log a templated email. */
export async function sendTemplatedEmail(
  template: string,
  payload: EmailPayload,
): Promise<EmailSendResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const config = await getEmailConfig();
  if (!config) return { ok: false, error: "E-posta ayarları tanımlı değil" };
  if (!config.fromAddress) return { ok: false, error: "Gönderen e-posta adresi tanımlı değil" };

  const recipients = Array.isArray(payload.to) ? payload.to : [payload.to];
  const primaryTo = recipients[0] ?? "";

  const { data: log } = await supabaseAdmin
    .from("email_logs")
    .insert({ template, to_address: primaryTo, subject: payload.subject, status: "pending", provider: config.provider })
    .select("id")
    .single();

  const result = config.provider === "resend" ? await sendViaResend(config, payload) : await sendViaSmtp(config, payload);

  if (log) {
    await supabaseAdmin
      .from("email_logs")
      .update({
        status: result.ok ? "sent" : "failed",
        error_message: result.ok ? null : result.error,
        updated_at: new Date().toISOString(),
      })
      .eq("id", log.id);
  }

  return result;
}

/** Quick presets for supported providers. */
export const EMAIL_PRESETS: Record<Exclude<EmailProvider, "smtp" | "resend">, { host: string; port: number; secure: boolean; user?: string }> = {
  brevo: { host: "smtp-relay.brevo.com", port: 587, secure: false },
  ses: { host: "email-smtp.eu-west-1.amazonaws.com", port: 587, secure: false },
};
