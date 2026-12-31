#pragma once
#include "Effects.h"
namespace tide
{
class Engine
{
public:
    static constexpr int numVoices = 16;
    void prepare (double sr);
    void reset();
    // ctx.base must stay valid for the call. ppq < 0 means the host is not playing.
    void process (Context& ctx, const juce::MidiBuffer&, float* l, float* r, int n, double ppq);
    const Voice* newest() const { return last; }
    int activeVoices() const { int c = 0; for (auto& v : voices) c += v.active(); return c; }
private:
    void noteOn (int note, float vel); void noteOff (int note);          // from the keyboard
    void playNote (int note, float vel); void stopNote (int note);       // to the voices (after the arpeggiator)
    void midi (const juce::MidiMessage&); void allOff (bool hard);
    void arpTick(); void modulateEffects(); void sustain (bool);
    std::array<Voice, numVoices> voices; Voice* last = nullptr; Effects fx;
    std::array<float, (size_t) numParams> fxVals {};
    struct Held { int note; float vel; };
    std::array<Held, 128> held {}; int numHeld = 0;                      // in the order played
    std::array<bool, 128> pedalled {};
    bool pedal = false; uint64_t clock = 0; float lastNote = -1;
    const float* base = nullptr; double sr = 44100, bpm = 120;
    std::array<double, numLfos> freeP {}; float bendV = 0, wheel = 0, press = 0;
    bool arpWas = false; double arpPos = 0, arpNext = 0, arpOff = -1; int arpStep = 0; std::array<int, 16> arpNotes {}; int arpCount = 0; FastRandom rnd;
};
}
