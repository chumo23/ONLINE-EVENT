import { randomBytes } from "node:crypto";
import net from "node:net";
import tls from "node:tls";

/**
 * Minimal SMTP client (no dependency) for verification codes.
 * - port 465: TLS from the start (Gmail: smtp.gmail.com:465 with an App Password)
 * - port 587 / 25: plain, upgraded with STARTTLS when the server offers it
 * AUTH PLAIN, one message per connection.
 */

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  /** TLS from the first byte (465). Default: port === 465. */
  secure?: boolean;
  /** Tests only: talk plain text and skip STARTTLS. */
  insecureForTests?: boolean;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Reads SMTP_* from the environment; null when not configured (codes then go to the server log). */
export function smtpConfigFromEnv(env = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS?.replace(/\s+/g, ""); // Gmail shows App Passwords in groups of four
  if (!host || !user || !pass) return null;
  const port = Number(env.SMTP_PORT || 465);
  return { host, port, user, pass, from: env.SMTP_FROM?.trim() || user };
}

/** Line-based SMTP conversation over a socket that can be swapped for its TLS upgrade. */
class SmtpSession {
  private buf = "";
  private waiters: ((line: string) => void)[] = [];
  private lines: string[] = [];
  private failed: Error | null = null;

  constructor(private socket: net.Socket) {
    this.attach(socket);
  }

  attach(socket: net.Socket) {
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.on("data", (d: string) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf("\r\n")) >= 0) {
        const line = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + 2);
        const w = this.waiters.shift();
        if (w) w(line);
        else this.lines.push(line);
      }
    });
    socket.on("error", (e) => (this.failed = e));
  }

  private nextLine(timeoutMs = 15000): Promise<string> {
    if (this.failed) return Promise.reject(this.failed);
    const ready = this.lines.shift();
    if (ready !== undefined) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("SMTP timeout")), timeoutMs);
      this.waiters.push((l) => {
        clearTimeout(t);
        resolve(l);
      });
    });
  }

  /** Reads one (possibly multi-line) reply; throws unless its code is in `ok`. */
  async reply(ok: number[]): Promise<string[]> {
    const out: string[] = [];
    for (;;) {
      const line = await this.nextLine();
      out.push(line);
      if (line[3] !== "-") break;
    }
    const code = Number(out[out.length - 1]!.slice(0, 3));
    if (!ok.includes(code)) throw new Error(`SMTP ${code}: ${out.join(" | ").slice(0, 300)}`);
    return out;
  }

  async cmd(line: string, ok: number[]) {
    this.socket.write(line + "\r\n");
    return this.reply(ok);
  }

  get raw() {
    return this.socket;
  }
}

const connect = (cfg: SmtpConfig): Promise<net.Socket> =>
  new Promise((resolve, reject) => {
    const secure = !cfg.insecureForTests && (cfg.secure ?? cfg.port === 465);
    const s = secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host }, () => resolve(s))
      : net.connect({ host: cfg.host, port: cfg.port }, () => resolve(s));
    s.once("error", reject);
    s.setTimeout(20000, () => s.destroy(new Error("SMTP connection timeout")));
  });

/** "=?UTF-8?B?...?=" so non-ASCII subjects survive. */
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
const b64lines = (s: string) => Buffer.from(s).toString("base64").replace(/.{76}/g, "$&\r\n");

export function buildMessage(cfg: Pick<SmtpConfig, "from" | "host">, msg: MailMessage, now = new Date()): string {
  const boundary = "b" + randomBytes(12).toString("hex");
  const headers = [
    `From: ${cfg.from}`,
    `To: ${msg.to}`,
    `Subject: ${encodeHeader(msg.subject)}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${randomBytes(12).toString("hex")}@${cfg.host}>`,
    "MIME-Version: 1.0",
  ];
  const body = msg.html
    ? [
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        b64lines(msg.text),
        `--${boundary}`,
        "Content-Type: text/html; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        b64lines(msg.html),
        `--${boundary}--`,
      ]
    : ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines(msg.text)];
  return [...headers, ...body].join("\r\n");
}

const addr = (s: string) => {
  const m = /<([^>]+)>/.exec(s);
  return (m ? m[1]! : s).trim();
};

export async function sendMail(cfg: SmtpConfig, msg: MailMessage): Promise<void> {
  if (/[\r\n]/.test(msg.to + msg.subject)) throw new Error("bad header");
  let socket = await connect(cfg);
  const s = new SmtpSession(socket);
  try {
    await s.reply([220]);
    let ehlo = await s.cmd(`EHLO ${cfg.insecureForTests ? "localhost" : "ves.local"}`, [250]);
    const secure = !cfg.insecureForTests && (cfg.secure ?? cfg.port === 465);
    if (!secure && !cfg.insecureForTests) {
      if (!ehlo.some((l) => /STARTTLS/i.test(l))) throw new Error("SMTP server offers no STARTTLS; refusing to send the password in clear text");
      await s.cmd("STARTTLS", [220]);
      socket.removeAllListeners("data");
      socket = await new Promise<net.Socket>((resolve, reject) => {
        const t = tls.connect({ socket, servername: cfg.host }, () => resolve(t));
        t.once("error", reject);
      });
      s.attach(socket);
      ehlo = await s.cmd("EHLO ves.local", [250]);
    }
    const plain = Buffer.from(`\0${cfg.user}\0${cfg.pass}`).toString("base64");
    await s.cmd(`AUTH PLAIN ${plain}`, [235]);
    await s.cmd(`MAIL FROM:<${addr(cfg.from)}>`, [250]);
    await s.cmd(`RCPT TO:<${addr(msg.to)}>`, [250, 251]);
    await s.cmd("DATA", [354]);
    // Dot-stuffing: lines starting with "." get another one.
    const data = buildMessage(cfg, msg).replace(/^\./gm, "..");
    await s.cmd(`${data}\r\n.`, [250]);
    await s.cmd("QUIT", [221]).catch(() => undefined);
  } finally {
    s.raw.destroy();
  }
}

/** The verification code email. */
export function codeEmail(code: string, purpose: "signup" | "reset", eventName: string): Omit<MailMessage, "to"> {
  const what = purpose === "signup" ? "finish signing up" : "reset your password";
  const text = `Your ${eventName} code is ${code}\n\nEnter it to ${what}. It expires in 10 minutes.\nIf you didn't ask for this, you can ignore this email.`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#1d2a3a">
<h2 style="margin:0 0 12px">❄️ ${escapeHtml(eventName)}</h2>
<p>Enter this code to ${what}:</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:16px 0;color:#c4323a">${code}</p>
<p style="color:#6a7a91;font-size:13px">It expires in 10 minutes. If you didn't ask for this, you can ignore this email.</p>
</div>`;
  return { subject: `${code} is your ${eventName} code`, text, html };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
