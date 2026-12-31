#pragma once
#include "Voice.h"
namespace tide
{
class Effects
{
public:
    void prepare (double sr);
    void reset();
    void process (const float* v, double bpm, float* l, float* r, int n);
private:
    struct Smooth { float y = 0; bool set = false; float to (float x, float k) { if (! set) { y = x; set = true; } y += (x - y) * k; return y; } };
    struct Biquad { float b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, z1[2] {}, z2[2] {};
        float run (int c, float x) { const float y = b0 * x + z1[c]; z1[c] = b1 * x - a1 * y + z2[c]; z2[c] = b2 * x - a2 * y; return y; }
        void shelf (double sr, float hz, float dB, bool high); void peak (double sr, float hz, float dB, float q); };
    struct Line { std::vector<float> d; int p = 0;
        void size (int n) { d.assign ((size_t) n, 0.0f); p = 0; }
        void push (float x) { d[(size_t) p] = x; if (++p == (int) d.size()) p = 0; }
        float read (float t) const { const int n = (int) d.size(); t = juce::jlimit (1.0f, (float) n - 2, t); float q = (float) p - t; if (q < 0) q += (float) n;
            const int a = (int) q % n, b = a + 1 == n ? 0 : a + 1; const float f = q - std::floor (q); return d[(size_t) a] + f * (d[(size_t) b] - d[(size_t) a]); } };
    float distort (int ch, int type, float x);
    double sr = 44100;
    std::array<Smooth, (size_t) numParams> sm;
    std::array<bool, 7> was {};
    double dx[2] {}; float toneZ[2] {}, holdV[2] {}, crushP = 0, crushStep = 0;
    Line chor[2], del[2], pre[2], ap[2][2], fdn[8];
    double chorP = 0, phasP = 0; float phz[2][6] {}, phFb[2] {};
    Biquad eq[3];
    float xl[2][2] {}, envB[3] {}, delZ[2] {}, fdnZ[8] {}, dcX[2] {}, dcY[2] {}; double revP = 0;
};
}
