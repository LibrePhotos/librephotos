import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { applyAndroidRequestDeadline } from "../../../plugins/withAndroidRequestDeadline.js";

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
  it("sets an OkHttp call deadline before React Native starts", () => {
    const result = applied();
    expect(result).toContain("import com.facebook.react.modules.network.OkHttpClientProvider");
    expect(result).toContain("import java.util.concurrent.TimeUnit");
    expect(result).toContain("OkHttpClientProvider.setOkHttpClientFactory");
    expect(result).toContain(".callTimeout(2, TimeUnit.MINUTES)");
    expect(result.indexOf("OkHttpClientProvider.setOkHttpClientFactory")).toBeLessThan(result.indexOf("loadReactNative(this)"));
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
});
