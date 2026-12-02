import { connect, find, sockets } from "./east-gate-probe.mjs";

const url = process.env.DOULUO_REALTIME_URL ?? "ws://127.0.0.1:7788/alpha/play";
const key = process.env.DOULUO_TEST_GUEST_KEY;
if (key !== undefined && !/^[0-9a-f]{64}$/i.test(key))
  throw new Error("DOULUO_TEST_GUEST_KEY must be a 32-byte hexadecimal guest credential.");
const routeValue = process.env.DOULUO_TEST_GUEST_ROUTE;
const route = routeValue === undefined ? undefined : Number(routeValue);
if (route !== undefined && (!/^\d{1,3}$/.test(routeValue) || route > 255))
  throw new Error("DOULUO_TEST_GUEST_ROUTE must be an unsigned byte.");

try {
  const guest = await connect(url, route, key === undefined ? undefined : Buffer.from(key, "hex"));
  console.log(JSON.stringify({ player: find(guest), videoSettings: guest.videoSettings, reusedCredential: !!key }));
} finally {
  for (const socket of sockets) socket.close();
}
