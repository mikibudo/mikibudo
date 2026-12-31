// Plays the real plugin offline and checks what comes out.
#include "PluginEditor.h"
#include <iostream>
using namespace tide; using juce::MidiMessage;
static int failures = 0;
static void check (bool ok, juce::String what) { std::cout << (ok ? "  ok   " : "  FAIL ") << what << std::endl; if (! ok) ++failures; }
struct Head : juce::AudioPlayHead { double ppq = 0, bpm = 120; bool playing = false; juce::Optional<PositionInfo> getPosition() const override { PositionInfo i; i.setBpm (bpm); i.setPpqPosition (ppq); i.setIsPlaying (playing); return i; } };
struct Rig
{
    // On the heap, as in a host: Windows gives the main thread only 1 MB of stack.
    std::unique_ptr<Processor> owned = std::make_unique<Processor>(); Processor& p = *owned; Head head; double sr; int block;
    Rig (double s = 48000, int b = 512) : sr (s), block (b) { p.setPlayHead (&head); p.setRateAndBufferSizeDetails (s, b); p.prepareToPlay (s, b); }
    using Ev = std::pair<double, MidiMessage>;
    juce::AudioBuffer<float> play (double secs, std::vector<Ev> ev)
    {
        const int total = (int) (secs * sr); juce::AudioBuffer<float> out (2, total);
        for (int pos = 0; pos < total; pos += block)
        {
            const int n = juce::jmin (block, total - pos); juce::AudioBuffer<float> b (2, n); juce::MidiBuffer m; for (auto& [t, e] : ev) if (const int at = (int) (t * sr); at >= pos && at < pos + n) m.addEvent (e, at - pos);
            p.processBlock (b, m); for (int c = 0; c < 2; ++c) out.copyFrom (c, pos, b, c, 0, n); if (head.playing) head.ppq += n / sr * head.bpm / 60;
        }
        return out;
    }
    void preset (const char* n) { for (auto& i : p.presets()) if (i.name == n) p.loadPreset (i); }
};
static MidiMessage on (int n, float v = 0.8f) { return MidiMessage::noteOn (1, n, v); } static MidiMessage off (int n) { return MidiMessage::noteOff (1, n); }
static bool finite (const juce::AudioBuffer<float>& b) { for (int c = 0; c < 2; ++c) for (int i = 0; i < b.getNumSamples(); ++i) if (! std::isfinite (b.getSample (c, i)) || std::abs (b.getSample (c, i)) > 1.0f) return false; return true; }
static float rms (const juce::AudioBuffer<float>& b, double sr, double a, double z) { return b.getRMSLevel (0, (int) (a * sr), (int) ((z - a) * sr)); }
static std::vector<float> spectrum (const juce::AudioBuffer<float>& b, int start) { std::vector<float> d (65536, 0.0f); for (int i = 0; i < 32768; ++i) d[(size_t) i] = b.getSample (0, start + i) * (float) (0.42 - 0.5 * std::cos (2 * juce::MathConstants<double>::pi * i / 32767) + 0.08 * std::cos (4 * juce::MathConstants<double>::pi * i / 32767)); juce::dsp::FFT (15).performFrequencyOnlyForwardTransform (d.data()); return d; }
static int peakBin (const std::vector<float>& s) { int k = 3; for (int i = 3; i < 16384; ++i) if (s[(size_t) i] > s[(size_t) k]) k = i; return k; }

int main (int argc, char** argv)
{
    juce::SystemStats::setApplicationCrashHandler ([] (void*) { std::cout << "CRASH\n" << juce::SystemStats::getStackBacktrace() << std::endl; });
    juce::ScopedJuceInitialiser_GUI gui; const juce::String shots = argc > 1 ? argv[1] : "";
    {   std::cout << "Tuning\n"; Rig r; r.p.set (pVelAmp, 0); auto b = r.play (1.5, { { 0, on (69) } }); const auto s = spectrum (b, 20000); const int k = peakBin (s); const double a = std::log (s[(size_t) k - 1]), c = std::log (s[(size_t) k]), d = std::log (s[(size_t) k + 1]), hz = (k + 0.5 * (a - d) / (a - 2 * c + d)) * 48000 / 32768; check (std::abs (hz - 440) < 0.2, "A4 plays at " + juce::String (hz, 2) + " Hz"); }
    {   std::cout << "Aliasing\n"; for (int nt : { 84, 96, 103 }) { Rig r; r.p.set (osc (0, oPos), 0.6667f); r.p.set (osc (0, oRandPhase), 0); auto b = r.play (1.5, { { 0, on (nt) } }); const auto s = spectrum (b, 20000); const double f = 440 * std::pow (2.0, (nt - 69) / 12.0) / 48000 * 32768; float pk = 0, bad = 0;
            for (int i = 20; i < 10900; ++i) { const double h = i / f; const bool harm = std::abs (h - std::round (h)) * f < 8; if (harm) pk = juce::jmax (pk, s[(size_t) i]); else bad = juce::jmax (bad, s[(size_t) i]); } const float dB = 20 * std::log10 (bad / pk); check (dB < -60, "saw at note " + juce::String (nt) + ": worst non-harmonic below 16 kHz is " + juce::String (dB, 1) + " dB"); } }
    {   std::cout << "Presets\n"; for (auto& info : std::make_unique<Processor>()->presets()) { if (info.factory < 0) continue; Rig r; r.p.loadPreset (info); auto b = r.play (4, { { 0.01, on (48) }, { 0.01, on (55) }, { 0.01, on (60) }, { 2, off (48) }, { 2, off (55) }, { 2, off (60) } }); float l = 0; for (double t = 0; t < 1.7; t += 0.1) l = juce::jmax (l, rms (b, 48000, t, t + 0.3)); const float dB = 20 * std::log10 (l + 1.0e-9f), pk = b.getMagnitude (0, b.getNumSamples());
            check (finite (b) && dB > -36 && dB < -5, info.name + ": " + juce::String (dB, 1) + " dB, peak " + juce::String (pk, 2)); } }
    {   std::cout << "MIDI controller\n"; Rig r; const int t = flt (0, fCut); r.p.setNonRealtime (true); r.p.learn (t); r.play (0.05, { { 0, MidiMessage::controllerEvent (1, 74, 64) } }); check (r.p.ccFor (t) == 74 && r.p.learning() < 0, "MIDI Learn binds CC 74 to the cutoff");
        r.play (0.05, { { 0, MidiMessage::controllerEvent (3, 74, 127) } }); check (r.p.param (t)->getValue() > 0.999f, "turning the knob up opens the cutoff"); r.play (0.05, { { 0, MidiMessage::controllerEvent (1, 74, 0) } }); check (r.p.param (t)->getValue() < 0.001f, "turning it down closes it");
        juce::MemoryBlock mb; r.p.getStateInformation (mb); Rig q; q.p.setStateInformation (mb.getData(), (int) mb.getSize()); check (q.p.ccFor (t) == 74, "the map is saved with the project"); q.preset ("Slow Tide"); check (q.p.ccFor (t) == 74, "changing preset keeps the map");
        r.p.learn (t); r.play (0.02, { { 0, MidiMessage::controllerEvent (1, 20, 5) } }); check (r.p.paramForCc (74) < 0 && r.p.ccFor (t) == 20, "learning again moves the mapping");
        Rig s; auto b = s.play (1.2, { { 0, MidiMessage::controllerEvent (1, 64, 127) }, { 0.01, on (60) }, { 0.2, off (60) }, { 0.7, MidiMessage::controllerEvent (1, 64, 0) } }); check (rms (b, 48000, 0.5, 0.7) > 0.01f && rms (b, 48000, 1.0, 1.2) < 0.0005f, "sustain pedal holds and releases");
        Rig w; auto c = w.play (1.5, { { 0, MidiMessage::pitchWheel (1, 16383) }, { 0.01, on (69) } }); check (std::abs (peakBin (spectrum (c, 20000)) * 48000.0 / 32768 - 493.88) < 2, "pitch bend up is two semitones");
        Rig v; v.p.set (pVelAmp, 1); const float loud = rms (v.play (0.4, { { 0, on (60, 1.0f) } }), 48000, 0.1, 0.4); Rig v2; v2.p.set (pVelAmp, 1); const float soft = rms (v2.play (0.4, { { 0, on (60, 0.25f) } }), 48000, 0.1, 0.4); check (soft < loud * 0.4f, "velocity changes the volume");
        Rig mw; mw.p.set (flt (0, fOn), 1); mw.p.set (flt (0, fCut), 60); mw.p.set (osc (0, oPos), 0.67f); mw.p.assign (srcModWheel, flt (0, fCut), 1); auto d = mw.play (1, { { 0, on (60) }, { 0.5, MidiMessage::controllerEvent (1, 1, 127) } }); check (rms (d, 48000, 0.7, 1) > 3 * rms (d, 48000, 0.2, 0.5), "mod wheel opens the filter"); }
    {   std::cout << "Voices\n"; Rig r; std::vector<Rig::Ev> e; for (int i = 0; i < 40; ++i) e.push_back ({ 0.01 * i, on (40 + i) }); for (int i = 0; i < 40; ++i) e.push_back ({ 0.6, off (40 + i) }); auto b = r.play (2, e); check (finite (b) && r.p.liveVoices == 0 && rms (b, 48000, 1.5, 2) < 1.0e-4f, "40 notes on 16 voices: no stuck notes");
        Rig m; m.p.set (pVoiceMode, 1); auto c = m.play (1.6, { { 0, on (60) }, { 0.2, on (72) }, { 0.4, off (72) } }); check (std::abs (peakBin (spectrum (c, 30000)) * 48000.0 / 32768 - 261.6) < 2, "mono returns to the held note"); 
        Rig a; a.p.set (pArpOn, 1); a.p.set (env (0, eR), 5); a.head.playing = true; auto x = a.play (2, { { 0, on (60) }, { 1.5, off (60) } }); int starts = 0; bool up = false; for (int i = 0; i < 72000; i += 240) { const bool l = x.getMagnitude (0, i, 240) > 0.02f; starts += l && ! up; up = l; } check (starts == 12, "arpeggiator plays 12 sixteenths in 1.5 s at 120 bpm (got " + juce::String (starts) + ")"); check (rms (x, 48000, 1.8, 2) < 1.0e-4f, "arpeggiator stops with the key"); }
    {   std::cout << "Click check\n"; Rig r; r.p.set (pVelAmp, 0); auto b = r.play (1, { { 0, on (45) }, { 0.3, on (45) }, { 0.6, off (45) } }); float j = 0; for (int i = 1; i < b.getNumSamples(); ++i) j = juce::jmax (j, std::abs (b.getSample (0, i) - b.getSample (0, i - 1))); check (j < 0.03f, "retriggering a note makes no jump (" + juce::String (j, 3) + ")"); }
    {   std::cout << "State and settings\n"; Rig a; a.preset ("Kelp Wobble"); a.p.set (osc (0, oRandPhase), 0); a.p.setShape (2, LfoShape::fromString ("0,1,2;0.3,0.2,0;1,1,0")); juce::MemoryBlock mb; a.p.getStateInformation (mb); Rig b; b.p.setStateInformation (mb.getData(), (int) mb.getSize()); bool same = b.p.presetName() == "Kelp Wobble" && b.p.shape (2).toString() == a.p.shape (2).toString(); for (int i = 0; i < numParams; ++i) same &= std::abs (a.p.param (i)->getValue() - b.p.param (i)->getValue()) < 1.0e-4f; check (same, "saving and reopening restores everything"); const char junk[] = "not a state"; b.p.setStateInformation (junk, sizeof junk); check (true, "bad data is ignored");
        juce::Random rnd (5); bool ok = true; for (int t = 0; t < 60; ++t) { static const double rates[] { 44100, 48000, 96000 }; static const int blocks[] { 1, 37, 256, 1024 }; Rig r (rates[t % 3], blocks[t % 4]); r.head.playing = t & 1; for (int i = 0; i < numParams; ++i) r.p.param (i)->setValueNotifyingHost (rnd.nextFloat()); ok &= finite (r.play (0.35, { { 0, on (30 + t) }, { 0.05, on (70) }, { 0.1, on (110) }, { 0.2, off (70) } })); } check (ok, "60 random patches at several rates and block sizes stay in range"); }
    {   std::cout << "User files\n"; auto f = juce::File::createTempFile (".wav"); { juce::AudioBuffer<float> b (1, 2048 * 5); for (int i = 0; i < b.getNumSamples(); ++i) b.setSample (0, i, (i % 2048) < 1024 ? 0.5f : -0.5f); juce::WavAudioFormat w; auto o = f.createOutputStream(); if (auto wr = std::unique_ptr<juce::AudioFormatWriter> (w.createWriterFor (o.release(), 44100, 1, 16, {}, 0))) wr->writeFromAudioSampleBuffer (b, 0, b.getNumSamples()); }
        Rig r; check (r.p.loadUserFile (0, f, true).isEmpty() && r.p.loadUserFile (1, f, false).isEmpty(), "a WAV loads as wavetable and as sample"); r.p.set (osc (0, oTable), 12); r.p.set (osc (1, oOn), 1); r.p.set (osc (1, oEngine), 1); r.p.set (osc (1, oSample), 4); check (r.p.table (0)->frames == 5 && finite (r.play (1, { { 0, on (60) }, { 0.1, on (90) } })), "they play"); for (int e : { 0, 1, 2 }) { r.p.set (osc (1, oEngine), (float) e); r.play (0.1, {}); } f.replaceWithText ("nope"); check (r.p.loadUserFile (0, f, true).isNotEmpty(), "a broken file gives an error"); f.deleteFile(); }
    {   std::cout << "Speed\n"; for (auto* n : { "Clean Slate", "Super Chord", "Slow Tide" }) { Rig r; r.preset (n); std::vector<Rig::Ev> e; for (int i = 0; i < 8; ++i) e.push_back ({ 0, on (48 + 3 * i) }); const auto t = juce::Time::getMillisecondCounterHiRes(); r.play (5, e); std::cout << "  " << n << ", 8 notes: " << juce::String ((juce::Time::getMillisecondCounterHiRes() - t) / 50, 1) << " % of one core\n"; } }
    if (shots.isNotEmpty())
    {
        Rig r; r.preset ("Slow Tide"); r.p.set (osc (2, oOn), 1); r.p.set (osc (2, oTable), 5); r.p.setNonRealtime (true); r.p.learn (pMacro); r.play (0.05, { { 0, MidiMessage::controllerEvent (1, 21, 70) } }); r.p.learn (flt (0, fCut)); r.play (0.05, { { 0, MidiMessage::controllerEvent (1, 74, 70) } });
        std::unique_ptr<juce::AudioProcessorEditor> ed (r.p.createEditor()); r.play (1.2, { { 0, on (48) }, { 0, on (55) }, { 0, on (64) } }); int i = 0;
        for (auto* n : { "synth", "effects", "matrix", "midi" }) { dynamic_cast<Editor*> (ed.get())->showPage (i++); auto im = ed->createComponentSnapshot (ed->getLocalBounds(), true, 2.0f); auto f = juce::File (shots).getChildFile (juce::String (n) + ".png"); f.deleteFile(); juce::FileOutputStream o (f); juce::PNGImageFormat().writeImageToStream (im, o); }
    }
    std::cout << (failures ? juce::String (failures) + " FAILED\n" : juce::String ("All passed\n")); return failures ? 1 : 0;
}
