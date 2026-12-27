declare module '*.bin' {
  const bytes: ArrayBuffer
  export default bytes
}

declare module '*.wasm' {
  const wasm: WebAssembly.Module
  export default wasm
}

declare module '*.so' {
  const wasm: WebAssembly.Module
  export default wasm
}
