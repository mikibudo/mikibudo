#pragma once
#include "Modulators.h"
#include "Wavetable.h"
namespace tide
{
constexpr int blockMax = 32;                                   // modulation is updated at least this often

struct FastRandom
{
    uint32_t s = 0x9E3779B9u;
    uint32_t next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
    float uni() { return (float) (next() >> 8) * (1.0f / 16777216.0f); }
    float bi()  { return uni() * 2 - 1; }
};
inline float fastTanh (float x) { x = juce::jlimit (-3.0f, 3.0f, x); return x * (27 + x * x) / (27 + 9 * x * x); }

// What every voice needs to know about the outside world for one block.
struct Context
{
    double sampleRate = 44100, bpm = 120;
    const float* base = nullptr;                               // plain parameter values
    std::array<const Wavetable*, numOscs> table {};
    std::array<const Sample*, numOscs> sample {};
    std::array<const LfoTable*, numLfos> lfo {};
    std::array<double, numLfos> freePhase {};
    float modWheel = 0, pressure = 0, bend = 0;
};

class Filter
{
public:
    void prepare (double sr);
    void reset();
    void process (float* l, float* r, int n, int type, float cutHz, float res, float drive, float mix);
private:
    struct Svf { float a = 0, b = 0; };
    double sr = 44100;
    Svf st[2][3];
    float lastCut = -1;
    std::vector<float> comb[2]; int combPos = 0;
};

class Voice
{
public:
    void prepare (double sr, uint32_t seed);
    void start (int note, float velocity, float glideFromNote, bool legato);
    void release();
    void kill();
    bool active() const { return amp().stage != Envelope::idle; }
    bool releasing() const { return amp().stage == Envelope::release; }
    void render (const Context&, float* outL, float* outR, int n);
    const float* values() const { return vals.data(); }

    int note = -1; bool held = false, sustained = false; uint64_t age = 0;
    float pressure = 0;
    std::array<float, numSources> src {};
    std::array<double, numLfos> lfoPhase {};
    float currentNote() const { return pitch; }
    float level() const { return amp().level; }
private:
    static constexpr int maxUni = 8, maxGrains = 40;
    struct Grain { bool on = false; double pos = 0, inc = 0; float age = 0, len = 1, gl = 0, gr = 0; };
    struct Osc
    {
        std::array<double, maxUni> phase {}; std::array<float, maxUni> spread {};
        std::array<double, maxUni> spos {}; std::array<bool, maxUni> ended {};
        std::array<Grain, maxGrains> grains; double nextGrain = 0, scan = 0;
        float pos = 0, gl = 0, gr = 0; bool fresh = true;
    };
    const Envelope& amp() const { return envs[0]; }
    void begin();
    void modulate (const Context&, double ms);
    void renderTable (Osc&, const Wavetable&, const float* v, double hz, const float* fm, float* l, float* r, int n);
    void renderSample (Osc&, const Sample&, const float* v, double hz, float* l, float* r, int n);
    void renderGrains (Osc&, const Sample&, const float* v, double hz, float* l, float* r, int n);

    double sr = 44100; FastRandom rnd;
    std::array<float, (size_t) numParams> vals {};
    std::array<Envelope, numEnvs> envs;
    std::array<double, numLfos> lfoAge {};
    std::array<Osc, numOscs> oscs;
    std::array<Filter, numFilters> filters;
    double subPhase = 0; float subGain = 0, noiseGain = 0, pink[3] {}, pink2[3] {}, brown[2] {};
    float pitch = 60, velocity = 0, random = 0, ampPrev = 0;
    bool freshPitch = true;
    // a stolen voice fades out for a moment before the new note starts
    int pendingNote = -1; float pendingVel = 0, pendingGlide = -1; float steal = 1;
};
}
