#include "Wavetable.h"
#include <complex>
#include <functional>
namespace tide
{
static constexpr double pi = juce::MathConstants<double>::pi, twoPi = 2 * pi;

std::shared_ptr<Wavetable> Wavetable::fromFrames (const std::vector<std::vector<float>>& in, juce::String name)
{
    auto w = std::make_shared<Wavetable>();
    w->name = name;
    w->frames = (int) in.size();
    w->data.assign ((size_t) levels * in.size() * (size + 1), 0.0f);
    juce::dsp::FFT fft (11);
    std::vector<float> spec (size * 2), tmp (size * 2);
    for (size_t f = 0; f < in.size(); ++f)
    {
        std::fill (spec.begin(), spec.end(), 0.0f);
        std::copy (in[f].begin(), in[f].begin() + size, spec.begin());
        fft.performRealOnlyForwardTransform (spec.data());
        spec[0] = spec[1] = 0;                               // no DC offset
        float gain = 1;
        for (int l = 0; l < levels; ++l)
        {
            const int h = harmonics (l);
            std::copy (spec.begin(), spec.end(), tmp.begin());
            for (int k = h + 1; k <= size - h - 1; ++k) tmp[(size_t) (2 * k)] = tmp[(size_t) (2 * k + 1)] = 0;
            fft.performRealOnlyInverseTransform (tmp.data());
            if (l == 0)
            {
                float pk = 0;
                for (int i = 0; i < size; ++i) pk = juce::jmax (pk, std::abs (tmp[(size_t) i]));
                gain = pk > 1.0e-5f ? 1.0f / pk : 0.0f;
            }
            float* out = w->data.data() + ((size_t) l * in.size() + f) * (size + 1);
            for (int i = 0; i < size; ++i) out[i] = tmp[(size_t) i] * gain;
            out[size] = out[0];
        }
    }
    return w;
}

static bool readFile (const juce::File& file, juce::AudioBuffer<float>& buf, double& rate, double maxSeconds, juce::String& error)
{
    juce::AudioFormatManager fm; fm.registerBasicFormats();
    std::unique_ptr<juce::AudioFormatReader> r (fm.createReaderFor (file));
    if (! r || r->lengthInSamples < 16 || r->numChannels < 1) { error = "Could not read " + file.getFileName() + " as audio."; return false; }
    const int n = (int) juce::jmin ((juce::int64) (maxSeconds * r->sampleRate), r->lengthInSamples);
    buf.setSize ((int) juce::jmin (2u, r->numChannels), n);
    r->read (&buf, 0, n, 0, true, true);
    rate = r->sampleRate;
    return true;
}

std::shared_ptr<Wavetable> Wavetable::fromFile (const juce::File& file, juce::String& error)
{
    juce::AudioBuffer<float> b; double rate = 0;
    if (! readFile (file, b, rate, 60, error)) return {};
    const float* d = b.getReadPointer (0);
    const int n = b.getNumSamples();
    std::vector<std::vector<float>> frames;
    if (n < size)                                             // one cycle of another length: stretch it
    {
        std::vector<float> f ((size_t) size);
        for (int i = 0; i < size; ++i)
        {
            const double p = (double) i * n / size; const int a = (int) p; const float t = (float) (p - a);
            f[(size_t) i] = d[a] + t * (d[(a + 1) % n] - d[a]);
        }
        frames.push_back (f);
    }
    else
    {
        const int total = n / size, use = juce::jmin (256, total);
        for (int k = 0; k < use; ++k)
        {
            const int src = use > 1 ? (int) ((juce::int64) k * (total - 1) / (use - 1)) : 0;
            frames.emplace_back (d + src * size, d + (src + 1) * size);
        }
    }
    return fromFrames (frames, file.getFileNameWithoutExtension());
}

std::shared_ptr<Sample> Sample::fromFile (const juce::File& file, juce::String& error)
{
    juce::AudioBuffer<float> b; double rate = 0;
    if (! readFile (file, b, rate, 120, error)) return {};
    auto s = std::make_shared<Sample>();
    s->rate = rate; s->name = file.getFileNameWithoutExtension();
    const int n = b.getNumSamples();
    s->l.assign (b.getReadPointer (0), b.getReadPointer (0) + n);
    const float* r = b.getReadPointer (b.getNumChannels() - 1);
    s->r.assign (r, r + n);
    for (int k = 0; k < 2; ++k) { s->l.push_back (0); s->r.push_back (0); }
    return s;
}

// ---------------------------------------------------------------- factory tables
using Shape = std::function<double (double ph, double t)>;     // ph and t both 0..1
struct TableSpec { const char* name; int frames; Shape fn; };
static double tri (double p) { return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4; }
static double saw (double p) { return 2 * p - 1; }

static const std::vector<TableSpec>& specs()
{
    static const std::vector<TableSpec> s {
        { "Shoreline", 32, [] (double p, double t) {                // sine, triangle, saw, square
            const double v[] { std::sin (twoPi * p), tri (p), saw (std::fmod (p + 0.5, 1.0)), p < 0.5 ? 1.0 : -1.0 };
            const double x = t * 3; const int i = juce::jmin (2, (int) x); return v[i] + (x - i) * (v[i + 1] - v[i]); } },
        { "Sunrise Saw", 32, [] (double p, double t) {              // harmonics open up
            double y = 0; const double h = 1 + std::pow (t, 2.0) * 180;
            for (int k = 1; k <= (int) h + 1 && k < 200; ++k) y += std::sin (twoPi * k * p) / k * juce::jmin (1.0, h + 1 - k); return y; } },
        { "Reed Pulse", 32, [] (double p, double t) { return p < 0.5 - 0.47 * t ? 1.0 : -1.0; } },
        { "Vowel Drift", 32, [] (double p, double t) {
            static const double f[5][3] { { 7, 11, 25 }, { 4, 18, 26 }, { 3, 22, 30 }, { 5, 8, 24 }, { 3, 6, 23 } };
            const double x = t * 4; const int i = juce::jmin (3, (int) x); double y = 0;
            for (int k = 1; k < 48; ++k) { double a = 0.12 / k;
                for (int q = 0; q < 3; ++q) { const double c = f[i][q] + (x - i) * (f[i + 1][q] - f[i][q]); a += std::exp (-(k - c) * (k - c) / 2.5) / (1 + q); }
                y += a * std::sin (twoPi * k * p + 0.4 * k); } return y; } },
        { "Lighthouse", 32, [] (double p, double t) {               // one bright harmonic group sweeping upward
            double y = 0.6 * std::sin (twoPi * p); const double c = 2 + t * 44;
            for (int k = 1; k < 60; ++k) y += std::exp (-(k - c) * (k - c) / 6) * std::sin (twoPi * k * p); return y; } },
        { "Harbour Bell", 32, [] (double p, double t) { return std::sin (twoPi * p + t * 7 * std::sin (twoPi * 7 * p) + t * 2 * std::sin (twoPi * 3 * p)); } },
        { "Riptide", 32, [] (double p, double t) { return saw (std::fmod (p * (1 + t * 7), 1.0)) * std::pow (1 - p, 0.35); } },
        { "Pipe Works", 32, [] (double p, double t) {
            static const int h[] { 1, 2, 3, 4, 6, 8, 10, 12, 16, 24 }; double y = 0;
            for (int i = 0; i < 10; ++i) y += std::sin (twoPi * h[i] * p) * std::exp (-std::pow (i / 9.0 - t, 2.0) * 7) / std::sqrt ((double) h[i]); return y; } },
        { "Origami", 32, [] (double p, double t) { return std::sin (pi * (0.5 + t * 6) * std::sin (twoPi * p) + t * 0.8); } },
        { "Broken Glass", 32, [] (double p, double t) {
            juce::Random r (41); double y = 0;
            for (int k = 1; k < 90; ++k) { const double a = r.nextDouble(), b = r.nextDouble(), q = r.nextDouble();
                y += (a + (b - a) * t) / std::sqrt ((double) k) * (r.nextDouble() < 0.25 + 0.5 * t ? 1 : 0.1) * std::sin (twoPi * (k * p + q)); } return y; } },
        { "Undertow", 32, [] (double p, double t) {                 // snarling bass
            const double m = std::sin (twoPi * p) + 0.5 * std::sin (twoPi * 2 * p + t * twoPi);
            return std::tanh (3 * m + 2.5 * t * std::sin (twoPi * (3 + 5 * t) * juce::jmin (p, 1 - p) * 2)) + 0.35 * std::sin (twoPi * 9 * p + 5 * t * std::sin (twoPi * p)); } },
        { "Staircase", 32, [] (double p, double t) { const double n = 2 + std::floor ((1 - t) * 14); return std::floor (std::sin (twoPi * p) * n + 0.5) / n + 0.15 * t * saw (std::fmod (4 * p, 1.0)); } },
    };
    return s;
}
juce::StringArray factoryTableNames() { juce::StringArray n; for (auto& s : specs()) n.add (s.name); return n; }

// ---------------------------------------------------------------- factory samples
// Built in the frequency domain, so each one loops without a seam.
struct SampleSpec { const char* name; std::function<void (std::function<void (double hz, double amp, double spread)>)> partials; };
static const std::vector<SampleSpec>& sampleSpecs()
{
    static const double f0 = 261.6255653;
    static const std::vector<SampleSpec> s {
        { "Choir Mist", [] (auto add) { for (int k = 1; k < 30; ++k) { const double hz = f0 * k;
            const double a = std::exp (-std::pow ((hz - 700) / 260, 2)) + 0.7 * std::exp (-std::pow ((hz - 1150) / 300, 2)) + 0.3 * std::exp (-std::pow ((hz - 2900) / 500, 2)) + 0.12 / k;
            add (hz, a, 0.006); } } },
        { "String Room", [] (auto add) { for (int k = 1; k < 48; ++k) add (f0 * k, std::pow (k, -1.05), 0.004); } },
        { "Bowed Metal", [] (auto add) { for (double r : { 1.0, 2.0, 2.76, 4.07, 5.4, 6.8, 8.93, 11.3, 13.3 }) add (f0 * r, 1 / std::sqrt (r), 0.0012); } },
        { "Rain on Tin", [] (auto add) { for (int k = 1; k < 24; ++k) add (f0 * k, 0.5 / std::sqrt ((double) k), 0.05); } },
    };
    return s;
}
juce::StringArray factorySampleNames() { juce::StringArray n; for (auto& s : sampleSpecs()) n.add (s.name); return n; }

static std::shared_ptr<Sample> makeSample (const SampleSpec& spec, int seed)
{
    constexpr int order = 17, n = 1 << order;                 // three seconds
    auto s = std::make_shared<Sample>(); s->name = spec.name;
    std::vector<double> amp ((size_t) n / 2, 0.0);
    spec.partials ([&] (double hz, double a, double spread) {
        const double c = hz * n / s->rate, w = juce::jmax (1.5, c * spread);
        for (int i = juce::jmax (1, (int) (c - 4 * w)); i < juce::jmin (n / 2, (int) (c + 4 * w) + 1); ++i)
            amp[(size_t) i] += a / std::sqrt (w) * std::exp (-0.5 * std::pow ((i - c) / w, 2)); });
    juce::dsp::FFT fft (order); juce::Random rnd (seed);
    for (auto* ch : { &s->l, &s->r })
    {
        std::vector<float> d ((size_t) n * 2, 0.0f);
        for (int i = 1; i < n / 2; ++i)
        {
            const double ph = rnd.nextDouble() * twoPi;
            d[(size_t) (2 * i)] = (float) (amp[(size_t) i] * std::cos (ph)); d[(size_t) (2 * i + 1)] = (float) (amp[(size_t) i] * std::sin (ph));
            d[(size_t) (2 * (n - i))] = d[(size_t) (2 * i)]; d[(size_t) (2 * (n - i) + 1)] = -d[(size_t) (2 * i + 1)];
        }
        fft.performRealOnlyInverseTransform (d.data());
        float pk = 1.0e-9f; for (int i = 0; i < n; ++i) pk = juce::jmax (pk, std::abs (d[(size_t) i]));
        ch->resize ((size_t) n + 2);
        for (int i = 0; i < n + 2; ++i) (*ch)[(size_t) i] = d[(size_t) (i % n)] / pk;
    }
    return s;
}

FactoryContent::FactoryContent()
{
    for (auto& sp : specs())
    {
        std::vector<std::vector<float>> f;
        for (int k = 0; k < sp.frames; ++k)
        {
            std::vector<float> w ((size_t) Wavetable::size);
            for (int i = 0; i < Wavetable::size; ++i) w[(size_t) i] = (float) sp.fn ((double) i / Wavetable::size, (double) k / (sp.frames - 1));
            f.push_back (std::move (w));
        }
        tables.push_back (Wavetable::fromFrames (f, sp.name));
    }
    int seed = 7;
    for (auto& sp : sampleSpecs()) samples.push_back (makeSample (sp, seed++));
}
}
