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

function makeKey(plan) {
  const base64url = (buffer) =>
    buffer
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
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
  LicenseManager.publicKeysSpki = [
    publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  ];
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
