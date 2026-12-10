// Envio de e-mail pelo Gmail da equipe (SMTP + senha de app).
// Sem GMAIL_USER/GMAIL_APP_PASSWORD (desenvolvimento), o e-mail é só mostrado no console.
import nodemailer from 'nodemailer';

let transport;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
  }
  return transport;
}

export const emailConfigurado = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

export async function enviarEmail({ para, assunto, texto, html }) {
  if (!emailConfigurado()) {
    if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('Gmail não configurado.');
    console.log(`\n[email de desenvolvimento] para: ${para}\nassunto: ${assunto}\n${texto}\n`);
    return;
  }
  await getTransport().sendMail({
    from: `"FB Cycling" <${process.env.GMAIL_USER}>`,
    to: para,
    subject: assunto,
    text: texto,
    html,
  });
}
