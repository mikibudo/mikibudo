#pragma once
#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_dsp/juce_dsp.h>
#include <vector>
namespace tide
{
// A set of single-cycle frames, stored at half-octave band limits so that
// high notes do not alias.
struct Wavetable
{
    static constexpr int size = 2048, levels = 20;
    int frames = 0;
    std::vector<float> data;    // [level][frame][size + 1]
    juce::String name;

    static int harmonics (int level) { return juce::jmax (1, (int) (1023.0 * std::pow (2.0, -0.5 * level))); }
    // cyclesPerSample already includes any speed-up from the warp stage
    static int levelFor (double cyclesPerSample)
    {
        const double allowed = 0.5 / juce::jmax (1.0e-9, cyclesPerSample);
        if (allowed >= 1023.0) return 0;
        return juce::jlimit (0, levels - 1, (int) std::ceil (2.0 * std::log2 (1023.0 / juce::jmax (1.0, allowed))));
    }
    const float* level (int l) const { return data.data() + (size_t) l * (size_t) frames * (size + 1); }

    static std::shared_ptr<Wavetable> fromFrames (const std::vector<std::vector<float>>&, juce::String name);
    static std::shared_ptr<Wavetable> fromFile (const juce::File&, juce::String& error);
};

struct Sample
{
    std::vector<float> l, r;
    double rate = 44100;
    double rootHz = 261.6255653;
    juce::String name;
    int length() const { return (int) l.size() - 2; }     // two guard samples for interpolation
    static std::shared_ptr<Sample> fromFile (const juce::File&, juce::String& error);
};

juce::StringArray factoryTableNames();
juce::StringArray factorySampleNames();

struct FactoryContent                     // shared by all plugin instances
{
    FactoryContent();
    std::vector<std::shared_ptr<Wavetable>> tables;
    std::vector<std::shared_ptr<Sample>> samples;
};
}
