import { BasicSoundBank, BasicMIDI, SoundBankLoader } from "spessasynth_core";
import { describe, expect, it } from "vitest";
import { convertMidi, convertSoundBank } from "./spessa";

// The smallest valid file: one track holding a note on, a note off and end-of-track.
const midi = new Uint8Array([
  0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96,
  0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12, 0, 0x90, 60, 64, 96, 0x80, 60, 64, 0, 0xff, 0x2f, 0,
]);

describe("spessasynth conversions", () => {
  it("writes MIDI that reads back", () => {
    const out = convertMidi(midi);
    expect(BasicMIDI.fromArrayBuffer(out.slice().buffer).tracks.length).toBeGreaterThan(0);
  });
  it.each(["sf2", "dls"])("writes a sound bank as %s that reads back", (target) => {
    const source = new Uint8Array(BasicSoundBank.getSampleSoundBankFile());
    const out = convertSoundBank(source, target);
    expect(SoundBankLoader.fromArrayBuffer(out.slice().buffer).samples.length).toBeGreaterThan(0);
  });
  it("rejects a file that is not MIDI", () => {
    expect(() => convertMidi(new Uint8Array([1, 2, 3]))).toThrow();
  });
});
