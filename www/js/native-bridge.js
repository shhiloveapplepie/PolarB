import { App } from "@capacitor/app";

App.addListener("backButton", ({ canGoBack }) => {
  const handled = typeof window.PolarBHandleBack === "function"
    ? window.PolarBHandleBack()
    : false;

  if (!handled && !canGoBack) {
    App.exitApp();
  }
});
