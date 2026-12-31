#include "Effects.h"
namespace tide
{
static constexpr double kPi = juce::MathConstants<double>::pi;
static const float fdnMs[8] { 31.7f, 37.1f, 41.3f, 47.9f, 53.3f, 61.1f, 67.7f, 73.9f };

void Effects::Biquad::shelf (double sr, float hz, float dB, bool high)
{
    const double A = std::pow (10, dB / 40), w = 2 * kPi * juce::jmin ((double) hz, sr * 0.45) / sr, c = std::cos (w) * (high ? -1 : 1), s = std::sin (w) / std::sqrt (2.0), q = 2 * std::sqrt (A) * s;
    const double a0 = (A + 1) + (A - 1) * c + q, sg = high ? -1 : 1;
    b0 = (float) (A * ((A + 1) - (A - 1) * c + q) / a0); b1 = (float) (sg * 2 * A * ((A - 1) - (A + 1) * c) / a0); b2 = (float) (A * ((A + 1) - (A - 1) * c - q) / a0);
    a1 = (float) (sg * -2 * ((A - 1) + (A + 1) * c) / a0); a2 = (float) (((A + 1) + (A - 1) * c - q) / a0);
}
void Effects::Biquad::peak (double sr, float hz, float dB, float q)
{
    const double A = std::pow (10, dB / 40), w = 2 * kPi * juce::jmin ((double) hz, sr * 0.45) / sr, al = std::sin (w) / (2 * q), a0 = 1 + al / A;
    b0 = (float) ((1 + al * A) / a0); b1 = a1 = (float) (-2 * std::cos (w) / a0); b2 = (float) ((1 - al * A) / a0); a2 = (float) ((1 - al / A) / a0);
}

void Effects::prepare (double s)
{
    sr = s;
    auto ms = [&] (double m) { return (int) (m * 0.001 * sr) + 8; };
    for (int c = 0; c < 2; ++c) { chor[c].size (ms (45)); del[c].size (ms (4100)); pre[c].size (ms (210)); ap[c][0].size (ms (12)); ap[c][1].size (ms (12)); }
    for (int i = 0; i < 8; ++i) fdn[i].size (ms (fdnMs[i] * 1.6 + 3));
    reset();
}
void Effects::reset()
{
    auto clear = [] (Line& l) { std::fill (l.d.begin(), l.d.end(), 0.0f); };
    for (int c = 0; c < 2; ++c) { clear (chor[c]); clear (del[c]); clear (pre[c]); clear (ap[c][0]); clear (ap[c][1]); dx[c] = 0; toneZ[c] = holdV[c] = phFb[c] = delZ[c] = dcX[c] = dcY[c] = 0; xl[0][c] = xl[1][c] = 0; for (auto& z : phz[c]) z = 0; }
    for (auto& f : fdn) clear (f);
    for (auto& z : fdnZ) z = 0; for (auto& e : envB) e = 0; for (auto& q : eq) for (int c = 0; c < 2; ++c) q.z1[c] = q.z2[c] = 0;
    for (auto& x : sm) x.set = false; was.fill (false);
}

// First-order antiderivative anti-aliasing keeps the shapers clean without latency.
float Effects::distort (int ch, int type, float in)
{
    const double x = in, p = dx[ch]; dx[ch] = x;
    auto F = [type] (double z) { if (type == 0) { const double a = std::abs (z); return a + std::log1p (std::exp (-2 * a)) - 0.6931471805599453; }
        if (type == 1) return std::abs (z) <= 1 ? 0.5 * z * z : std::abs (z) - 0.5;
        return -std::cos (z * kPi / 2) * 2 / kPi; };
    auto f = [type] (double z) { return type == 0 ? std::tanh (z) : type == 1 ? juce::jlimit (-1.0, 1.0, z) : std::sin (z * kPi / 2); };
    return (float) (std::abs (x - p) < 1.0e-4 ? f (0.5 * (x + p)) : (F (x) - F (p)) / (x - p));
}

void Effects::process (const float* v, double bpm, float* l, float* r, int n)
{
    float* ch[2] { l, r };
    const float k = 1 - (float) std::exp (-n / (0.015 * sr));
    auto s = [&] (int p) { return sm[(size_t) p].to (v[p], k); };
    // on/off switches fade instead of clicking
    auto wet = [&] (int on, int mix) { return sm[(size_t) on].to (v[on] > 0.5f ? (mix >= 0 ? v[mix] : 1.0f) : 0.0f, k); };

    if (const float mix = wet (pDistOn, pDistMix); mix > 1.0e-4f)
    {
        const float drive = s (pDistDrive), gain = (float) std::pow (10, drive * 2), post = 1 / std::pow (gain, 0.6f), tone = s (pDistTone);
        const float a = 1 - (float) std::exp (-2 * kPi * juce::jmin (sr * 0.45, 400 * std::pow (50.0, tone)) / sr); const int type = (int) v[pDistType];
        const float step = 1 / (1 + drive * drive * 40), q = std::exp2 (13 - 9 * drive);
        for (int i = 0; i < n; ++i)
        {
            crushP += step; const bool take = crushP >= 1; if (take) crushP -= 1;
            for (int c = 0; c < 2; ++c)
            {
                const float x = ch[c][i]; float y;
                if (type == 3) { if (take) holdV[c] = std::round (x * q) / q; y = holdV[c]; }
                else y = distort (c, type, x * gain * 1.5f) * post;
                toneZ[c] += a * (y - toneZ[c]);
                ch[c][i] = x + mix * ((tone > 0.995f ? y : toneZ[c]) - x);
            }
        }
    }
    if (const float mix = wet (pChorOn, pChorMix); mix > 1.0e-4f)
    {
        const float dep = s (pChorDepth) * 6; const double inc = s (pChorRate) / sr;
        for (int i = 0; i < n; ++i)
        {
            for (int c = 0; c < 2; ++c)
            {
                chor[c].push (ch[c][i]); float w = 0;
                for (int t = 0; t < 3; ++t) w += chor[c].read ((float) (sr * 0.001 * (9 + 5 * t + dep * (1 + std::sin (2 * kPi * (chorP + t / 3.0 + c * 0.25))))));
                ch[c][i] = ch[c][i] * (1 - 0.4f * mix) + w * 0.5f * mix;
            }
            chorP += inc; if (chorP >= 1) chorP -= 1;
        }
    }
    if (const float mix = wet (pPhasOn, pPhasMix); mix > 1.0e-4f)
    {
        const float dep = s (pPhasDepth), fb = s (pPhasFb) * 0.85f; const double inc = s (pPhasRate) / sr; float a[2];
        for (int c = 0; c < 2; ++c) { const double hz = 700 * std::pow (2.0, dep * 2.2 * std::sin (2 * kPi * (phasP + c * 0.2))), t = std::tan (kPi * juce::jmin (0.4, hz / sr)); a[c] = (float) ((t - 1) / (t + 1)); }
        for (int i = 0; i < n; ++i) for (int c = 0; c < 2; ++c)
        {
            float x = ch[c][i] + phFb[c] * fb;
            for (auto& z : phz[c]) { const float y = a[c] * x + z; z = x - a[c] * y; x = y; }
            phFb[c] = fastTanh (x); ch[c][i] += mix * (x - ch[c][i]) * 0.7f;
        }
        phasP += inc * n; phasP -= std::floor (phasP);
    }
    if (const float mix = wet (pEqOn, -1); mix > 1.0e-4f)
    {
        eq[0].shelf (sr, 140, s (pEqLow), false); eq[1].peak (sr, s (pEqMidF), s (pEqMid), 0.8f); eq[2].shelf (sr, 6500, s (pEqHigh), true);
        for (int c = 0; c < 2; ++c) for (int i = 0; i < n; ++i) { const float x = ch[c][i]; ch[c][i] = x + mix * (eq[2].run (c, eq[1].run (c, eq[0].run (c, x))) - x); }
    }
    if (const float mix = wet (pCompOn, -1); mix > 1.0e-4f)   // three bands, pushed up and down toward one level
    {
        const float amt = s (pCompAmt), time = s (pCompTime), mk = juce::Decibels::decibelsToGain (s (pCompGain));
        const float c1 = 1 - (float) std::exp (-2 * kPi * 140 / sr), c2 = 1 - (float) std::exp (-2 * kPi * 2600 / sr);
        const float at = 1 - (float) std::exp (-1 / (0.004 * time * sr)), rl = 1 - (float) std::exp (-1 / (0.09 * time * sr)); static const float target[3] { -15, -18, -23 };
        for (int i = 0; i < n; ++i)
        {
            float b[3][2];
            for (int c = 0; c < 2; ++c) { xl[0][c] += c1 * (ch[c][i] - xl[0][c]); const float rest = ch[c][i] - xl[0][c]; xl[1][c] += c2 * (rest - xl[1][c]); b[0][c] = xl[0][c]; b[1][c] = xl[1][c]; b[2][c] = rest - xl[1][c]; }
            float o[2] {};
            for (int j = 0; j < 3; ++j)
            {
                const float e = 0.5f * (b[j][0] * b[j][0] + b[j][1] * b[j][1]); envB[j] += (e > envB[j] ? at : rl) * (e - envB[j]);
                const float dB = 10 * std::log10 (envB[j] + 1.0e-12f), gate = juce::jlimit (0.0f, 1.0f, (dB + 72) / 24);
                float g = (target[j] - dB) * 0.7f; g = g > 0 ? juce::jmin (g, 20.0f) * gate : juce::jmax (g, -30.0f);
                const float lin = std::pow (10.0f, g * amt * 0.05f); o[0] += b[j][0] * lin; o[1] += b[j][1] * lin;
            }
            for (int c = 0; c < 2; ++c) ch[c][i] += mix * (o[c] * mk - ch[c][i]);
        }
    }
    if (const float mix = wet (pDelOn, pDelMix); mix > 1.0e-4f || (was[5] = false))
    {
        const double want = v[pDelSync] > 0.5f ? 60000 / juce::jmax (20.0, bpm) * divBeats ((int) v[pDelDiv]) : (double) v[pDelTime];
        if (! was[5]) { sm[pDelTime].set = false; was[5] = true; }
        const float t0 = sm[pDelTime].y, t1 = sm[pDelTime].to ((float) juce::jmin (4000.0, want), k * 0.3f), from = t0 == 0 ? t1 : t0;
        const float fb = s (pDelFb), a = 1 - (float) std::exp (-2 * kPi * juce::jmin (sr * 0.45, 500 * std::pow (36.0, s (pDelTone))) / sr); const bool ping = v[pDelPing] > 0.5f;
        for (int i = 0; i < n; ++i)
        {
            const float t = (from + (t1 - from) * (float) i / (float) n) * 0.001f * (float) sr; float w[2];
            for (int c = 0; c < 2; ++c) { delZ[c] += a * (del[c].read (t) - delZ[c]); w[c] = delZ[c]; }
            if (ping) { del[0].push (0.5f * (l[i] + r[i]) + w[1] * fb); del[1].push (w[0]); }
            else for (int c = 0; c < 2; ++c) del[c].push (ch[c][i] + w[c] * fb);
            for (int c = 0; c < 2; ++c) ch[c][i] += mix * w[c];
        }
    }
    if (const float mix = wet (pRevOn, pRevMix); mix > 1.0e-4f)
    {
        const float size = 0.35f + 1.2f * s (pRevSize), dec = s (pRevDecay), damp = 1 - (float) std::exp (-2 * kPi * juce::jmin (sr * 0.45, 16000 * std::pow (0.06, (double) s (pRevDamp))) / sr), pd = (float) sr * 0.001f * s (pRevPre) + 1;
        float len[8], g[8];
        for (int j = 0; j < 8; ++j) { len[j] = (float) sr * 0.001f * (fdnMs[j] * size + 0.5f * (float) std::sin (2 * kPi * (revP + j * 0.125))) + 2; g[j] = std::pow (10.0f, -3 * len[j] / ((float) sr * dec)); }
        revP += 0.45 * n / sr; revP -= std::floor (revP);
        const float at[2][2] { { 0.0051f, 0.0083f }, { 0.0057f, 0.0077f } };
        for (int i = 0; i < n; ++i)
        {
            float in[2];
            for (int c = 0; c < 2; ++c)
            {
                pre[c].push (ch[c][i]); float x = pre[c].read (pd);
                for (int q = 0; q < 2; ++q) { const float d = ap[c][q].read (at[c][q] * (float) sr), y = d - 0.6f * x; ap[c][q].push (x + 0.6f * y); x = y; }
                in[c] = x;
            }
            float o[8], sum = 0;
            for (int j = 0; j < 8; ++j) { fdnZ[j] += damp * (fdn[j].read (len[j]) - fdnZ[j]); o[j] = fdnZ[j] * g[j]; sum += o[j]; }
            for (int j = 0; j < 8; ++j) fdn[j].push (o[j] - sum * 0.25f + in[j & 1] * 0.35f);
            const float wl = o[0] + o[2] - o[4] + o[6], wr = o[1] - o[3] + o[5] + o[7];
            l[i] = l[i] * (1 - 0.5f * mix) + wl * mix; r[i] = r[i] * (1 - 0.5f * mix) + wr * mix;
        }
    }
    const float master = sm[pMaster].to (juce::Decibels::decibelsToGain (v[pMaster]), k) * 1.6f;
    const float dc = 1 - (float) (2 * kPi * 5 / sr);
    for (int c = 0; c < 2; ++c) for (int i = 0; i < n; ++i)
    {
        const float x = ch[c][i]; dcY[c] = x - dcX[c] + dc * dcY[c]; dcX[c] = x;
        float y = dcY[c] * master; const float a = std::abs (y);
        if (a > 0.85f) y = std::copysign (0.85f + 0.14f * std::tanh ((a - 0.85f) / 0.14f), y);     // safety limiter
        ch[c][i] = std::isfinite (y) ? y : 0.0f;
    }
}
}
