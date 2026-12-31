#pragma once
#include "Widgets.h"
namespace tide
{
// A page is a plain container that remembers its controls, so the editor can refresh and lay them out.
class Page : public juce::Component
{
public:
    Page (Processor& p) : proc (p) { setInterceptsMouseClicks (false, true); }
    template <class T> T* add (int idx, juce::Colour c, juce::String label, juce::Rectangle<int> r) { auto* k = new T (proc, idx, c); k->setLabel (label); k->setBounds (r); addAndMakeVisible (k); controls.add (k); return k; }
    void panel (juce::Rectangle<int> r) { panels.push_back (r); }
    void text (juce::String s, juce::Rectangle<int> r, float size = 15, juce::Colour c = col::dim, bool bold = false) { texts.push_back ({ s, r, size, c, bold }); }
    void paint (juce::Graphics&) override;
    virtual void tick() { for (auto* c : controls) if (c->isVisible()) c->tick(); }
protected:
    struct Text { juce::String s; juce::Rectangle<int> r; float size; juce::Colour c; bool bold; };
    Processor& proc; juce::OwnedArray<Control> controls; std::vector<juce::Rectangle<int>> panels; std::vector<Text> texts;
};
class SynthPage : public Page
{
public:
    SynthPage (Processor&); void tick() override;
private:
    void showEngine (int o); void showEnv (int); void showLfo (int);
    std::array<std::vector<std::pair<int, Control*>>, numOscs> oscCtl;             // (engine bit mask, control)
    juce::OwnedArray<TableView> tables; juce::OwnedArray<FilterView> filters; EnvView envView; LfoView lfoView; juce::OwnedArray<juce::TextButton> loads; juce::TextButton shapesBtn { "Shapes" };
    std::array<std::vector<Control*>, numEnvs> envCtl; std::array<std::vector<Control*>, numLfos> lfoCtl; juce::OwnedArray<SourceTag> tags; std::array<int, numOscs> engine { -1, -1, -1 }; int envSel = 0, lfoSel = 0;
};
class FxPage : public Page { public: FxPage (Processor&); void tick() override; private: Control *delTime = nullptr, *delDiv = nullptr; };
class MatrixPage : public Page { public: MatrixPage (Processor&); private: juce::OwnedArray<juce::TextButton> clears; };
class MidiPage : public Page
{
public:
    MidiPage (Processor&); void paint (juce::Graphics&) override; void tick() override; void resized() override {}
private: struct Row { int cc, p; bool operator== (const Row&) const = default; }; std::vector<Row> rows; juce::OwnedArray<juce::TextButton> forget; juce::TextButton save { "Use this map in new projects" }; juce::String stamp;
};
class Footer : public Page
{
public:
    Footer (Processor&); void tick() override;
private: juce::OwnedArray<SourceTag> tags; std::array<Knob*, numMacros> macros {}; juce::MidiKeyboardComponent keys; int seen = -1;
};
class Editor : public juce::AudioProcessorEditor, public juce::DragAndDropContainer, private juce::Timer
{
public:
    explicit Editor (Processor&); ~Editor() override; void paint (juce::Graphics&) override {} void resized() override; void showPage (int);
private:
    static constexpr int W = 1200, H = 800;
    struct Canvas : juce::Component { Editor& e; Canvas (Editor& x) : e (x) {} void paint (juce::Graphics&) override; };
    void timerCallback() override; void presetMenu(); void stepPreset (int); void askSave();
    Processor& proc; Look look; Canvas canvas { *this }; juce::OwnedArray<Page> pages; juce::OwnedArray<juce::TextButton> tabs; juce::TextButton prev { "<" }, next { ">" }, name, save { "Save" };
    std::unique_ptr<Knob> master; juce::TooltipWindow tips { this, 700 }; int page = 0, midiSeen = 0, flash = 0; float meter = 0; juce::String status;
};
}
