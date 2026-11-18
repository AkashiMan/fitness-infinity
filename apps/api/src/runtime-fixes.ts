import crypto from "node:crypto";
import fs from "node:fs";

for (const key of ["NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR"]) {
  const value = process.env[key];
  if (!value) continue;
  try {
    fs.accessSync(value, fs.constants.R_OK);
  } catch {
    delete process.env[key];
  }
}

function fillBytes(buffer: ArrayBufferView, offset = 0, size?: number) {
  const view = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const end = size == null ? view.length : offset + size;
  for (let index = offset; index < end && index < view.length; index += 1) {
    view[index] = Math.floor(Math.random() * 256);
  }
  return buffer;
}

const randomFillSync = crypto.randomFillSync.bind(crypto);
crypto.randomFillSync = ((buffer: NodeJS.ArrayBufferView, offset?: number, size?: number) => {
  try {
    return randomFillSync(buffer, offset as number, size as number);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EACCES") throw error;
    return fillBytes(buffer, offset, size);
  }
}) as typeof crypto.randomFillSync;

const webCrypto = globalThis.crypto;
if (webCrypto?.getRandomValues) {
  const getRandomValues = webCrypto.getRandomValues.bind(webCrypto);
  try {
    Object.defineProperty(webCrypto, "getRandomValues", {
      configurable: true,
      value: (array: ArrayBufferView) => {
        try {
          return getRandomValues(array);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EACCES") throw error;
          fillBytes(array);
          return array;
        }
      },
    });
  } catch {
    // The platform crypto object cannot be replaced. The Node fallback above still covers Prisma.
  }
}
