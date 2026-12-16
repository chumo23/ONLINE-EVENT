import { describe, expect, it } from "vitest";
import { amzDate, sha256Hex, signRequest } from "../s3";

describe("SigV4 signing", () => {
  // Example from the AWS S3 docs ("Signature Calculations for the Authorization Header",
  // GET Object with a Range header).
  it("matches the AWS documentation example", () => {
    const headers = signRequest({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: { Range: "bytes=0-9" },
      payloadHash: sha256Hex(""),
      credentials: { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1" },
      date: new Date("2013-05-24T00:00:00Z"),
    });
    expect(headers.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });

  it("formats x-amz-date", () => {
    expect(amzDate(new Date("2026-12-24T19:05:09.123Z"))).toBe("20261224T190509Z");
  });
});
