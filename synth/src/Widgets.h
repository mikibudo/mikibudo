#pragma once
#include "PluginProcessor.h"
#include <juce_audio_utils/juce_audio_utils.h>
namespace tide
{
namespace col
{
    const juce::Colour ink { 0xff0f1a20 }, panel { 0xff18272f }, well { 0xff0b1418 }, line { 0xff2b404a }, text { 0xffece5d3 }, dim { 0xff93a4a6 },
        coral { 0xffff7f5c }, kelp { 0xff9bd166 }, lilac { 0xffb9a3ff }, sand { 0xfff2c14e }, aqua { 0xff4fd0c7 }, rose { 0xfff58ab0 };
    inline juce::Colour osc (int i) { return i == 0 ? coral : i == 1 ? kelp : lilac; }
    inline juce::Colour source (int s) { return s < srcLfo1 ? sand : s < srcMacro1 ? aqua : s < srcVelocity ? rose : dim; }
}
juce::Font font (float h, bool bold = false);

class Look : public juce::LookAndFeel_V4
{
public:
    Look();
    juce::Typeface::Ptr getTypefaceForFont (const juce::Font&) override;
    juce::Font getPopupMenuFont() override { return font (16); }
    juce::Font getTextButtonFont (juce::TextButton&, int) override { return font (15, true); }
    juce::Font getAlertWindowMessageFont() override { return font (16); }
    juce::Font getAlertWindowTitleFont() override { return font (19, true); }
    void drawButtonBackground (juce::Graphics&, juce::Button&, const juce::Colour&, bool over, bool down) override;
};

// Base for everything bound to one parameter: right-click menu, MIDI learn, modulation.
class Control : public juce::Component, public juce::DragAndDropTarget, public juce::SettableTooltipClient
{
public:
    Control (Processor&, int index, juce::Colour);
    void setLabel (juce::String s) { label = s; repaint(); }
    int index() const { return idx; }
    virtual void tick();                                       // called by the editor at 30 Hz
    bool isInterestedInDragSource (const SourceDetails&) override;
    void itemDragEnter (const SourceDetails&) override { hot = true; repaint(); }
    void itemDragExit (const SourceDetails&) override  { hot = false; repaint(); }
    void itemDropped (const SourceDetails&) override;
protected:
    void menu(); void setPlain (float v) { attach.setValueAsCompleteGesture (v); }
    void paintLearn (juce::Graphics&);
    const Def& def() const { return defs()[(size_t) idx]; }
    float norm() const { return proc.param (idx)->getValue(); }
    Processor& proc; int idx; juce::Colour colour; juce::String label; float plain = 0; bool hot = false, learnLit = false;
    struct Link { int slot; float amt; bool bi; int src; bool operator== (const Link&) const = default; };
    std::vector<Link> links; float live = -1; int cc = -1;
    juce::ParameterAttachment attach;
};
class Knob : public Control
{
public:
    using Control::Control;
    void paint (juce::Graphics&) override;
    void mouseDown (const juce::MouseEvent&) override; void mouseDrag (const juce::MouseEvent&) override; void mouseUp (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override; void mouseWheelMove (const juce::MouseEvent&, const juce::MouseWheelDetails&) override;
    void mouseEnter (const juce::MouseEvent&) override { repaint(); } void mouseExit (const juce::MouseEvent&) override { repaint(); }
private:
    float lastY = 0, acc = 0; bool dragging = false, amount = false;
};
class Choice : public Control
{
public:
    using Control::Control;
    std::function<juce::String()> textFor; bool grouped = false;
    void paint (juce::Graphics&) override; void mouseDown (const juce::MouseEvent&) override;
};
class Switch : public Control
{
public:
    using Control::Control;
    void paint (juce::Graphics&) override; void mouseDown (const juce::MouseEvent&) override;
};
class Bar : public Control                                     // horizontal amount, used in the matrix
{
public:
    using Control::Control;
    void paint (juce::Graphics&) override; void mouseDown (const juce::MouseEvent&) override; void mouseDrag (const juce::MouseEvent&) override; void mouseUp (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override { setPlain (0); }
private: float startV = 0; bool dragging = false;
};
class SourceTag : public juce::Component, public juce::SettableTooltipClient     // drag this onto a knob
{
public:
    SourceTag (Processor& p, int s, juce::String t) : proc (p), src (s), text (t) { setMouseCursor (juce::MouseCursor::DraggingHandCursor); setTooltip ("Drag onto a knob to modulate it"); }
    std::function<void()> onClick; bool selected = false;
    void paint (juce::Graphics&) override; void mouseDrag (const juce::MouseEvent&) override; void mouseUp (const juce::MouseEvent&) override;
    void tick();
private: Processor& proc; int src; juce::String text; float lit = 0;
};

class TableView : public juce::Component, public juce::FileDragAndDropTarget
{
public:
    TableView (Processor& p, int o) : proc (p), o (o) {}
    void paint (juce::Graphics&) override; void tick();
    bool isInterestedInFileDrag (const juce::StringArray& f) override { return f.size() == 1 && juce::File (f[0]).hasFileExtension ("wav;aif;aiff;flac;ogg;mp3"); }
    void filesDropped (const juce::StringArray&, int, int) override;
    void open (); void load (const juce::File&);
private: Processor& proc; int o; juce::String stamp; std::unique_ptr<juce::FileChooser> chooser;
};
class FilterView : public juce::Component
{
public:
    FilterView (Processor& p, int f) : proc (p), f (f) { setMouseCursor (juce::MouseCursor::CrosshairCursor); }
    void paint (juce::Graphics&) override; void tick(); void mouseDown (const juce::MouseEvent&) override; void mouseDrag (const juce::MouseEvent&) override; void mouseUp (const juce::MouseEvent&) override;
private: Processor& proc; int f; juce::String stamp; float c0 = 0, r0 = 0;
};
class EnvView : public juce::Component
{
public:
    EnvView (Processor& p) : proc (p) {}
    int e = 0; void paint (juce::Graphics&) override; void tick(); void mouseDown (const juce::MouseEvent&) override; void mouseDrag (const juce::MouseEvent&) override; void mouseUp (const juce::MouseEvent&) override;
private: std::array<juce::Point<float>, 5> points() const; Processor& proc; juce::String stamp; int grab = -1;
};
class LfoView : public juce::Component
{
public:
    LfoView (Processor& p) : proc (p) {}
    int l = 0; void paint (juce::Graphics&) override; void tick();
    void mouseDown (const juce::MouseEvent&) override; void mouseDrag (const juce::MouseEvent&) override; void mouseUp (const juce::MouseEvent&) override { grab = bend = -1; } void mouseDoubleClick (const juce::MouseEvent&) override;
private:
    juce::Rectangle<float> area() const { return getLocalBounds().toFloat().reduced (7); }
    juce::Point<float> at (const LfoPoint& p) const { auto a = area(); return { a.getX() + p.x * a.getWidth(), a.getBottom() - p.y * a.getHeight() }; }
    int hit (juce::Point<float>, const LfoShape&) const;
    Processor& proc; int grab = -1, bend = -1; float bend0 = 0, phase = -1; int seen = -1, seenL = -1;
};
}
