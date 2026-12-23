import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = join(root, "native", "polarb-core", "Cargo.toml");
const wasmPath = join(root, "native", "polarb-core", "target", "wasm32-unknown-unknown", "release", "polarb_core.wasm");
const outputPath = join(root, "www", "js", "polarb-core.js");

const cargo = process.env.CARGO || "cargo";
execFileSync(cargo, ["build", "--release", "--target", "wasm32-unknown-unknown", "--manifest-path", manifest], { stdio: "inherit" });

const wasmBase64 = readFileSync(wasmPath).toString("base64");
const runtime = `(function () {
  const wasmBase64 = ${JSON.stringify(wasmBase64)};
  function decodeBase64(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  const module = new WebAssembly.Module(decodeBase64(wasmBase64));
  const instance = new WebAssembly.Instance(module, {});
  const memory = instance.exports.memory;
  const outputPtr = instance.exports.polarb_output_ptr();
  function color(view, offset) {
    return "rgb(" + view[offset] + " " + view[offset + 1] + " " + view[offset + 2] + ")";
  }
  function polarbCorePalette(rgba, pixelCount, stridePixels) {
    const byteLength = pixelCount * 4;
    if (byteLength > rgba.length) return null;
    const inputView = new Uint8Array(memory.buffer, 0, byteLength);
    inputView.set(rgba.subarray(0, byteLength));
    const written = instance.exports.polarb_palette(0, pixelCount, stridePixels);
    if (written !== 9) return null;
    const outputView = new Uint8Array(memory.buffer, outputPtr, 9);
    return {
      primary: color(outputView, 0),
      secondary: color(outputView, 3),
      average: color(outputView, 6)
    };
  }
  window.polarbCorePalette = polarbCorePalette;
})();`;

writeFileSync(outputPath, runtime + "\n");
console.log("Built polarb-core wasm and generated www/js/polarb-core.js");
