class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0]
    if (!input || input.length === 0 || !input[0]) return true

    const length = input[0].length
    const mono = new Float32Array(length)
    const channels = input.length
    for (let i = 0; i < length; i++) {
      let sum = 0
      for (let c = 0; c < channels; c++) {
        sum += input[c][i] || 0
      }
      mono[i] = sum / channels
    }
    this.port.postMessage(mono, [mono.buffer])
    return true
  }
}

registerProcessor('pcm-capture', PcmCaptureProcessor)
