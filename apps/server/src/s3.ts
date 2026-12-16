import { createHash, createHmac } from "node:crypto";

/**
 * Minimal AWS Signature Version 4 for S3-compatible object storage (Cloudflare R2,
 * AWS S3, MinIO, Backblaze B2…). Only what the upload adapter needs: signed PUT/GET/HEAD
 * with all headers signed. No SDK dependency.
 */
export interface SigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  /** R2 uses "auto". */
  region: string;
  service?: string;
}

export const sha256Hex = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();

/** RFC 3986 encoding as S3 expects it (keeps "/" in paths). */
const encodePath = (path: string) =>
  path
    .split("/")
    .map((s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");

/** "20130524T000000Z" */
export const amzDate = (d: Date) => d.toISOString().replace(/[:-]|\.\d{3}/g, "");

/**
 * Returns the headers to send (the given ones + host, x-amz-date, x-amz-content-sha256,
 * authorization). `payloadHash` is the hex SHA-256 of the body ("" body for GET).
 */
export function signRequest(opts: {
  method: string;
  url: URL;
  headers?: Record<string, string>;
  payloadHash: string;
  credentials: SigV4Credentials;
  date?: Date;
}): Record<string, string> {
  const { method, url, payloadHash, credentials } = opts;
  const service = credentials.service ?? "s3";
  const now = amzDate(opts.date ?? new Date());
  const day = now.slice(0, 8);

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers ?? {})) headers[k.toLowerCase()] = v.trim();
  headers.host = url.host;
  headers["x-amz-date"] = now;
  headers["x-amz-content-sha256"] = payloadHash;

  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join("");
  const signedHeaders = names.join(";");
  const query = [...url.searchParams.entries()]
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .sort()
    .join("&");
  const canonicalRequest = [method, encodePath(decodeURIComponent(url.pathname)), query, canonicalHeaders, signedHeaders, payloadHash].join("\n");

  const scope = `${day}/${credentials.region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", now, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${credentials.secretAccessKey}`, day);
  const kSigning = hmac(hmac(hmac(kDate, credentials.region), service), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
