const { AndroidConfig, CodeGenerator, withMainApplication } = require("expo/config-plugins");

const REQUEST_IDLE_MINUTES = 2;
const COMPLETE_IDLE_MINUTES = 10;
const COMPLETE_PATH = "/api/upload/complete/";

const FACTORY_SOURCE = `    val requestCache = Cache(File(cacheDir, "http-cache"), 10L * 1024 * 1024)
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder()
        .cache(requestCache)
        .connectTimeout(${REQUEST_IDLE_MINUTES}, TimeUnit.MINUTES)
        .readTimeout(${REQUEST_IDLE_MINUTES}, TimeUnit.MINUTES)
        .writeTimeout(${REQUEST_IDLE_MINUTES}, TimeUnit.MINUTES)
        .addInterceptor(Interceptor { chain ->
          val request = chain.request()
          if (request.url.encodedPath.endsWith("${COMPLETE_PATH}")) {
            chain.withReadTimeout(${COMPLETE_IDLE_MINUTES}, TimeUnit.MINUTES).proceed(request)
          } else {
            chain.proceed(request)
          }
        })
        .build()
    }`;

function applyAndroidRequestDeadline(modResults) {
  if (modResults.language !== "kt") {
    throw new Error(`withAndroidRequestDeadline writes Kotlin, but MainApplication is ${modResults.language}`);
  }
  const contents = AndroidConfig.CodeMod.addImports(
    modResults.contents,
    [
      "com.facebook.react.modules.network.OkHttpClientProvider",
      "java.io.File",
      "java.util.concurrent.TimeUnit",
      "okhttp3.Cache",
      "okhttp3.Interceptor",
    ],
    false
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
module.exports.REQUEST_IDLE_MINUTES = REQUEST_IDLE_MINUTES;
module.exports.COMPLETE_IDLE_MINUTES = COMPLETE_IDLE_MINUTES;
module.exports.COMPLETE_PATH = COMPLETE_PATH;
