const key = "douluo.east-gate.guest.v1";

export function readGuestCredential() {
  try {
    const value = localStorage.getItem(key);
    return /^[0-9a-f]{64}$/.test(value ?? "") ? value : null;
  } catch {
    return null;
  }
}

export function writeGuestCredential(value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Browsers can disable persistent storage.
  }
}

export function credentialBytes(value) {
  return Uint8Array.from(value.match(/../g), (byte) => parseInt(byte, 16));
}
