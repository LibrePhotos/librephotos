import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  applyAndroidRequestDeadline,
  COMPLETE_IDLE_MINUTES,
  COMPLETE_PATH,
  REQUEST_IDLE_MINUTES,
} from "../../../plugins/withAndroidRequestDeadline.js";
import { REQUEST_LIMIT_MS } from "../../lib/requests";
import { COMPLETE_LIMIT_MS } from "../upload/expo-transport";

jest.mock("expo-file-system", () => ({}));
jest.mock("expo-file-system/legacy", () => ({}));
jest.mock("expo-media-library/legacy", () => ({}));

const template = `package com.librephotosmobile

import android.app.Application
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative

class MainApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
`;

function applied(contents = template): string {
  return applyAndroidRequestDeadline({ contents, language: "kt" }).contents;
}

describe("the Android request deadline plugin", () => {
  it("sets OkHttp idle timeouts before React Native starts", () => {
    const result = applied();
    expect(result).toContain("import com.facebook.react.modules.network.OkHttpClientProvider");
    expect(result).toContain("import java.util.concurrent.TimeUnit");
    expect(result).toContain("OkHttpClientProvider.setOkHttpClientFactory");
    expect(result).toContain(".connectTimeout(2, TimeUnit.MINUTES)");
    expect(result).toContain(".readTimeout(2, TimeUnit.MINUTES)");
    expect(result).toContain(".writeTimeout(2, TimeUnit.MINUTES)");
    expect(result.indexOf("OkHttpClientProvider.setOkHttpClientFactory")).toBeLessThan(result.indexOf("loadReactNative(this)"));
  });

  it("sets no total call deadline, so a long transfer that keeps moving is not cut off", () => {
    expect(applied()).not.toContain("callTimeout");
  });

  it("waits ten minutes for the answer to the end of an upload", () => {
    const result = applied();
    expect(result).toContain("import okhttp3.Interceptor");
    expect(result).toContain('request.url.encodedPath.endsWith("/api/upload/complete/")');
    expect(result).toContain("chain.withReadTimeout(10, TimeUnit.MINUTES).proceed(request)");
  });

  it("keeps the limits of the JavaScript side", () => {
    expect(REQUEST_IDLE_MINUTES * 60_000).toBe(REQUEST_LIMIT_MS);
    expect(COMPLETE_IDLE_MINUTES * 60_000).toBe(COMPLETE_LIMIT_MS);
    expect(readFileSync(join(__dirname, "../upload/expo-transport.ts"), "utf8")).toContain(`\${base()}${COMPLETE_PATH}`);
  });

  it("shares one HTTP cache between every client it creates", () => {
    const result = applied();
    expect(result).toContain("import okhttp3.Cache");
    expect(result).toContain("import java.io.File");
    expect(result).toContain("OkHttpClientProvider.createClientBuilder()");
    expect(result).not.toContain("createClientBuilder(applicationContext)");
    const cacheAt = result.indexOf('Cache(File(cacheDir, "http-cache")');
    expect(cacheAt).toBeGreaterThan(-1);
    expect(cacheAt).toBeLessThan(result.indexOf("OkHttpClientProvider.setOkHttpClientFactory"));
    expect(result).toContain(".cache(requestCache)");
  });

  it("is stable when prebuild runs again", () => {
    const once = applied();
    expect(applied(once)).toBe(once);
  });

  it("runs during Expo prebuild", () => {
    const Config = z.object({ expo: z.object({ plugins: z.array(z.unknown()).optional() }) });
    const config = Config.parse(JSON.parse(readFileSync(join(__dirname, "../../../app.json"), "utf8")));
    expect(config.expo.plugins).toContain("./plugins/withAndroidRequestDeadline.js");
  });

  it("fails closed when the generated application changes shape", () => {
    expect(() => applied("package com.librephotosmobile\n")).toThrow();
  });

  it("refuses a Java MainApplication", () => {
    expect(() => applyAndroidRequestDeadline({ contents: template, language: "java" })).toThrow(/Kotlin/);
  });
});
