#pragma once
#include "Engine.h"
#include <map>
namespace tide
{
struct PresetInfo { juce::String category, name; int factory = -1; juce::File file; };

class Processor : public juce::AudioProcessor, private juce::Timer
{
public:
    Processor();
    ~Processor() override { stopTimer(); }
    void prepareToPlay (double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout& l) const override { return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo(); }
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    void reset() override { resetWanted = true; }
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Tidecaster"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 5; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override;
    void setStateInformation (const void*, int) override;

    juce::AudioProcessorValueTreeState apvts;
    juce::RangedAudioParameter* param (int i) const { return params[(size_t) i]; }
    float value (int i) const { return raw[(size_t) i]->load(); }
    void set (int i, float plain);                             // message thread

    // --- MIDI controller
    void learn (int paramIndex) { learnTarget = paramIndex; }  // -1 cancels
    int learning() const { return learnTarget; }
    int ccFor (int paramIndex) const;
    int paramForCc (int cc) const { return ccMap[(size_t) cc]; }
    void forgetCc (int cc) { ccMap[(size_t) cc] = -1; }
    void saveMapAsDefault() const;
    std::atomic<int> lastCc { -1 }, lastCcValue { 0 }, midiCount { 0 };
    juce::MidiKeyboardState keyboard;

    // --- sound content
    LfoShape shape (int l) const { const juce::ScopedLock sl (lock); return shapes[(size_t) l]; }
    void setShape (int l, const LfoShape&);
    const Wavetable* table (int osc) const; const Sample* sample (int osc) const;
    juce::String loadUserFile (int osc, const juce::File&, bool asTable);     // returns an error or an empty string
    juce::String userName (int osc, bool isTable) const;
    juce::String macroName (int m) const { const juce::ScopedLock sl (lock); return macroNames[m]; }
    void setMacroName (int m, juce::String n) { const juce::ScopedLock sl (lock); macroNames.set (m, n); ++version; }

    // --- presets
    std::vector<PresetInfo> presets() const;
    void loadPreset (const PresetInfo&);
    juce::String savePreset (const juce::String& name);
    juce::String presetName() const { const juce::ScopedLock sl (lock); return currentPreset; }
    static juce::File dataFolder();

    // --- live view for the editor
    std::array<std::atomic<float>, numSources> liveSrc {};
    std::array<std::atomic<float>, numLfos> livePhase {};
    std::atomic<int> liveVoices { 0 }, version { 0 };
    std::atomic<float> peak { 0 };

    // slot helpers used by drag and drop
    int assign (int source, int paramIndex, float amount);     // returns slot, or -1 when all 16 are taken
private:
    void timerCallback() override;
    void updateControllers();
    juce::ValueTree makeState (bool withMidi); void applyState (juce::ValueTree, bool withMidi);
    void setMapFromString (const juce::String&); juce::String mapToString() const;
    juce::SharedResourcePointer<FactoryContent> factory;
    std::array<juce::RangedAudioParameter*, (size_t) numParams> params {};
    std::array<std::atomic<float>*, (size_t) numParams> raw {};
    std::array<float, (size_t) numParams> block {};
    Engine engine; std::atomic<bool> resetWanted { false };
    std::array<LfoTable, numLfos> lfoTables; std::array<LfoShape, numLfos> shapes;
    juce::CriticalSection lock;                                // never taken on the audio thread
    juce::StringArray macroNames { "", "", "", "" }; juce::String currentPreset { "Clean Slate" };
    std::array<std::shared_ptr<Wavetable>, numOscs> userTable; std::array<std::shared_ptr<Sample>, numOscs> userSample;
    std::array<std::atomic<const Wavetable*>, numOscs> userTableRt {}; std::array<std::atomic<const Sample*>, numOscs> userSampleRt {};
    std::array<juce::String, numOscs> tablePath, samplePath;
    std::vector<std::pair<juce::uint32, std::shared_ptr<void>>> retired;   // freed once the audio thread has moved on
    std::atomic<int> learnTarget { -1 };
    std::array<std::atomic<int>, 128> ccMap, ccPending;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (Processor)
};
}
