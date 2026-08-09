import { Resend } from "resend";
import type { Reading } from "./supabase";

// Sends a "danger" alert email via Resend. All of this is optional: if
// RESEND_API_KEY / ALERT_EMAIL_TO aren't set, we just skip silently so the
// dashboard keeps working even before email is configured.
export async function sendDangerAlert(reading: Reading) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.ALERT_EMAIL_TO;
  const from = process.env.ALERT_EMAIL_FROM ?? "alerts@resend.dev";

  if (!apiKey || !to) {
    console.warn(
      "[email] RESEND_API_KEY or ALERT_EMAIL_TO not set, skipping alert email."
    );
    return;
  }

  const resend = new Resend(apiKey);

  const when = new Date(reading.created_at).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
  });

  await resend.emails.send({
    from,
    to,
    subject: `⚠️ Nivel de gas peligroso detectado (${reading.gas_ppm} / 100)`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px;">
        <h2 style="color:#b91c1c;">Alerta: nivel de gas peligroso</h2>
        <p><strong>Dispositivo:</strong> ${reading.device_id}</p>
        <p><strong>Sensor:</strong> ${reading.sensor_type}</p>
        <p><strong>Lectura:</strong> ${reading.gas_ppm} / 100</p>
        <p><strong>Hora:</strong> ${when} (Bogotá)</p>
        <p>Revisa el dashboard para más detalle y el historial de mediciones.</p>
      </div>
    `,
  });
}
