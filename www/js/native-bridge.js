import { App } from "@capacitor/app";

App.addListener("backButton", () => {
  const handled = typeof window.PolarBHandleBack === "function"
    ? window.PolarBHandleBack()
    : false;

  if (!handled) App.exitApp();
});
