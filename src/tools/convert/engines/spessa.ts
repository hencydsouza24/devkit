import { BasicMIDI, SoundBankLoader } from "spessasynth_core";

const buffer = (bytes: Uint8Array) => bytes.slice().buffer;

export function convertMidi(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(BasicMIDI.fromArrayBuffer(buffer(bytes)).writeMIDI());
}

export function convertSoundBank(bytes: Uint8Array, target: string): Uint8Array {
  const bank = SoundBankLoader.fromArrayBuffer(buffer(bytes));
  return new Uint8Array(target === "dls" ? bank.writeDLS() : bank.writeSF2());
}
