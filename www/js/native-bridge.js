import { App } from "@capacitor/app";

App.addListener("backButton", ({ canGoBack }) => {
  // Let the web view pop its own history entry; popstate closes the
  // top-most PolarB surface (queue, player, dialog, then page).
  if (canGoBack) {
    window.history.back();
    return;
  }

  const handled = typeof window.PolarBHandleBack === "function"
    ? window.PolarBHandleBack()
    : false;

  if (!handled) App.exitApp();
});
