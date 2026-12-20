// Loads the solid modelling library (manifold-3d) used for connectors and their seats
import Module from '../vendor/manifold.js';
import text from '../vendor/manifold-wasm.js';
export async function load() {
  const raw = atob(text), wasmBinary = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) wasmBinary[i] = raw.charCodeAt(i);
  const wasm = await Module({ wasmBinary, locateFile: (f) => f });
  wasm.setup();
  return wasm;
}
