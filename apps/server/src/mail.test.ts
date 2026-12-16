import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildMessage, codeEmail, sendMail, smtpConfigFromEnv } from "./mail";

/** A tiny fake SMTP server that records the conversation. */
let server: net.Server;
let port = 0;
const sessions: string[][] = [];

beforeAll(async () => {
  server = net.createServer((sock) => {
    const log: string[] = [];
    sessions.push(log);
    let inData = false;
    let buf = "";
    sock.write("220 fake ESMTP\r\n");
    sock.on("data", (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        log.push(line);
        if (inData) {
          if (line === ".") {
            inData = false;
            sock.write("250 queued\r\n");
          }
          continue;
        }
        if (line.startsWith("EHLO")) sock.write("250-fake\r\n250 AUTH PLAIN\r\n");
        else if (line.startsWith("AUTH PLAIN")) sock.write(line.endsWith(Buffer.from("\0me\0secret").toString("base64")) ? "235 ok\r\n" : "535 bad\r\n");
        else if (line.startsWith("MAIL") || line.startsWith("RCPT")) sock.write("250 ok\r\n");
        else if (line === "DATA") {
          inData = true;
          sock.write("354 go\r\n");
        } else if (line === "QUIT") sock.end("221 bye\r\n");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as net.AddressInfo).port;
});
afterAll(() => server.close());

const cfg = () => ({ host: "127.0.0.1", port, user: "me", pass: "secret", from: "Snow Town <me@gmail.com>", insecureForTests: true });

describe("sendMail", () => {
  it("authenticates and sends one message", async () => {
    await sendMail(cfg(), { to: "you@gmail.com", subject: "123456 is your code", text: "Your code is 123456" });
    const log = sessions.at(-1)!;
    expect(log).toContain("MAIL FROM:<me@gmail.com>");
    expect(log).toContain("RCPT TO:<you@gmail.com>");
    expect(log).toContain("Subject: 123456 is your code");
    expect(log.at(-1)).toBe("QUIT");
  });

  it("fails on a wrong password", async () => {
    await expect(sendMail({ ...cfg(), pass: "nope" }, { to: "you@gmail.com", subject: "x", text: "y" })).rejects.toThrow(/535/);
  });

  it("refuses header injection", async () => {
    await expect(sendMail(cfg(), { to: "you@gmail.com\r\nBcc: x@y.z", subject: "x", text: "y" })).rejects.toThrow(/header/);
  });
});

describe("message building", () => {
  it("encodes non-ASCII subjects and dot-safe bodies", () => {
    const m = buildMessage({ from: "a@b.c", host: "h" }, { to: "x@y.z", subject: "验证码", text: "hi", html: "<b>hi</b>" });
    expect(m).toContain("Subject: =?UTF-8?B?");
    expect(m).toContain("multipart/alternative");
    const e = codeEmail("654321", "signup", "Snow Town");
    expect(e.subject).toContain("654321");
    expect(e.text).toContain("finish signing up");
  });

  it("reads SMTP settings from env, stripping spaces from Gmail app passwords", () => {
    expect(smtpConfigFromEnv({})).toBeNull();
    const c = smtpConfigFromEnv({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "me@gmail.com", SMTP_PASS: "abcd efgh ijkl mnop" });
    expect(c).toMatchObject({ port: 465, pass: "abcdefghijklmnop", from: "me@gmail.com" });
  });
});
