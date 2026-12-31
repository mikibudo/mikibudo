#include "Params.h"
#include "Wavetable.h"
namespace tide
{
using R = juce::NormalisableRange<float>;
static R skewed (float a, float b, float centre) { R r (a, b); r.setSkewForCentre (centre); return r; }

const juce::StringArray& sourceNames()
{
    static const juce::StringArray s { "None", "Env 1", "Env 2", "Env 3", "Env 4", "LFO 1", "LFO 2", "LFO 3", "LFO 4",
        "Macro 1", "Macro 2", "Macro 3", "Macro 4", "Velocity", "Note", "Mod Wheel", "Aftertouch", "Pitch Bend", "Random" };
    return s;
}
const juce::StringArray& divNames()
{
    static const juce::StringArray s { "8 bars", "4 bars", "2 bars", "1 bar", "1/2", "1/4.", "1/2T", "1/4", "1/8.", "1/4T",
                                       "1/8", "1/16.", "1/8T", "1/16", "1/16T", "1/32" };
    return s;
}
double divBeats (int i)
{
    static const double b[] { 32, 16, 8, 4, 2, 1.5, 4.0 / 3, 1, 0.75, 2.0 / 3, 0.5, 0.375, 1.0 / 3, 0.25, 1.0 / 6, 0.125 };
    return b[juce::jlimit (0, 15, i)];
}

static std::vector<Def> build()
{
    std::vector<Def> d ((size_t) numParams);
    auto fl = [&] (int i, juce::String id, juce::String name, R r, float def, juce::String unit = "%", bool mod = true)
    { d[(size_t) i] = { id, name, unit, Kind::Float, r, def, mod, {} }; };
    auto pct = [&] (int i, juce::String id, juce::String name, float def, bool mod = true) { fl (i, id, name, R (0, 1), def, "%", mod); };
    auto in = [&] (int i, juce::String id, juce::String name, int a, int b, int def, bool mod = false)
    { d[(size_t) i] = { id, name, {}, Kind::Int, R ((float) a, (float) b, 1.0f), (float) def, mod, {} }; };
    auto ch = [&] (int i, juce::String id, juce::String name, juce::StringArray c, int def)
    { d[(size_t) i] = { id, name, {}, Kind::Choice, R (0, (float) c.size() - 1, 1.0f), (float) def, false, c }; };
    auto tg = [&] (int i, juce::String id, juce::String name, bool def)
    { d[(size_t) i] = { id, name, {}, Kind::Toggle, R (0, 1, 1.0f), def ? 1.0f : 0.0f, false, {} }; };

    const juce::StringArray route { "Filter 1", "Filter 2", "Both", "Direct" };
    for (int o = 0; o < numOscs; ++o)
    {
        const juce::String l = juce::String::charToString ((juce::juce_wchar) ('A' + o)), i = "osc" + l + "_", n = "Osc " + l + " ";
        tg (osc (o, oOn), i + "on", n + "On", o == 0);
        ch (osc (o, oEngine), i + "engine", n + "Engine", { "Wavetable", "Sample", "Grain" }, 0);
        auto t = factoryTableNames(); t.add ("User");
        ch (osc (o, oTable), i + "table", n + "Table", t, 0);
        auto s = factorySampleNames(); s.add ("User");
        ch (osc (o, oSample), i + "sample", n + "Sample", s, 0);
        in (osc (o, oOct), i + "oct", n + "Octave", -4, 4, 0);
        in (osc (o, oSemi), i + "semi", n + "Semi", -12, 12, 0, true);
        fl (osc (o, oFine), i + "fine", n + "Fine", R (-100, 100), 0, "ct");
        pct (osc (o, oPos), i + "pos", n + "Position", 0);
        ch (osc (o, oWarpMode), i + "warpmode", n + "Warp Mode", { "No warp", "Sync", "Bend +", "Bend -", "Pulse", "Mirror", "Quantize", "Fold", "FM", "Ring", "AM" }, 0);
        pct (osc (o, oWarp), i + "warp", n + "Warp", 0);
        in (osc (o, oUnison), i + "unison", n + "Unison", 1, 8, 1);
        fl (osc (o, oDetune), i + "detune", n + "Detune", skewed (0, 1, 0.25f), 0.2f);
        pct (osc (o, oWidth), i + "width", n + "Width", 0.7f);
        pct (osc (o, oPhase), i + "phase", n + "Phase", 0);
        pct (osc (o, oRandPhase), i + "rand", n + "Phase Random", 1);
        pct (osc (o, oLevel), i + "level", n + "Level", 0.7f);
        fl (osc (o, oPan), i + "pan", n + "Pan", R (-1, 1), 0, "pan");
        ch (osc (o, oRoute), i + "route", n + "Route", route, 0);
        tg (osc (o, oLoop), i + "loop", n + "Loop", true);
        fl (osc (o, oGrainSize), i + "gsize", n + "Grain Size", skewed (5, 500, 80), 90, "ms");
        fl (osc (o, oGrainRate), i + "grate", n + "Grain Rate", skewed (1, 100, 20), 25, "Hz");
        pct (osc (o, oSpray), i + "spray", n + "Grain Spray", 0.15f);
        fl (osc (o, oScan), i + "scan", n + "Grain Scan", R (-2, 2), 0, "x");
    }
    tg (pSubOn, "sub_on", "Sub On", false);
    ch (pSubShape, "sub_shape", "Sub Shape", { "Sine", "Triangle", "Saw", "Square" }, 0);
    in (pSubOct, "sub_oct", "Sub Octave", -3, 0, -1);
    pct (pSubLevel, "sub_level", "Sub Level", 0.6f);
    ch (pSubRoute, "sub_route", "Sub Route", route, 3);
    tg (pNoiseOn, "noise_on", "Noise On", false);
    ch (pNoiseType, "noise_type", "Noise Type", { "White", "Pink", "Brown", "Crackle" }, 0);
    pct (pNoiseLevel, "noise_level", "Noise Level", 0.3f);
    ch (pNoiseRoute, "noise_route", "Noise Route", route, 0);

    for (int f = 0; f < numFilters; ++f)
    {
        const juce::String i = "flt" + juce::String (f + 1) + "_", n = "Filter " + juce::String (f + 1) + " ";
        tg (flt (f, fOn), i + "on", n + "On", false);
        ch (flt (f, fType), i + "type", n + "Type", { "Low 12", "Low 24", "High 12", "High 24", "Band 12", "Band 24", "Notch", "Comb", "Vowel" }, 1);
        fl (flt (f, fCut), i + "cut", n + "Cutoff", R (20, 20000, [] (float a, float b, float x) { return a * std::pow (b / a, x); },
                                                      [] (float a, float b, float v) { return std::log (v / a) / std::log (b / a); }), 2000, "Hz");
        pct (flt (f, fRes), i + "res", n + "Resonance", 0.15f);
        pct (flt (f, fDrive), i + "drive", n + "Drive", 0);
        pct (flt (f, fKey), i + "key", n + "Key Track", 0);
        pct (flt (f, fMix), i + "mix", n + "Mix", 1);
    }
    tg (pFltSerial, "flt_serial", "Filter 1 into 2", false);

    for (int e = 0; e < numEnvs; ++e)
    {
        const juce::String i = "env" + juce::String (e + 1) + "_", n = "Env " + juce::String (e + 1) + " ";
        fl (env (e, eA), i + "a", n + "Attack", skewed (0, 10000, 500), 2, "ms");
        fl (env (e, eH), i + "h", n + "Hold", skewed (0, 5000, 400), 0, "ms");
        fl (env (e, eD), i + "d", n + "Decay", skewed (1, 15000, 900), 600, "ms");
        pct (env (e, eS), i + "s", n + "Sustain", e == 0 ? 1.0f : 0.0f);
        fl (env (e, eR), i + "r", n + "Release", skewed (2, 15000, 900), 120, "ms");
    }
    for (int l = 0; l < numLfos; ++l)
    {
        const juce::String i = "lfo" + juce::String (l + 1) + "_", n = "LFO " + juce::String (l + 1) + " ";
        fl (lfo (l, lRate), i + "rate", n + "Rate", skewed (0.02f, 40, 3), 1, "Hz");
        tg (lfo (l, lSync), i + "sync", n + "Sync", true);
        ch (lfo (l, lDiv), i + "div", n + "Division", divNames(), 7);
        ch (lfo (l, lMode), i + "mode", n + "Mode", { "Retrigger", "Free", "One shot" }, 0);
        fl (lfo (l, lRise), i + "rise", n + "Rise", skewed (0, 8000, 900), 0, "ms");
    }
    for (int m = 0; m < numMacros; ++m)
        pct (pMacro + m, "macro" + juce::String (m + 1), "Macro " + juce::String (m + 1), 0, false);

    ch (pVoiceMode, "voice_mode", "Voice Mode", { "Poly", "Mono", "Legato" }, 0);
    fl (pGlide, "glide", "Glide", skewed (0, 2000, 200), 0, "ms", false);
    in (pBend, "bend", "Bend Range", 0, 24, 2);
    pct (pVelAmp, "vel_amp", "Velocity to Volume", 0.6f, false);
    fl (pTune, "tune", "Pitch", R (-24, 24), 0, "st");
    fl (pMaster, "master", "Master", R (-48, 6), -6, "dB", false);

    tg (pArpOn, "arp_on", "Arp On", false);
    ch (pArpMode, "arp_mode", "Arp Mode", { "Up", "Down", "Up-Down", "Random", "As played", "Chord" }, 0);
    ch (pArpDiv, "arp_div", "Arp Rate", divNames(), 13);
    in (pArpOct, "arp_oct", "Arp Octaves", 1, 4, 1);
    fl (pArpGate, "arp_gate", "Arp Gate", R (0.05f, 1), 0.6f, "%", false);
    fl (pArpSwing, "arp_swing", "Arp Swing", R (0, 0.6f), 0, "%", false);

    tg (pDistOn, "dist_on", "Distortion On", false);
    ch (pDistType, "dist_type", "Distortion Type", { "Tube", "Clip", "Fold", "Crush" }, 0);
    pct (pDistDrive, "dist_drive", "Distortion Drive", 0.3f);
    pct (pDistTone, "dist_tone", "Distortion Tone", 1);
    pct (pDistMix, "dist_mix", "Distortion Mix", 1);
    tg (pChorOn, "chor_on", "Chorus On", false);
    fl (pChorRate, "chor_rate", "Chorus Rate", skewed (0.05f, 8, 1), 0.6f, "Hz");
    pct (pChorDepth, "chor_depth", "Chorus Depth", 0.4f);
    pct (pChorMix, "chor_mix", "Chorus Mix", 0.4f);
    tg (pPhasOn, "phas_on", "Phaser On", false);
    fl (pPhasRate, "phas_rate", "Phaser Rate", skewed (0.02f, 8, 0.6f), 0.3f, "Hz");
    pct (pPhasDepth, "phas_depth", "Phaser Depth", 0.6f);
    pct (pPhasFb, "phas_fb", "Phaser Feedback", 0.4f);
    pct (pPhasMix, "phas_mix", "Phaser Mix", 0.5f);
    tg (pEqOn, "eq_on", "EQ On", false);
    fl (pEqLow, "eq_low", "EQ Low", R (-18, 18), 0, "dB");
    fl (pEqMid, "eq_mid", "EQ Mid", R (-18, 18), 0, "dB");
    fl (pEqMidF, "eq_midf", "EQ Mid Freq", skewed (100, 10000, 1000), 1000, "Hz");
    fl (pEqHigh, "eq_high", "EQ High", R (-18, 18), 0, "dB");
    tg (pCompOn, "comp_on", "Squash On", false);
    pct (pCompAmt, "comp_amt", "Squash Amount", 0.4f);
    fl (pCompTime, "comp_time", "Squash Time", skewed (0.1f, 4, 1), 1, "x");
    fl (pCompGain, "comp_gain", "Squash Gain", R (-12, 12), 0, "dB");
    tg (pDelOn, "del_on", "Delay On", false);
    tg (pDelSync, "del_sync", "Delay Sync", true);
    fl (pDelTime, "del_time", "Delay Time", skewed (1, 2000, 300), 350, "ms");
    ch (pDelDiv, "del_div", "Delay Division", divNames(), 8);
    fl (pDelFb, "del_fb", "Delay Feedback", R (0, 0.95f), 0.35f);
    pct (pDelTone, "del_tone", "Delay Tone", 0.6f);
    tg (pDelPing, "del_ping", "Delay Ping-Pong", true);
    pct (pDelMix, "del_mix", "Delay Mix", 0.25f);
    tg (pRevOn, "rev_on", "Reverb On", false);
    pct (pRevSize, "rev_size", "Reverb Size", 0.6f);
    fl (pRevDecay, "rev_decay", "Reverb Decay", skewed (0.2f, 20, 3), 2.5f, "s");
    pct (pRevDamp, "rev_damp", "Reverb Damping", 0.4f);
    fl (pRevPre, "rev_pre", "Reverb Pre-delay", R (0, 200), 10, "ms");
    pct (pRevMix, "rev_mix", "Reverb Mix", 0.25f);

    juce::StringArray targets { "None" };
    for (int i = 0; i < pSlot; ++i) if (d[(size_t) i].mod) targets.add (d[(size_t) i].name);
    for (int s = 0; s < numSlots; ++s)
    {
        const juce::String i = "mod" + juce::String (s + 1) + "_", n = "Mod " + juce::String (s + 1) + " ";
        ch (slot (s, sSrc), i + "src", n + "Source", sourceNames(), 0);
        ch (slot (s, sDst), i + "dst", n + "Target", targets, 0);
        fl (slot (s, sAmt), i + "amt", n + "Amount", R (-1, 1), 0, "%", false);
        tg (slot (s, sBi), i + "bi", n + "Bipolar", false);
    }
    return d;
}

const std::vector<Def>& defs() { static const auto d = build(); return d; }

const std::vector<int>& modTargets()
{
    static const auto t = [] { std::vector<int> v { -1 };
        for (int i = 0; i < pSlot; ++i) if (defs()[(size_t) i].mod) v.push_back (i);
        return v; }();
    return t;
}
int targetChoiceFor (int p)
{
    auto& t = modTargets();
    for (size_t i = 1; i < t.size(); ++i) if (t[i] == p) return (int) i;
    return 0;
}

juce::String formatValue (int index, float v)
{
    auto& d = defs()[(size_t) index];
    switch (d.kind)
    {
        case Kind::Choice: return d.choices[juce::roundToInt (v)];
        case Kind::Toggle: return v > 0.5f ? "On" : "Off";
        case Kind::Int:    return juce::String (juce::roundToInt (v));
        case Kind::Float:  break;
    }
    if (d.unit == "%")   return juce::String (juce::roundToInt (v * 100)) + " %";
    if (d.unit == "pan") return std::abs (v) < 0.005f ? "C" : juce::String (juce::roundToInt (std::abs (v) * 100)) + (v < 0 ? " L" : " R");
    if (d.unit == "ms" && v >= 1000) return juce::String (v / 1000, 2) + " s";
    if (d.unit == "Hz" && v >= 1000) return juce::String (v / 1000, 2) + " kHz";
    return (std::abs (v) >= 100 ? juce::String (juce::roundToInt (v)) : juce::String (v, std::abs (v) >= 10 ? 1 : 2)) + " " + d.unit;
}

juce::AudioProcessorValueTreeState::ParameterLayout createLayout()
{
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    for (int i = 0; i < numParams; ++i)
    {
        auto& d = defs()[(size_t) i];
        jassert (d.id.isNotEmpty());
        const juce::ParameterID id { d.id, 1 };
        if (d.kind == Kind::Choice)      l.add (std::make_unique<juce::AudioParameterChoice> (id, d.name, d.choices, (int) d.def));
        else if (d.kind == Kind::Toggle) l.add (std::make_unique<juce::AudioParameterBool> (id, d.name, d.def > 0.5f));
        else if (d.kind == Kind::Int)    l.add (std::make_unique<juce::AudioParameterInt> (id, d.name, (int) d.range.start, (int) d.range.end, (int) d.def));
        else l.add (std::make_unique<juce::AudioParameterFloat> (id, d.name, d.range, d.def,
                 juce::AudioParameterFloatAttributes().withStringFromValueFunction ([i] (float v, int) { return formatValue (i, v); })));
    }
    return l;
}
}
