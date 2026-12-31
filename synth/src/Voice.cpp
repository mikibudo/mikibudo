#include "Voice.h"
namespace tide
{
static constexpr float kPi = juce::MathConstants<float>::pi, k2Pi = 2 * kPi;

// ------------------------------------------------------------------ filter
void Filter::prepare (double s)
{
    sr = s;
    for (auto& c : comb) c.assign ((size_t) (sr / 18) + 8, 0.0f);
    reset();
}
void Filter::reset()
{
    for (auto& c : st) for (auto& s : c) s = {};
    for (auto& c : comb) std::fill (c.begin(), c.end(), 0.0f);
    lastCut = -1; combPos = 0;
}
void Filter::process (float* l, float* r, int n, int type, float cut, float res, float drive, float mix)
{
    cut = juce::jlimit (20.0f, (float) juce::jmin (20000.0, sr * 0.45), cut);
    if (lastCut < 0) lastCut = cut;
    const float pre = 1 + drive * drive * 12, post = 1 / std::sqrt (pre);
    float* ch[2] { l, r };

    if (type == 7)                                             // comb
    {
        const float fb = res * 0.97f, norm = 1 - 0.6f * fb;
        const int size = (int) comb[0].size();
        for (int i = 0; i < n; ++i)
        {
            const float c = lastCut + (cut - lastCut) * (float) (i + 1) / (float) n;
            const float d = juce::jlimit (1.0f, (float) size - 3, (float) sr / c);
            float rp = (float) combPos - d; if (rp < 0) rp += (float) size;
            const int a = (int) rp % size, b = (a + 1) % size; const float f = rp - std::floor (rp);
            for (int k = 0; k < 2; ++k)
            {
                auto& buf = comb[k];
                const float x = drive > 0 ? fastTanh (ch[k][i] * pre) * post : ch[k][i];
                const float y = x + fb * fastTanh (buf[(size_t) a] + f * (buf[(size_t) b] - buf[(size_t) a]));
                buf[(size_t) combPos] = y;
                ch[k][i] += mix * ((y + buf[(size_t) a]) * 0.5f * norm - ch[k][i]);
            }
            combPos = (combPos + 1) % size;
        }
        lastCut = cut; return;
    }
    if (type == 8)                                             // vowel: three moving band-passes
    {
        static const float form[5][3] { { 730, 1090, 2440 }, { 530, 1840, 2480 }, { 270, 2290, 3010 }, { 570, 840, 2410 }, { 300, 870, 2240 } };
        const float x = juce::jlimit (0.0f, 3.999f, std::log (cut / 60.0f) / std::log (12000.0f / 60.0f) * 4); const int v = (int) x;
        const float k = 0.25f - res * 0.21f;
        for (int b = 0; b < 3; ++b)
            jassert (form[v][b] > 0);
        float g[3], a1[3];
        for (int b = 0; b < 3; ++b)
        {
            g[b] = std::tan (kPi * juce::jmin (0.45f, (form[v][b] + (x - (float) v) * (form[v + 1][b] - form[v][b])) / (float) sr));
            a1[b] = 1 / (1 + g[b] * (g[b] + k));
        }
        for (int c = 0; c < 2; ++c)
            for (int i = 0; i < n; ++i)
            {
                const float in = fastTanh (ch[c][i] * pre) * post; float sum = 0;
                for (int b = 0; b < 3; ++b)
                {
                    auto& s = st[c][b]; const float v3 = in - s.b, v1 = a1[b] * (s.a + g[b] * v3), v2 = s.b + g[b] * v1;
                    s.a = 2 * v1 - s.a; s.b = 2 * v2 - s.b; sum += v1 * k * (b == 0 ? 1.6f : 1.1f);
                }
                ch[c][i] += mix * (sum * 1.6f - ch[c][i]);
            }
        lastCut = cut; return;
    }

    const bool two = type == 1 || type == 3 || type == 5;
    const float k = 1.414f - res * 1.374f, k0 = two ? 1.6f - 0.4f * res : 0.0f;
    const int shape = type == 6 ? 3 : type / 2;                // 0 low, 1 high, 2 band, 3 notch
    const float g0 = std::tan (kPi * lastCut / (float) sr), g1 = std::tan (kPi * cut / (float) sr);
    const float comp = 1 / (1 + res * 0.5f);
    for (int i = 0; i < n; ++i)
    {
        const float g = g0 + (g1 - g0) * (float) (i + 1) / (float) n;
        for (int c = 0; c < 2; ++c)
        {
            float x = drive > 0 ? fastTanh (ch[c][i] * pre) * post : ch[c][i];
            auto stage = [&] (Svf& s, float q) {
                const float a = 1 / (1 + g * (g + q)), v3 = x - s.b, v1 = a * (s.a + g * v3), v2 = s.b + g * v1;
                s.a = 2 * v1 - s.a; s.b = 2 * v2 - s.b;
                x = shape == 0 ? v2 : shape == 1 ? x - q * v1 - v2 : shape == 2 ? v1 * q : x - q * v1; };
            if (two) stage (st[c][0], k0);
            stage (st[c][1], k);
            ch[c][i] += mix * (x * (shape < 2 ? comp : 1.0f) - ch[c][i]);
        }
    }
    lastCut = cut;
}

// ------------------------------------------------------------------ voice life cycle
void Voice::prepare (double s, uint32_t seed)
{
    sr = s; rnd.s = seed * 2654435761u + 1; kill();
    for (auto& f : filters) f.prepare (s);
}
void Voice::kill()
{
    for (auto& e : envs) e.reset();
    pendingNote = -1; steal = 1; ampPrev = 0; held = sustained = false; note = -1;
}
void Voice::start (int n, float vel, float glideFrom, bool legato)
{
    note = n; held = true; sustained = false;
    if (legato && active() && pendingNote < 0) return;                      // keep everything running, only the pitch moves
    pendingNote = n; pendingVel = vel; pendingGlide = glideFrom;
    if (! active()) begin();
}
void Voice::begin()
{
    velocity = pendingVel; random = rnd.uni();
    if (pendingGlide >= 0) { pitch = pendingGlide; freshPitch = false; } else freshPitch = true;
    pendingNote = -1; steal = 1; ampPrev = 0; pressure = 0;
    for (auto& e : envs) { e.reset(); e.start(); }
    for (auto& f : filters) f.reset();
    lfoPhase.fill (0); lfoAge.fill (0); src.fill (0);
    subPhase = 0; subGain = noiseGain = 0;
    for (auto& o : oscs) { o.fresh = true; o.gl = o.gr = 0; }
    if (! held) for (auto& e : envs) e.stop();
}
void Voice::release() { held = false; sustained = false; if (pendingNote < 0) for (auto& e : envs) e.stop(); }

// ------------------------------------------------------------------ modulation
void Voice::modulate (const Context& c, double ms)
{
    // envelope and LFO settings come from the previous block, so they can be modulated too
    const float* v = freshPitch || src[srcEnv1] == 0 ? c.base : vals.data();
    for (int e = 0; e < numEnvs; ++e)
    {
        envs[(size_t) e].advance (ms, v[env (e, eA)], v[env (e, eH)], v[env (e, eD)], v[env (e, eS)], v[env (e, eR)]);
        src[(size_t) (srcEnv1 + e)] = envs[(size_t) e].level;
    }
    for (int l = 0; l < numLfos; ++l)
    {
        auto& ph = lfoPhase[(size_t) l]; auto& age_ = lfoAge[(size_t) l];
        const double hz = c.base[lfo (l, lSync)] > 0.5f ? c.bpm / 60 / divBeats ((int) c.base[lfo (l, lDiv)]) : (double) v[lfo (l, lRate)];
        const int mode = (int) c.base[lfo (l, lMode)];
        if (mode == 1) ph = c.freePhase[(size_t) l];
        const float rise = v[lfo (l, lRise)];
        src[(size_t) (srcLfo1 + l)] = c.lfo[(size_t) l]->read (ph) * (rise > 1 ? (float) juce::jmin (1.0, age_ / rise) : 1.0f);
        age_ += ms; ph += hz * ms * 0.001;
        if (mode == 2) ph = juce::jmin (1.0, ph); else ph -= std::floor (ph);
    }
    for (int m = 0; m < numMacros; ++m) src[(size_t) (srcMacro1 + m)] = c.base[pMacro + m];
    src[srcVelocity] = velocity; src[srcNote] = (float) note / 127.0f; src[srcModWheel] = c.modWheel;
    src[srcPressure] = juce::jmax (c.pressure, pressure); src[srcBend] = c.bend * 0.5f + 0.5f; src[srcRandom] = random;

    std::copy (c.base, c.base + numParams, vals.begin());
    float offset[(size_t) pSlot]; int touched[numSlots], count = 0;
    auto& targets = modTargets();
    for (int s = 0; s < numSlots; ++s)
    {
        const int so = (int) c.base[slot (s, sSrc)], ds = (int) c.base[slot (s, sDst)];
        if (so == 0 || ds == 0) continue;
        const int p = targets[(size_t) ds]; float x = src[(size_t) so];
        if (c.base[slot (s, sBi)] > 0.5f) x = 2 * x - 1;
        bool seen = false; for (int k = 0; k < count; ++k) seen |= touched[k] == p;
        if (! seen) { touched[count++] = p; offset[p] = 0; }
        offset[p] += x * c.base[slot (s, sAmt)];
    }
    for (int k = 0; k < count; ++k)
    {
        const int p = touched[k]; auto& r = defs()[(size_t) p].range;
        const float nv = juce::jlimit (0.0f, 1.0f, r.convertTo0to1 (juce::jlimit (r.start, r.end, c.base[p])) + offset[p]);
        vals[(size_t) p] = r.convertFrom0to1 (nv);
    }
}

// ------------------------------------------------------------------ oscillators
struct Uni { float ratio, gl, gr; };
static int unisonSetup (const float* v, Uni* u)
{
    const int n = juce::jlimit (1, 8, (int) v[oUnison]);
    const float norm = 1 / std::sqrt ((float) n);
    for (int i = 0; i < n; ++i)
    {
        const float x = n == 1 ? 0.0f : 2.0f * (float) i / (float) (n - 1) - 1;
        const float pan = x * v[oWidth] * ((i & 1) ? -1.0f : 1.0f), a = (pan + 1) * kPi / 4;
        u[i] = { std::exp2 (x * v[oDetune] / 12.0f), std::cos (a) * 1.4142f * norm, std::sin (a) * 1.4142f * norm };
    }
    return n;
}

void Voice::renderTable (Osc& o, const Wavetable& w, const float* v, double hz, const float* fm, float* l, float* r, int n)
{
    Uni u[maxUni]; const int nu = unisonSetup (v, u);
    if (o.fresh)
    {
        for (int i = 0; i < maxUni; ++i) o.phase[(size_t) i] = v[oPhase] + rnd.uni() * v[oRandPhase];
        o.pos = v[oPos];
        for (auto& p : o.phase) p -= std::floor (p);
    }
    const int mode = (int) v[oWarpMode]; const float a = v[oWarp];
    const float bendK = std::exp2 (mode == 3 ? -4 * a : 4 * a), syncK = 1 + a * 7, pulseK = 1 / (1 - 0.95f * a), apex = 1 - a * 0.5f, steps = std::exp2 (8 - 6.5f * a);
    double speed = 1;
    if (mode == 1) speed = syncK; else if (mode == 2 || mode == 3) speed = std::exp2 (2 * a); else if (mode == 4) speed = pulseK;
    else if (mode == 5) speed = 1 + a; else if (mode == 7) speed = 1 + 2 * a; else if (mode == 8) speed = 1 + 5 * a;

    const float posEnd = juce::jlimit (0.0f, 1.0f, v[oPos]), last = (float) (w.frames - 1);
    for (int k = 0; k < nu; ++k)
    {
        const double inc = hz * u[k].ratio / sr;
        const float* tab = w.level (Wavetable::levelFor (inc * speed));
        double ph = o.phase[(size_t) k];
        auto loop = [&] (auto warp, auto shape) {
            const float dp = (posEnd - o.pos) / (float) n; float pos = o.pos;
            for (int i = 0; i < n; ++i)
            {
                pos += dp;
                const float fp = pos * last; const int f0 = juce::jmin ((int) fp, juce::jmax (0, w.frames - 2)), f1 = juce::jmin (f0 + 1, w.frames - 1);
                const float x = juce::jlimit (0.0f, 0.9999999f, warp ((float) ph, i)) * Wavetable::size;
                const int xi = juce::jmin (Wavetable::size - 1, (int) x); const float xf = x - (float) xi, ff = fp - (float) f0;
                const float* A = tab + f0 * (Wavetable::size + 1) + xi; const float* B = tab + f1 * (Wavetable::size + 1) + xi;
                const float sa = A[0] + xf * (A[1] - A[0]), sb = B[0] + xf * (B[1] - B[0]);
                const float y = shape (sa + ff * (sb - sa), (float) ph, i);
                l[i] += y * u[k].gl; r[i] += y * u[k].gr;
                ph += inc; if (ph >= 1) ph -= std::floor (ph);
            } };
        auto same = [] (float p, int) { return p; }; auto plain = [] (float s, float, int) { return s; };
        auto wrap = [] (float p) { return p - std::floor (p); };
        switch (a > 0.0005f ? mode : 0)
        {
            case 1: loop ([&] (float p, int) { return wrap (p * syncK); }, [&] (float s, float p, int) { return s * juce::jmin (1.0f, (1 - p) * 12.0f); }); break;
            case 2: case 3: loop ([&] (float p, int) { return p / (p + bendK * (1 - p)); }, plain); break;
            case 4: loop ([&] (float p, int) { return juce::jmin (0.9999999f, p * pulseK); }, plain); break;
            case 5: loop ([&] (float p, int) { return p < apex ? p / apex : (1 - p) / (1 - apex); }, plain); break;
            case 6: loop ([&] (float p, int) { return std::floor (p * steps) / steps; }, plain); break;
            case 7: loop (same, [&] (float s, float, int) { return s + a * (std::sin (s * (1 + 5 * a) * kPi * 0.5f) - s); }); break;
            case 8: loop ([&] (float p, int i) { return wrap (p + fm[i] * a * a * 2); }, plain); break;
            case 9: loop (same, [&] (float s, float, int i) { return s * (1 - a + a * fm[i]); }); break;
            case 10: loop (same, [&] (float s, float, int i) { return s * (1 - a * (0.5f - 0.5f * fm[i])); }); break;
            default: loop (same, plain);
        }
        o.phase[(size_t) k] = ph;
    }
    o.pos = posEnd;
}

static inline float lerpAt (const std::vector<float>& b, double p) { const int i = (int) p; const float f = (float) (p - i); return b[(size_t) i] + f * (b[(size_t) i + 1] - b[(size_t) i]); }

void Voice::renderSample (Osc& o, const Sample& s, const float* v, double hz, float* l, float* r, int n)
{
    Uni u[maxUni]; const int nu = unisonSetup (v, u); const double end = s.length() - 1;
    const double start = v[oPos] * end * 0.95, span = end - start; const bool looped = v[oLoop] > 0.5f;
    if (o.fresh) for (int k = 0; k < maxUni; ++k) { o.spos[(size_t) k] = start + (k ? rnd.uni() * v[oRandPhase] * juce::jmin (span * 0.5, 0.05 * s.rate) : 0.0); o.ended[(size_t) k] = false; }
    const double xf = juce::jmin (1024.0, span * 0.25);
    for (int k = 0; k < nu; ++k)
    {
        if (o.ended[(size_t) k]) continue;
        const double inc = hz * u[k].ratio / s.rootHz * s.rate / sr; double p = o.spos[(size_t) k];
        for (int i = 0; i < n; ++i)
        {
            if (p >= end) { if (! looped) { o.ended[(size_t) k] = true; break; } p = start + xf + std::fmod (p - end, juce::jmax (1.0, span - xf)); }
            float a = lerpAt (s.l, p), b = lerpAt (s.r, p);
            if (looped && p > end - xf)                        // blend the end into the start
            {
                const double q = p - (end - xf); const float t = (float) (q / xf);
                a += t * (lerpAt (s.l, start + q) - a); b += t * (lerpAt (s.r, start + q) - b);
            }
            else if (! looped && end - p < 256) { const float t = (float) (end - p) / 256; a *= t; b *= t; }
            l[i] += a * u[k].gl; r[i] += b * u[k].gr; p += inc;
        }
        o.spos[(size_t) k] = p;
    }
}

void Voice::renderGrains (Osc& o, const Sample& s, const float* v, double hz, float* l, float* r, int n)
{
    const double end = s.length() - 1, rate = v[oGrainRate];
    if (o.fresh) { o.nextGrain = 0; o.scan = 0; for (auto& g : o.grains) g.on = false; }
    const float len = juce::jmax (16.0f, v[oGrainSize] * 0.001f * (float) sr), overlap = len * (float) (rate / sr);
    const float norm = 1.3f / std::sqrt (juce::jmax (1.0f, overlap));
    o.scan += v[oScan] * n / sr * s.rate / end; o.scan -= std::floor (o.scan);
    o.nextGrain -= n;
    while (o.nextGrain <= 0)
    {
        o.nextGrain += juce::jmax (8.0, sr / rate * (1 + 0.5 * v[oSpray] * rnd.bi()));
        for (auto& g : o.grains)
            if (! g.on)
            {
                double at = v[oPos] + o.scan + rnd.bi() * v[oSpray] * 0.25; at -= std::floor (at);
                const float pan = (rnd.bi() * v[oWidth] + 1) * kPi / 4;
                g = { true, at * end, hz * std::exp2 (rnd.bi() * v[oDetune] / 12.0f) / s.rootHz * s.rate / sr, 0, len, std::cos (pan) * 1.4142f * norm, std::sin (pan) * 1.4142f * norm };
                break;
            }
    }
    for (auto& g : o.grains)
    {
        if (! g.on) continue;
        for (int i = 0; i < n; ++i)
        {
            const float x = g.age / g.len; if (x >= 1) { g.on = false; break; }
            const float w = 16 * x * x * (1 - x) * (1 - x);
            while (g.pos >= end) g.pos -= end;
            l[i] += w * g.gl * lerpAt (s.l, g.pos); r[i] += w * g.gr * lerpAt (s.r, g.pos);
            g.pos += g.inc; g.age += 1;
        }
    }
}

// ------------------------------------------------------------------ one block
void Voice::render (const Context& c, float* outL, float* outR, int n)
{
    if (! active()) return;
    const double ms = 1000.0 * n / sr;
    modulate (c, ms);
    const float* v = vals.data();

    const float glide = c.base[pGlide];
    if (freshPitch || glide < 1) pitch = (float) note; else pitch += ((float) note - pitch) * (1 - (float) std::exp (-ms * 4 / glide));
    freshPitch = false;
    const float tuned = pitch + v[pTune] + c.bend * c.base[pBend];

    float bus[4][2][blockMax] {};                              // filter 1, filter 2, both, direct
    float mono[numOscs + 1][blockMax] {};                      // what FM, Ring and AM listen to
    auto hzFor = [] (float nt) { return 440.0 * std::exp2 ((nt - 69) / 12.0); };

    // Sub always runs when Osc C needs it as a modulator
    const bool cNeedsSub = v[osc (2, oOn)] > 0.5f && (int) v[osc (2, oWarpMode)] >= 8;
    if (v[pSubOn] > 0.5f || cNeedsSub)
    {
        const double inc = juce::jmin (0.45, hzFor (tuned + 12 * v[pSubOct]) / sr); const int shape = (int) v[pSubShape];
        const float target = v[pSubOn] > 0.5f ? v[pSubLevel] * 0.8f : 0; auto& b = bus[(int) v[pSubRoute]];
        auto blep = [inc] (double t) { if (t < inc) { t /= inc; return t + t - t * t - 1; } if (t > 1 - inc) { t = (t - 1) / inc; return t * t + t + t + 1; } return 0.0; };
        for (int i = 0; i < n; ++i)
        {
            const double p = subPhase; double y;
            if (shape == 0) y = std::sin (2 * juce::MathConstants<double>::pi * p);
            else if (shape == 1) y = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
            else if (shape == 2) y = 2 * p - 1 - blep (p);
            else y = (p < 0.5 ? 1 : -1) + blep (p) - blep (std::fmod (p + 0.5, 1.0));
            mono[numOscs][i] = (float) y; subGain += (target - subGain) * 0.02f;
            b[0][i] += (float) y * subGain; b[1][i] += (float) y * subGain;
            subPhase += inc; subPhase -= std::floor (subPhase);
        }
    }
    for (int k = numOscs - 1; k >= 0; --k)
    {
        const float* ov = v + osc (k, 0); auto& o = oscs[(size_t) k];
        if (ov[oOn] < 0.5f) { o.fresh = true; o.gl = o.gr = 0; continue; }
        const double hz = juce::jmin (sr * 0.45, hzFor (tuned + 12 * ov[oOct] + ov[oSemi] + ov[oFine] * 0.01f));
        float l[blockMax] {}, r[blockMax] {};
        const int engine = (int) ov[oEngine];
        if (engine == 0)      { if (auto* t = c.table[(size_t) k])  renderTable (o, *t, ov, hz, mono[k + 1], l, r, n); }
        else if (auto* s = c.sample[(size_t) k])  { if (engine == 1) renderSample (o, *s, ov, hz, l, r, n); else renderGrains (o, *s, ov, hz, l, r, n); }
        const float pan = (ov[oPan] + 1) * kPi / 4, lev = ov[oLevel] * ov[oLevel] * 1.4142f, tl = lev * std::cos (pan), tr = lev * std::sin (pan);
        if (o.fresh) { o.gl = tl; o.gr = tr; }
        auto& b = bus[(int) ov[oRoute]]; const float sl = (tl - o.gl) / (float) n, sR = (tr - o.gr) / (float) n;
        for (int i = 0; i < n; ++i)
        {
            mono[k][i] = 0.5f * (l[i] + r[i]);
            o.gl += sl; o.gr += sR; b[0][i] += l[i] * o.gl; b[1][i] += r[i] * o.gr;
        }
        o.fresh = false;
    }
    if (v[pNoiseOn] > 0.5f)
    {
        const int type = (int) v[pNoiseType]; const float target = v[pNoiseLevel] * v[pNoiseLevel]; auto& b = bus[(int) v[pNoiseRoute]];
        for (int i = 0; i < n; ++i)
        {
            noiseGain += (target - noiseGain) * 0.02f;
            for (int ch = 0; ch < 2; ++ch)
            {
                float x = rnd.bi(); float* p = ch ? pink2 : pink;
                if (type == 1) { p[0] = 0.99765f * p[0] + x * 0.099046f; p[1] = 0.963f * p[1] + x * 0.2965164f; p[2] = 0.57f * p[2] + x * 1.0526913f; x = 0.25f * (p[0] + p[1] + p[2] + x * 0.1848f); }
                else if (type == 2) { brown[ch] = 0.996f * brown[ch] + x * 0.06f; x = brown[ch] * 1.6f; }
                else if (type == 3) x = std::abs (x) > 0.997f ? x : 0;
                b[ch][i] += x * noiseGain;
            }
        }
    }

    const bool serial = v[pFltSerial] > 0.5f;
    float sum[2][blockMax];
    for (int ch = 0; ch < 2; ++ch) for (int i = 0; i < n; ++i) { bus[0][ch][i] += bus[2][ch][i]; if (! serial) bus[1][ch][i] += bus[2][ch][i]; }
    auto filter = [&] (int f) {
        const float* fv = v + flt (f, 0); if (fv[fOn] < 0.5f) return;
        const float cut = fv[fCut] * std::exp2 ((tuned - 60) / 12 * fv[fKey]);
        filters[(size_t) f].process (bus[f][0], bus[f][1], n, (int) fv[fType], cut, fv[fRes], fv[fDrive], fv[fMix]); };
    filter (0);
    if (serial) for (int ch = 0; ch < 2; ++ch) for (int i = 0; i < n; ++i) { bus[1][ch][i] += bus[0][ch][i]; bus[0][ch][i] = 0; }
    filter (1);
    // "Both" feeds two parallel filters, so bring it back to unity
    for (int ch = 0; ch < 2; ++ch) for (int i = 0; i < n; ++i) sum[ch][i] = bus[0][ch][i] + bus[1][ch][i] + bus[3][ch][i];

    const float vel = 1 - c.base[pVelAmp] * (1 - velocity), ampNow = envs[0].level * envs[0].level * vel * 0.32f;
    const float stealStep = pendingNote >= 0 ? (float) (1 / (0.004 * sr)) : 0;
    for (int i = 0; i < n; ++i)
    {
        const float g = (ampPrev + (ampNow - ampPrev) * (float) (i + 1) / (float) n) * steal;
        steal = juce::jmax (0.0f, steal - stealStep);
        outL[i] += sum[0][i] * g; outR[i] += sum[1][i] * g;
    }
    ampPrev = ampNow;
    if (pendingNote >= 0 && (steal <= 0 || ! active())) begin();
    else if (! active()) { note = -1; }
}
}
