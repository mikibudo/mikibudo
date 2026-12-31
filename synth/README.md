# Tidecaster

An original wavetable synthesizer plugin for Ableton Live and other hosts (VST3, plus AU on Mac and a standalone app).

It covers the same ground as modern wavetable synths, with its own name, design, sounds and code. It does not open Serum presets.

- 3 oscillators, each Wavetable, Sample or Grain, with up to 8 unison voices and 10 warp modes (including FM, Ring and AM)
- 12 built-in wavetables and 4 built-in samples. Load or drop in your own WAV, AIFF, FLAC, OGG or MP3
- Sub oscillator, noise, 2 filters with 9 types
- 4 envelopes, 4 drawable LFOs, 4 macros, 16 modulation slots
- Distortion, chorus, phaser, EQ, three-band compressor, delay, reverb
- Arpeggiator, 24 presets, 16 voices, mono and legato with glide

## Install

Needs macOS 10.13 or later, or 64-bit Windows 10 or later, and Live 10.1 or later.

Download the build for your computer from the repository's **Actions** tab: open the latest "Tidecaster" run and look under Artifacts (you must be signed in to GitHub).

**Mac:** unzip, then copy `Tidecaster.vst3` to `~/Library/Audio/Plug-Ins/VST3`. The plugin is not signed with an Apple developer certificate, so macOS blocks it until you run this in Terminal:

```bash
xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/Tidecaster.vst3
```

**Windows:** unzip, then copy the `Tidecaster.vst3` folder to `C:\Program Files\Common Files\VST3`.

**Live:** open Settings > Plug-Ins, turn on the VST3 system folders, and press Rescan. Tidecaster appears in the browser under Plug-Ins. Drag it onto a MIDI track.

## MIDI controller

1. In Live's Settings > Link, Tempo & MIDI, turn on **Track** for your controller's input.
2. Arm the track. Keys, velocity, aftertouch, pitch bend, mod wheel and sustain pedal work straight away.
3. Right-click any control in Tidecaster, choose **MIDI Learn**, then move a knob on your controller.

The MIDI page shows what your controller sends and everything you have mapped. The map is saved with the Live set, and changing preset keeps it. "Use this map in new projects" makes it the default. If a knob is already mapped in Live's own MIDI Map mode, Live keeps it and Tidecaster does not see it.

## Playing with sound

- Drag an Env, LFO, Macro or other source tag onto a knob to modulate it. Alt-drag the knob to change the amount.
- Shift-drag for fine control, double-click to reset, right-click for everything else.
- LFO: drag points, drag between points to bend the line, double-click to add or remove a point. Hold Shift to ignore the grid.
- FM, Ring and AM listen to the next oscillator: A hears B, B hears C, C hears Sub. Set the modulator's Level to 0 if you only want its effect.
- Projects and presets store the location of your own sound files, not the audio, so keep the files in place.

## Build

    cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
    cmake --build build --config Release

`TideTests` plays the plugin offline and checks tuning, aliasing, presets, MIDI and saved state.

Built with [JUCE](https://juce.com), used here under the AGPLv3. If you distribute the plugin, follow that licence or get a commercial JUCE licence. The Barlow font is under the SIL Open Font License (`assets/OFL.txt`).
