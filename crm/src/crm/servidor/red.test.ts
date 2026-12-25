import assert from "node:assert/strict";
import test from "node:test";
import { esPrivada, exigirUrlPublica } from "./red";

test("las direcciones públicas pasan y las internas no", async () => {
  for (const ip of ["93.184.216.34", "104.16.50.78", "::ffff:93.184.216.34", "2606:4700::6810:324e"]) assert.equal(esPrivada(ip), false, ip);
  for (const ip of ["127.0.0.1", "10.0.0.1", "172.20.1.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "::ffff:10.0.0.1", "::ffff:169.254.169.254", "::ffff:7f00:1", "fd00::1", "fe80::1", "no-es-ip"]) assert.equal(esPrivada(ip), true, ip);
  await exigirUrlPublica("https://93.184.216.34/x");
  for (const u of ["http://93.184.216.34/", "https://127.0.0.1/", "https://[::ffff:10.0.0.1]/", "https://a:b@93.184.216.34/"]) await assert.rejects(() => exigirUrlPublica(u));
});
