const { AndroidConfig, CodeGenerator, withMainApplication } = require("expo/config-plugins");

const FACTORY_SOURCE = `    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder(applicationContext)
        .callTimeout(2, TimeUnit.MINUTES)
        .build()
    }`;

function applyAndroidRequestDeadline(modResults) {
  const contents = AndroidConfig.CodeMod.addImports(
    modResults.contents,
    ["com.facebook.react.modules.network.OkHttpClientProvider", "java.util.concurrent.TimeUnit"],
    modResults.language === "java"
  );
  const merged = CodeGenerator.mergeContents({
    src: contents,
    newSrc: FACTORY_SOURCE,
    tag: "android-request-deadline",
    anchor: /^\s*loadReactNative\(this\)$/m,
    offset: 0,
    comment: "    //",
  });
  return { ...modResults, contents: merged.contents };
}

function withAndroidRequestDeadline(config) {
  return withMainApplication(config, (config) => ({
    ...config,
    modResults: applyAndroidRequestDeadline(config.modResults),
  }));
}

module.exports = withAndroidRequestDeadline;
module.exports.applyAndroidRequestDeadline = applyAndroidRequestDeadline;
