#pragma once
#include "Params.h"
#include <atomic>
namespace tide
{
struct LfoPoint { float x, y, curve; };                       // curve bends the segment that starts here
struct LfoShape
{
    std::vector<LfoPoint> pts { { 0, 0, 0 }, { 0.5f, 1, 0 }, { 1, 0, 0 } };
    static float bend (float t, float c) { return std::abs (c) < 0.01f ? t : (std::exp (c * t) - 1) / (std::exp (c) - 1); }
    float eval (float x) const
    {
        for (size_t i = 0; i + 1 < pts.size(); ++i)
            if (x <= pts[i + 1].x)
            {
                const float w = pts[i + 1].x - pts[i].x;
                return pts[i].y + (pts[i + 1].y - pts[i].y) * (w < 1.0e-5f ? 1.0f : bend ((x - pts[i].x) / w, pts[i].curve));
            }
        return pts.back().y;
    }
    juce::String toString() const
    {
        juce::StringArray a;
        for (auto& p : pts) a.add (juce::String (p.x, 4) + "," + juce::String (p.y, 4) + "," + juce::String (p.curve, 3));
        return a.joinIntoString (";");
    }
    static LfoShape fromString (const juce::String& s)
    {
        LfoShape r; std::vector<LfoPoint> v; float last = 0;
        for (auto& t : juce::StringArray::fromTokens (s, ";", ""))
        {
            auto q = juce::StringArray::fromTokens (t, ",", "");
            if (q.size() != 3) return r;
            last = juce::jlimit (last, 1.0f, q[0].getFloatValue());
            v.push_back ({ last, juce::jlimit (0.0f, 1.0f, q[1].getFloatValue()), juce::jlimit (-8.0f, 8.0f, q[2].getFloatValue()) });
        }
        if (v.size() < 2 || v.size() > 64) return r;
        v.front().x = 0; v.back().x = 1; r.pts = v; return r;
    }
};

// The drawn shape, baked for lock-free reading on the audio thread.
struct LfoTable
{
    static constexpr int n = 1024;
    std::array<std::atomic<float>, n + 1> v {};
    void bake (const LfoShape& s) { for (int i = 0; i <= n; ++i) v[(size_t) i].store (s.eval ((float) i / n), std::memory_order_relaxed); }
    float read (double phase) const
    {
        const double p = juce::jlimit (0.0, 1.0, phase) * n; const int i = juce::jmin (n - 1, (int) p); const float f = (float) (p - i);
        const float a = v[(size_t) i].load (std::memory_order_relaxed), b = v[(size_t) i + 1].load (std::memory_order_relaxed);
        return a + f * (b - a);
    }
};

struct Envelope
{
    enum Stage { idle, attack, hold, decay, sustain, release } stage = idle;
    float level = 0, from = 0; double t = 0;
    static float curve (double x) { return (float) ((1 - std::exp (-5 * x)) / (1 - 0.006737947)); }
    void start() { from = level; t = 0; stage = attack; }
    void stop()  { if (stage != idle && stage != release) { from = level; t = 0; stage = release; } }
    void reset() { stage = idle; level = 0; }
    void advance (double ms, float a, float h, float d, float s, float r)
    {
        for (int guard = 0; guard < 6 && ms > 0; ++guard)
        {
            if (stage == idle) { level = 0; return; }
            if (stage == sustain) { level += (s - level) * 0.2f; return; }       // glide when the knob moves
            const double len = juce::jmax (0.01, (double) (stage == attack ? a : stage == hold ? h : stage == decay ? d : r));
            const double left = (1 - t) * len;
            if (ms < left)
            {
                t += ms / len;
                if (stage == attack)       level = from + (1 - from) * (float) t;
                else if (stage == hold)    level = 1;
                else if (stage == decay)   level = 1 + (s - 1) * curve (t);
                else                       level = from * (1 - curve (t));
                return;
            }
            ms -= left; t = 0;
            if (stage == attack)       { level = 1; stage = hold; }
            else if (stage == hold)    { level = 1; stage = decay; }
            else if (stage == decay)   { level = s; stage = sustain; }
            else                       { level = 0; stage = idle; }
        }
    }
};
}
