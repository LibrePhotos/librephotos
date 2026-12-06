import { describe, expect, it } from "vitest";
import { shareReach } from "./shareReach";

describe("shareReach", () => {
  it.each([
    "http://localhost:3000/public/p/x",
    "http://LOCALHOST/public/p/x",
    "http://photos.localhost/public/p/x",
    "http://127.0.0.1:8001/public/p/x",
    "http://127.1.2.3/public/p/x",
    "http://0.0.0.0:8001/public/p/x",
    "http://[::1]:8001/public/p/x",
  ])("%s opens on this computer only", link => {
    expect(shareReach(link)).toBe("computer");
  });

  it.each([
    "http://192.168.178.20:3000/public/p/x",
    "http://10.0.0.4/public/p/x",
    "http://172.16.0.1/public/p/x",
    "http://172.31.255.1/public/p/x",
    "http://169.254.10.10/public/p/x",
    "http://[fd12:3456::1]/public/p/x",
    "http://[fe80::1]/public/p/x",
    "http://macbook.local:3000/public/p/x",
    "http://macbook.local./public/p/x",
    "http://nas.fritz.box/public/p/x",
    "http://photos.home.arpa/public/p/x",
    "http://nas:3000/public/p/x",
  ])("%s opens in the home network only", link => {
    expect(shareReach(link)).toBe("home");
  });

  it.each([
    "https://photos.example.com/public/p/x",
    "https://photos.example.com/sub/path/public/p/x",
    "https://localhost.example.com/public/p/x",
    "https://mylocal.com/public/p/x",
    "http://172.32.0.1/public/p/x",
    "http://192.169.0.1/public/p/x",
    "http://8.8.8.8/public/p/x",
    "http://[2a00:1450::1]/public/p/x",
    "https://10.example.com/public/p/x",
    "/public/p/x",
    "",
  ])("%s gets no warning", link => {
    expect(shareReach(link)).toBe("anywhere");
  });
});
