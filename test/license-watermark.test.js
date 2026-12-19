// @vitest-environment jsdom
import { generateKeyPairSync, sign, webcrypto } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { LicenseManager } from "apex-commons";
import ApexStock from "../src/ApexStock.js";

// ApexStock is sold from the Premium plan up. A Pro key, or a free Community
// key, is valid but does not include it, so the trial watermark stays: the
// decision reads the plan, never validity alone. Real signed keys, so the
// re-check after asynchronous signature verification runs too.
const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});

const base64url = (buffer) =>
  buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

// Paid keys are v1. Community keys exist only in the APEX2 format, signed with
// their own key pair, which apex-commons trusts through a separate list. A
// Community key in the v1 format is refused outright, so it would not test the
// plan gate at all.
function makeKey(plan) {
  if (plan === "community") {
    const json = {
      v: 2,
      tier: "community",
      iat: "2020-01-01",
      exp: "2999-01-01",
    };
    const signature = sign(
      "sha256",
      Buffer.from(`v2|${json.iat}|${json.exp}|community||`, "utf8"),
      { dsaEncoding: "ieee-p1363", key: privateKey }
    );
    return `APEX2-${base64url(Buffer.from(JSON.stringify(json), "utf8"))}.${base64url(signature)}`;
  }

  const issueDate = "2020-01-01";
  const expiryDate = "2999-01-01";
  const signature = sign(
    "sha256",
    Buffer.from(`v1|${issueDate}|${expiryDate}|${plan}|`, "utf8"),
    { dsaEncoding: "ieee-p1363", key: privateKey }
  );
  const payload = { expiryDate, issueDate, plan, sig: base64url(signature) };
  return `APEX-${Buffer.from(JSON.stringify(payload), "utf8").toString("base64")}`;
}

const settled = () =>
  vi.waitFor(() => {
    expect(LicenseManager.getLicenseStatus().signatureVerified).toBe(true);
  });

const WATERMARK = "[data-apexcharts-watermark]";

/** Run the render-time decision against a bare chart element. */
function decide() {
  const chartEl = document.createElement("div");
  document.body.appendChild(chartEl);
  ApexStock.prototype.handleWatermark.call({ chartEl });
  return chartEl;
}

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: webcrypto,
    });
  }
  // One test pair stands in for both lists; the formats still never cross,
  // because each is verified over its own canonical string.
  const spki = publicKey
    .export({ format: "der", type: "spki" })
    .toString("base64");
  LicenseManager.publicKeysSpki = [spki];
  LicenseManager.publicKeysSpkiV2 = [spki];
});

afterEach(() => {
  document.body.innerHTML = "";
  // An explicit clear always goes through, so each test starts unlicensed.
  ApexStock.setLicense("");
  vi.restoreAllMocks();
});

describe("ApexStock licence watermark", () => {
  it("shows the watermark with no key", () => {
    expect(decide().querySelector(WATERMARK)).not.toBeNull();
  });

  for (const plan of ["community", "pro"]) {
    it(`keeps the watermark with a valid ${plan} key`, async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      ApexStock.setLicense(makeKey(plan));
      const el = decide();
      expect(LicenseManager.isLicenseValid()).toBe(true);
      expect(el.querySelector(WATERMARK)).not.toBeNull();

      await settled();
      expect(el.querySelector(WATERMARK)).not.toBeNull();
    });

    it(`keeps the watermark when a ${plan} key arrives after the render`, async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const el = decide();
      ApexStock.setLicense(makeKey(plan));
      await settled();
      expect(el.querySelector(WATERMARK)).not.toBeNull();
    });
  }

  it("removes the watermark with a Premium key, before and after verification", async () => {
    ApexStock.setLicense(makeKey("premium"));
    const el = decide();
    expect(el.querySelector(WATERMARK)).toBeNull();

    await settled();
    expect(el.querySelector(WATERMARK)).toBeNull();
  });

  it("removes the watermark when a Premium key arrives after the render", async () => {
    const el = decide();
    ApexStock.setLicense(makeKey("premium"));
    await settled();
    expect(el.querySelector(WATERMARK)).toBeNull();
  });
});
