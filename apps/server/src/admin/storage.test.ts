import { describe, expect, it } from "vitest";
import { STORAGE_KEY_RE, sniffUpload } from "../storage";

describe("upload sniffing", () => {
  it("recognises images and PDFs by content, not by name", () => {
    expect(sniffUpload(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.ext).toBe("png");
    expect(sniffUpload(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe("jpg");
    expect(sniffUpload(Buffer.from("GIF89a"))?.ext).toBe("gif");
    expect(sniffUpload(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))?.ext).toBe("webp");
    expect(sniffUpload(Buffer.from("%PDF-1.7\n"))).toEqual({ ext: "pdf", mime: "application/pdf", fileType: "pdf" });
  });
  it("refuses SVG, HTML and anything else", () => {
    expect(sniffUpload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(sniffUpload(Buffer.from("<html>"))).toBeNull();
    expect(sniffUpload(Buffer.alloc(0))).toBeNull();
  });
  it("only serves well-formed storage keys", () => {
    expect(STORAGE_KEY_RE.test("0123456789abcdef01234567.pdf")).toBe(true);
    expect(STORAGE_KEY_RE.test("../secret.pdf")).toBe(false);
    expect(STORAGE_KEY_RE.test("0123456789abcdef01234567.svg")).toBe(false);
  });
});
