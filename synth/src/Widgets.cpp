#include "Widgets.h"
#include <BinaryData.h>
#include <complex>
#include <map>
namespace tide
{
using namespace juce;
Font font (float h, bool bold)
{
    static const Typeface::Ptr m = Typeface::createSystemTypefaceFor (BinaryData::BarlowSemiCondensedMedium_ttf, BinaryData::BarlowSemiCondensedMedium_ttfSize),
                               b = Typeface::createSystemTypefaceFor (BinaryData::BarlowSemiCondensedSemiBold_ttf, BinaryData::BarlowSemiCondensedSemiBold_ttfSize);
    return Font (FontOptions (bold ? b : m).withHeight (h));
}
Look::Look()
{
    setColour (PopupMenu::backgroundColourId, col::panel); setColour (PopupMenu::textColourId, col::text); setColour (PopupMenu::headerTextColourId, col::dim);
    setColour (PopupMenu::highlightedBackgroundColourId, col::line); setColour (PopupMenu::highlightedTextColourId, Colours::white);
    setColour (AlertWindow::backgroundColourId, col::panel); setColour (AlertWindow::textColourId, col::text); setColour (AlertWindow::outlineColourId, col::line);
    setColour (TextEditor::backgroundColourId, col::well); setColour (TextEditor::textColourId, col::text); setColour (TextEditor::outlineColourId, col::line); setColour (TextEditor::focusedOutlineColourId, col::aqua);
    setColour (TextButton::buttonColourId, col::line); setColour (TextButton::textColourOffId, col::text); setColour (TextButton::textColourOnId, col::ink); setColour (TextButton::buttonOnColourId, col::text);
    setColour (TooltipWindow::backgroundColourId, col::text); setColour (TooltipWindow::textColourId, col::ink); setColour (TooltipWindow::outlineColourId, col::text);
}
Typeface::Ptr Look::getTypefaceForFont (const Font& f)
{
    if (f.getTypefaceName() == Font::getDefaultSansSerifFontName()) return font (12, f.isBold()).getTypefacePtr();
    return LookAndFeel_V4::getTypefaceForFont (f);
}
void Look::drawButtonBackground (Graphics& g, Button& b, const Colour&, bool over, bool down)
{
    auto c = b.getToggleState() ? col::text : col::line; if (over && ! b.getToggleState()) c = c.brighter (down ? 0.3f : 0.15f);
    g.setColour (c); g.fillRoundedRectangle (b.getLocalBounds().toFloat().reduced (0.5f), 5);
}

// ------------------------------------------------------------------ Control
Control::Control (Processor& p, int i, Colour c) : proc (p), idx (i), colour (c), attach (*p.param (i), [this] (float v) { plain = v; repaint(); })
{
    label = def().name; setTitle (def().name); setTooltip (def().name); attach.sendInitialUpdate();
}
void Control::tick()
{
    std::vector<Link> n; float off = 0; const int choice = targetChoiceFor (idx);
    if (choice > 0)
        for (int s = 0; s < numSlots; ++s)
            if ((int) proc.value (slot (s, sDst)) == choice)
                if (const int so = (int) proc.value (slot (s, sSrc)); so > 0)
                {
                    n.push_back ({ s, proc.value (slot (s, sAmt)), proc.value (slot (s, sBi)) > 0.5f, so });
                    const float x = proc.liveSrc[(size_t) so]; off += (n.back().bi ? 2 * x - 1 : x) * n.back().amt;
                }
    const float l = ! n.empty() && proc.liveVoices > 0 ? jlimit (0.0f, 1.0f, norm() + off) : -1; const bool lit = proc.learning() == idx; const int c = proc.ccFor (idx);
    if (n != links || std::abs (l - live) > 0.002f || lit != learnLit || c != cc) { links = std::move (n); live = l; learnLit = lit; cc = c; repaint(); }
}
bool Control::isInterestedInDragSource (const SourceDetails& d) { return def().mod && d.description.toString().startsWith ("src:"); }
void Control::itemDropped (const SourceDetails& d)
{
    hot = false; const int s = d.description.toString().fromFirstOccurrenceOf (":", false, false).getIntValue();
    if (proc.assign (s, idx, 0.25f) < 0) AlertWindow::showMessageBoxAsync (MessageBoxIconType::NoIcon, "All 16 modulation slots are in use", "Clear one on the Matrix page, then try again.");
    repaint();
}
void Control::paintLearn (Graphics& g)
{
    if (learnLit || hot) { g.setColour (learnLit ? col::rose : col::text); g.drawRoundedRectangle (getLocalBounds().toFloat().reduced (1), 5, 1.5f); }
    else if (cc >= 0) { g.setColour (col::rose); g.fillEllipse ((float) getWidth() - 8, 2, 5, 5); }
}
void Control::menu()
{
    PopupMenu m; m.addSectionHeader (def().name + (def().kind == Kind::Float ? ":  " + formatValue (idx, plain) : String()));
    m.addItem (1, learnLit ? "Cancel MIDI Learn" : "MIDI Learn");
    if (cc >= 0) m.addItem (2, "Forget CC " + String (cc));
    m.addItem (3, "Reset to default");
    if (def().kind == Kind::Float || def().kind == Kind::Int) m.addItem (4, "Type a value...");
    if (def().mod)
    {
        PopupMenu s; for (int i = 1; i < numSources; ++i) s.addItem (100 + i, sourceNames()[i]); m.addSeparator(); m.addSubMenu ("Modulate with", s);
        for (auto& l : links)
        {
            PopupMenu q; q.addItem (200 + l.slot, "Remove"); q.addItem (300 + l.slot, "Bipolar", true, l.bi); q.addSeparator();
            for (int a : { 100, 75, 50, 25, 10, 5, -5, -10, -25, -50, -75, -100 }) q.addItem (10000 + l.slot * 1000 + a + 200, String (a) + " %");
            m.addSubMenu (sourceNames()[l.src] + "  " + String (roundToInt (l.amt * 100)) + " %", q);
        }
    }
    m.showMenuAsync (PopupMenu::Options().withTargetComponent (this).withParentComponent (getTopLevelComponent()), [sp = SafePointer<Control> (this)] (int r) {
        if (! sp || r == 0) return; auto& p = sp->proc; const int i = sp->idx;
        if (r == 1) p.learn (p.learning() == i ? -1 : i);
        else if (r == 2) p.forgetCc (sp->cc);
        else if (r == 3) sp->setPlain (sp->def().def);
        else if (r == 4)
        {
            const bool pc = sp->def().unit == "%"; auto* w = new AlertWindow (sp->def().name, pc ? "Percent" : sp->def().unit, MessageBoxIconType::NoIcon, sp->getTopLevelComponent());
            w->addTextEditor ("v", String (sp->plain * (pc ? 100 : 1), 2)); w->addButton ("Set", 1, KeyPress (KeyPress::returnKey)); w->addButton ("Cancel", 0, KeyPress (KeyPress::escapeKey));
            w->enterModalState (true, ModalCallbackFunction::create ([sp, w, pc] (int ok) { if (ok && sp) sp->setPlain (jlimit (sp->def().range.start, sp->def().range.end, w->getTextEditorContents ("v").getFloatValue() / (pc ? 100.0f : 1.0f))); }), true);
        }
        else if (r < 200) p.assign (r - 100, i, 0.25f);
        else if (r < 300) { p.set (slot (r - 200, sSrc), 0); p.set (slot (r - 200, sDst), 0); }
        else if (r < 400) p.set (slot (r - 300, sBi), p.value (slot (r - 300, sBi)) > 0.5f ? 0.0f : 1.0f);
        else { const int k = r - 10000; p.set (slot (k / 1000, sAmt), (float) (k % 1000 - 200) / 100); }
    });
}

// ------------------------------------------------------------------ Knob
static Path arc (Point<float> c, float r, float a, float b) { const float s = -2.4f, w = 4.8f; Path p; p.addCentredArc (c.x, c.y, r, r, 0, s + w * a, s + w * b, true); return p; }
void Knob::paint (Graphics& g)
{
    auto b = getLocalBounds().toFloat(); auto lab = b.removeFromBottom (17); const float r = jmin (b.getWidth(), b.getHeight()) / 2 - 6; const auto c = b.getCentre().translated (0, 1);
    const float v = norm(); const bool centred = std::abs (def().range.start + def().range.end) < 0.01f; const float zero = centred ? 0.5f : 0.0f;
    const bool over = isMouseOver() || dragging;
    g.setColour (col::well); g.strokePath (arc (c, r, 0, 1), PathStrokeType (4, PathStrokeType::curved, PathStrokeType::rounded));
    if (std::abs (v - zero) > 0.004f) { g.setColour (colour); g.strokePath (arc (c, r, jmin (v, zero), jmax (v, zero)), PathStrokeType (4, PathStrokeType::curved, PathStrokeType::rounded)); }
    g.setColour (over ? col::line.brighter (0.2f) : col::line); g.fillEllipse (Rectangle<float> (r * 1.42f, r * 1.42f).withCentre (c));
    const float ang = -2.4f + 4.8f * v; const Point<float> dir (std::sin (ang), -std::cos (ang)); g.setColour (col::text); g.drawLine ({ c + dir * r * 0.28f, c + dir * r * 0.62f }, 2.4f);
    float ring = r + 3.6f;
    for (size_t i = 0; i < links.size() && i < 2; ++i, ring += 2.6f)
    {
        auto& l = links[i]; const float lo = jlimit (0.0f, 1.0f, v + (l.bi ? -std::abs (l.amt) : jmin (0.0f, l.amt))), hi = jlimit (0.0f, 1.0f, v + (l.bi ? std::abs (l.amt) : jmax (0.0f, l.amt)));
        g.setColour (col::source (l.src)); g.strokePath (arc (c, ring, lo, hi), PathStrokeType (1.8f));
    }
    if (live >= 0) { const float a = -2.4f + 4.8f * live; g.setColour (col::text); g.fillEllipse (Rectangle<float> (5, 5).withCentre (c + Point<float> (std::sin (a), -std::cos (a)) * r)); }
    g.setColour (over ? col::text : col::dim); g.setFont (font (13.5f)); String t = label;
    if (over && ! amount) t = formatValue (idx, plain); else if (amount && ! links.empty()) t = sourceNames()[links.back().src] + " " + String (roundToInt (links.back().amt * 100)) + "%";
    g.drawFittedText (t, lab.toNearestInt(), Justification::centred, 1, 0.75f);
    paintLearn (g);
}
void Knob::mouseDown (const MouseEvent& e)
{
    if (e.mods.isPopupMenu()) { menu(); return; }
    amount = e.mods.isAltDown() && ! links.empty(); lastY = e.position.y; acc = amount ? links.back().amt : norm(); dragging = true; if (! amount) attach.beginGesture(); repaint();
}
void Knob::mouseDrag (const MouseEvent& e)
{
    if (! dragging) return; const float d = (lastY - e.position.y) / (e.mods.isShiftDown() ? 1400.0f : 190.0f); lastY = e.position.y;
    if (amount) { if (links.empty()) return; acc = jlimit (-1.0f, 1.0f, acc + d * 1.5f); proc.set (slot (links.back().slot, sAmt), acc); return; }
    acc = jlimit (0.0f, 1.0f, acc + d); attach.setValueAsPartOfGesture (proc.param (idx)->convertFrom0to1 (acc));
}
void Knob::mouseUp (const MouseEvent&) { if (dragging && ! amount) attach.endGesture(); dragging = amount = false; repaint(); }
void Knob::mouseDoubleClick (const MouseEvent& e) { if (! e.mods.isPopupMenu()) setPlain (def().def); }
void Knob::mouseWheelMove (const MouseEvent&, const MouseWheelDetails& w)
{
    if (dragging) return; const float d = (w.isReversed ? -1.0f : 1.0f) * w.deltaY;
    if (def().kind == Kind::Int) { acc += d * 3; if (std::abs (acc) < 0.5f) return; setPlain (jlimit (def().range.start, def().range.end, plain + (acc > 0 ? 1.0f : -1.0f))); acc = 0; }
    else setPlain (proc.param (idx)->convertFrom0to1 (jlimit (0.0f, 1.0f, norm() + d * 0.15f)));
}

// ------------------------------------------------------------------ Choice, Switch, Bar, SourceTag
void Choice::paint (Graphics& g)
{
    auto b = getLocalBounds().toFloat().reduced (0.5f); g.setColour (col::well); g.fillRoundedRectangle (b, 4); g.setColour (isMouseOver() ? col::dim : col::line); g.drawRoundedRectangle (b, 4, 1);
    String t = textFor ? textFor() : String(); if (t.isEmpty()) t = def().choices[roundToInt (plain)];
    g.setColour (plain < 0.5f && t == "None" ? col::dim : col::text); g.setFont (font (14.5f)); g.drawFittedText (t, getLocalBounds().reduced (8, 0).withTrimmedRight (10), Justification::centredLeft, 1, 0.8f);
    Path p; const float x = b.getRight() - 11, y = b.getCentreY(); p.startNewSubPath (x - 3.5f, y - 2); p.lineTo (x, y + 2); p.lineTo (x + 3.5f, y - 2); g.setColour (colour); g.strokePath (p, PathStrokeType (1.6f)); paintLearn (g);
}
void Choice::mouseDown (const MouseEvent& e)
{
    if (e.mods.isPopupMenu()) { menu(); return; }
    PopupMenu m; const int cur = roundToInt (plain);
    if (! grouped) for (int i = 0; i < def().choices.size(); ++i) m.addItem (i + 1, def().choices[i], true, i == cur);
    else
    {
        m.addItem (1, "None", true, cur == 0); std::vector<std::pair<String, PopupMenu>> groups;
        for (int i = 1; i < def().choices.size(); ++i)
        {
            const auto n = def().choices[i]; auto w = StringArray::fromTokens (n, " ", ""); String grp = w[0], rest = n;
            if (w[0] == "Osc" || w[0] == "Filter" || w[0] == "Env" || w[0] == "LFO") { grp = w[0] + " " + w[1]; w.removeRange (0, 2); rest = w.joinIntoString (" "); } else if (w.size() > 1) { w.remove (0); rest = w.joinIntoString (" "); }
            if (groups.empty() || groups.back().first != grp) groups.push_back ({ grp, {} }); groups.back().second.addItem (i + 1, rest, true, i == cur);
        }
        for (auto& [n, s] : groups) { if (s.getNumItems() == 1) { PopupMenu::MenuItemIterator it (s); it.next(); m.addItem (it.getItem().itemID, n + (it.getItem().text == n ? "" : " " + it.getItem().text), true, it.getItem().isTicked); } else m.addSubMenu (n, s); }
    }
    m.showMenuAsync (PopupMenu::Options().withTargetComponent (this).withParentComponent (getTopLevelComponent()).withMinimumWidth (getWidth()), [sp = SafePointer<Choice> (this)] (int r) { if (sp && r > 0) sp->setPlain ((float) (r - 1)); });
}
void Switch::paint (Graphics& g)
{
    const bool on = plain > 0.5f; const float y = (float) getHeight() / 2; g.setColour (on ? colour : col::well); g.fillEllipse (3, y - 5.5f, 11, 11); g.setColour (on ? colour : col::dim); g.drawEllipse (3, y - 5.5f, 11, 11, 1.4f);
    g.setColour (on ? col::text : col::dim); g.setFont (font (15, true)); g.drawFittedText (label, getLocalBounds().withTrimmedLeft (20), Justification::centredLeft, 1, 0.8f); paintLearn (g);
}
void Switch::mouseDown (const MouseEvent& e) { if (e.mods.isPopupMenu()) menu(); else setPlain (plain > 0.5f ? 0.0f : 1.0f); }
void Bar::paint (Graphics& g)
{
    auto b = getLocalBounds().toFloat().reduced (0.5f); g.setColour (col::well); g.fillRoundedRectangle (b, 4); const float m = b.getCentreX(), w = plain * (b.getWidth() / 2 - 2);
    g.setColour (colour.withAlpha (0.75f)); g.fillRect (Rectangle<float> (jmin (m, m + w), b.getY() + 3, std::abs (w), b.getHeight() - 6)); g.setColour (col::dim); g.drawVerticalLine ((int) m, b.getY() + 2, b.getBottom() - 2);
    g.setColour (col::text); g.setFont (font (14)); g.drawText (String (roundToInt (plain * 100)) + " %", b.reduced (6, 0), Justification::centredRight); paintLearn (g);
}
void Bar::mouseDown (const MouseEvent& e) { if (e.mods.isPopupMenu()) { menu(); return; } startV = plain; dragging = true; attach.beginGesture(); }
void Bar::mouseDrag (const MouseEvent& e) { if (dragging) attach.setValueAsPartOfGesture (jlimit (-1.0f, 1.0f, startV + (float) e.getDistanceFromDragStartX() / ((float) getWidth() * (e.mods.isShiftDown() ? 4.0f : 0.5f)))); }
void Bar::mouseUp (const MouseEvent&) { if (dragging) attach.endGesture(); dragging = false; }

void SourceTag::paint (Graphics& g)
{
    auto b = getLocalBounds().toFloat().reduced (1); const auto c = col::source (src); g.setColour (selected ? c : c.withAlpha (isMouseOver() ? 0.3f : 0.16f)); g.fillRoundedRectangle (b, 4);
    g.setColour (selected ? col::ink : c); g.setFont (font (14, true)); g.drawFittedText (text, getLocalBounds(), Justification::centred, 1, 0.8f);
    if (lit > 0.01f) { g.setColour (selected ? col::ink : c); g.fillRect (b.removeFromBottom (2.5f).reduced (4, 0).withWidth ((b.getWidth() - 8) * jlimit (0.0f, 1.0f, lit))); }
}
void SourceTag::mouseDrag (const MouseEvent& e)
{
    if (e.getDistanceFromDragStart() > 4) if (auto* d = DragAndDropContainer::findParentDragContainerFor (this); d && ! d->isDragAndDropActive()) d->startDragging ("src:" + String (src), this);
}
void SourceTag::mouseUp (const MouseEvent& e) { if (! e.mouseWasDraggedSinceMouseDown() && onClick) onClick(); }
void SourceTag::tick() { const float v = proc.liveSrc[(size_t) src]; if (std::abs (v - lit) > 0.01f) { lit = v; repaint(); } }

// ------------------------------------------------------------------ displays
static void well (Graphics& g, Component& c) { g.setColour (col::well); g.fillRoundedRectangle (c.getLocalBounds().toFloat(), 6); }
static float liveValue (Processor& p, int idx)
{
    float off = 0; const int ch = targetChoiceFor (idx);
    if (p.liveVoices > 0) for (int s = 0; s < numSlots; ++s) if (const int so = (int) p.value (slot (s, sSrc)); so > 0 && (int) p.value (slot (s, sDst)) == ch) { const float x = p.liveSrc[(size_t) so]; off += (p.value (slot (s, sBi)) > 0.5f ? 2 * x - 1 : x) * p.value (slot (s, sAmt)); }
    return p.param (idx)->convertFrom0to1 (jlimit (0.0f, 1.0f, p.param (idx)->getValue() + off));
}
void TableView::tick()
{
    String s; for (int q : { oOn, oEngine, oTable, oSample }) s << proc.value (osc (o, q)) << " "; s << String (liveValue (proc, osc (o, oPos)), 3) << proc.version.load();
    if (s != stamp) { stamp = s; repaint(); }
}
void TableView::paint (Graphics& g)
{
    well (g, *this); const float on = proc.value (osc (o, oOn)) > 0.5f ? 1.0f : 0.35f, pos = liveValue (proc, osc (o, oPos)); auto a = getLocalBounds().toFloat().reduced (12, 9); const auto c = col::osc (o);
    if ((int) proc.value (osc (o, oEngine)) == 0)
    {
        auto* t = proc.table (o); const int show = jmin (18, t->frames), cur = roundToInt (pos * (float) (t->frames - 1)); const float dx = 34, dy = a.getHeight() * 0.42f, h = a.getHeight() * 0.27f, w = a.getWidth() - dx;
        auto draw = [&] (int f, Colour cc, float th) {
            const float z = t->frames > 1 ? (float) f / (float) (t->frames - 1) : 0.5f, x0 = a.getX() + z * dx, y0 = a.getBottom() - h - z * dy; const float* d = t->level (4) + f * (Wavetable::size + 1); Path p;
            for (int i = 0; i <= 160; ++i) { const float x = x0 + w * (float) i / 160, y = y0 - d[i * Wavetable::size / 160] * h; if (i) p.lineTo (x, y); else p.startNewSubPath (x, y); }
            g.setColour (cc); g.strokePath (p, PathStrokeType (th)); };
        for (int k = show; --k >= 0;) { const int f = show > 1 ? k * (t->frames - 1) / (show - 1) : 0; draw (f, c.withAlpha (0.2f * on), 1); }
        draw (cur, c.withMultipliedAlpha (on), 2);
    }
    else
    {
        auto* s = proc.sample (o); const int n = s->length(), w = (int) a.getWidth(); g.setColour (c.withAlpha (0.65f * on));
        for (int x = 0; x < w; x += 3) { const int i0 = (int) ((int64) n * x / w), i1 = (int) ((int64) n * jmin (w, x + 3) / w), st = jmax (1, (i1 - i0) / 60); float pk = 0; for (int i = i0; i < i1; i += st) pk = jmax (pk, std::abs (s->l[(size_t) i])); const float hh = jmax (1.0f, pk * a.getHeight()); g.fillRoundedRectangle (a.getX() + (float) x, a.getCentreY() - hh / 2, 2, hh, 1); }
        g.setColour (col::text.withAlpha (on)); g.fillRect (a.getX() + pos * a.getWidth(), a.getY(), 1.6f, a.getHeight());
    }
}
void TableView::filesDropped (const StringArray& f, int, int) { load (File (f[0])); }
void TableView::load (const File& f)
{
    const bool table = (int) proc.value (osc (o, oEngine)) == 0; const auto err = proc.loadUserFile (o, f, table);
    if (err.isNotEmpty()) { AlertWindow::showMessageBoxAsync (MessageBoxIconType::NoIcon, "Could not load the file", err); return; }
    const int p = osc (o, table ? oTable : oSample); proc.set (p, defs()[(size_t) p].range.end);
}
void TableView::open()
{
    chooser = std::make_unique<FileChooser> ("Choose a sound file", File(), "*.wav;*.aif;*.aiff;*.flac;*.ogg;*.mp3");
    chooser->launchAsync (FileBrowserComponent::openMode | FileBrowserComponent::canSelectFiles, [sp = SafePointer<TableView> (this)] (const FileChooser& c) { if (sp && c.getResult().existsAsFile()) sp->load (c.getResult()); });
}

void FilterView::tick() { String s; for (int q = 0; q < fCount; ++q) s << String (liveValue (proc, flt (f, q)), 3) << " "; if (s != stamp) { stamp = s; repaint(); } }
void FilterView::paint (Graphics& g)
{
    well (g, *this); const auto a = getLocalBounds().toFloat().reduced (4, 6); const bool on = proc.value (flt (f, fOn)) > 0.5f; const int type = (int) proc.value (flt (f, fType)); const float cut = liveValue (proc, flt (f, fCut)), res = liveValue (proc, flt (f, fRes)), mix = liveValue (proc, flt (f, fMix));
    g.setColour (col::line.withAlpha (0.6f)); for (float hz : { 100.0f, 1000.0f, 10000.0f }) g.drawVerticalLine ((int) (a.getX() + a.getWidth() * std::log (hz / 20) / std::log (1000.0f)), a.getY(), a.getBottom());
    using C = std::complex<float>; Path p;
    for (int i = 0; i <= 220; ++i)
    {
        const float hz = 20 * std::pow (1000.0f, (float) i / 220); const C s (0, hz / cut); C h;
        if (type == 7) { const float fb = res * 0.97f; const C z = std::polar (1.0f, -MathConstants<float>::twoPi * hz / cut); h = (1.0f + z) * 0.5f / (1.0f - fb * z) * (1 - 0.6f * fb); }
        else if (type == 8)
        {
            static const float fm[5][3] { { 730, 1090, 2440 }, { 530, 1840, 2480 }, { 270, 2290, 3010 }, { 570, 840, 2410 }, { 300, 870, 2240 } }; const float x = jlimit (0.0f, 3.999f, std::log (cut / 60.0f) / std::log (200.0f) * 4), k = 0.25f - res * 0.21f; const int v = (int) x;
            for (int b = 0; b < 3; ++b) { const C q (0, hz / (fm[v][b] + (x - (float) v) * (fm[v + 1][b] - fm[v][b]))); h += q * k / (1.0f + k * q + q * q) * 1.4f; }
        }
        else
        {
            const bool two = type == 1 || type == 3 || type == 5; const int sh = type == 6 ? 3 : type / 2;
            auto st = [&] (float k) { const C d = 1.0f + k * s + s * s; return sh == 0 ? 1.0f / d : sh == 1 ? s * s / d : sh == 2 ? k * s / d : (1.0f + s * s) / d; };
            h = st (1.414f - res * 1.374f) * (two ? st (1.6f - 0.4f * res) : C (1)); if (sh < 2) h /= 1 + res * 0.5f;
        }
        h = 1.0f + mix * (h - 1.0f); const float dB = jlimit (-42.0f, 24.0f, 20 * std::log10 (std::abs (h) + 1.0e-5f)), y = jmap (dB, 24.0f, -42.0f, a.getY(), a.getBottom()), x = a.getX() + a.getWidth() * (float) i / 220; if (i) p.lineTo (x, y); else p.startNewSubPath (x, y);
    }
    const auto c = (on ? col::aqua : col::dim).withAlpha (on ? 1.0f : 0.5f); Path fill (p); fill.lineTo (a.getRight(), a.getBottom()); fill.lineTo (a.getX(), a.getBottom()); fill.closeSubPath(); g.setColour (c.withMultipliedAlpha (0.14f)); g.fillPath (fill); g.setColour (c); g.strokePath (p, PathStrokeType (2));
}
void FilterView::mouseDown (const MouseEvent&) { c0 = proc.param (flt (f, fCut))->getValue(); r0 = proc.param (flt (f, fRes))->getValue(); for (int q : { fCut, fRes }) proc.param (flt (f, q))->beginChangeGesture(); }
void FilterView::mouseDrag (const MouseEvent& e)
{
    proc.param (flt (f, fCut))->setValueNotifyingHost (jlimit (0.0f, 1.0f, c0 + (float) e.getDistanceFromDragStartX() / (float) getWidth())); proc.param (flt (f, fRes))->setValueNotifyingHost (jlimit (0.0f, 1.0f, r0 - (float) e.getDistanceFromDragStartY() / 120));
}
void FilterView::mouseUp (const MouseEvent&) { for (int q : { fCut, fRes }) proc.param (flt (f, q))->endChangeGesture(); }

std::array<Point<float>, 5> EnvView::points() const
{
    auto a = getLocalBounds().toFloat().reduced (9); auto n = [&] (int q) { return proc.param (env (e, q))->getValue(); }; const float u = a.getWidth() / 4.2f, s = a.getBottom() - n (eS) * a.getHeight(); float x = a.getX(); std::array<Point<float>, 5> p;
    x += n (eA) * u; p[0] = { x, a.getY() }; x += n (eH) * u; p[1] = { x, a.getY() }; x += n (eD) * u; p[2] = { x, s }; x += u * 0.3f; p[3] = { x, s }; x += n (eR) * u; p[4] = { x, a.getBottom() }; return p;
}
void EnvView::tick() { String s (e); for (int q = 0; q < eCount; ++q) s << " " << String (proc.value (env (e, q)), 3); s << String (proc.liveSrc[(size_t) (srcEnv1 + e)], 2); if (s != stamp) { stamp = s; repaint(); } }
void EnvView::paint (Graphics& g)
{
    well (g, *this); auto a = getLocalBounds().toFloat().reduced (9); const auto p = points(); Path q; q.startNewSubPath (a.getBottomLeft()); q.lineTo (p[0]); q.lineTo (p[1]);
    auto curve = [&] (Point<float> f, Point<float> t) { for (int i = 1; i <= 24; ++i) { const float x = (float) i / 24; q.lineTo (f.x + (t.x - f.x) * x, f.y + (t.y - f.y) * Envelope::curve (x)); } };
    curve (p[1], p[2]); q.lineTo (p[3]); curve (p[3], p[4]); Path fill (q); fill.closeSubPath(); g.setColour (col::sand.withAlpha (0.14f)); g.fillPath (fill); g.setColour (col::sand); g.strokePath (q, PathStrokeType (2, PathStrokeType::curved));
    const float lv = proc.liveSrc[(size_t) (srcEnv1 + e)]; if (lv > 0.005f) { g.setColour (col::text.withAlpha (0.45f)); g.drawHorizontalLine ((int) (a.getBottom() - lv * a.getHeight()), a.getX(), a.getRight()); }
    for (int i : { 0, 1, 2, 4 }) { g.setColour (col::well); g.fillEllipse (Rectangle<float> (10, 10).withCentre (p[(size_t) i])); g.setColour (col::text); g.drawEllipse (Rectangle<float> (8, 8).withCentre (p[(size_t) i]), 1.7f); }
}
static std::vector<int> envGrabs (int g, int e) { return g == 0 ? std::vector<int> { env (e, eA) } : g == 1 ? std::vector<int> { env (e, eH) } : g == 2 ? std::vector<int> { env (e, eD), env (e, eS) } : std::vector<int> { env (e, eR) }; }
void EnvView::mouseDown (const MouseEvent& m) { const auto p = points(); float best = 26; grab = -1; for (int i : { 0, 1, 2, 4 }) if (const float d = p[(size_t) i].getDistanceFrom (m.position); d <= best) { best = d; grab = i; } if (grab >= 0) for (int q : envGrabs (grab, e)) proc.param (q)->beginChangeGesture(); }
void EnvView::mouseDrag (const MouseEvent& m)
{
    if (grab < 0) return; auto a = getLocalBounds().toFloat().reduced (9); const float u = a.getWidth() / 4.2f; const auto p = points(); const float left = grab == 0 ? a.getX() : p[(size_t) (grab - 1)].x; const auto q = envGrabs (grab, e);
    proc.param (q[0])->setValueNotifyingHost (jlimit (0.0f, 1.0f, (m.position.x - left) / u)); if (grab == 2) proc.param (q[1])->setValueNotifyingHost (jlimit (0.0f, 1.0f, (a.getBottom() - m.position.y) / a.getHeight())); repaint();
}
void EnvView::mouseUp (const MouseEvent&) { if (grab >= 0) for (int q : envGrabs (grab, e)) proc.param (q)->endChangeGesture(); grab = -1; }

int LfoView::hit (Point<float> m, const LfoShape& s) const { int b = -1; float d = 11; for (size_t i = 0; i < s.pts.size(); ++i) if (const float q = at (s.pts[i]).getDistanceFrom (m); q < d) { d = q; b = (int) i; } return b; }
void LfoView::tick() { const float p = proc.livePhase[(size_t) l]; const int v = proc.version; if (std::abs (p - phase) > 0.002f || v != seen || l != seenL) { phase = p; seen = v; seenL = l; repaint(); } }
void LfoView::paint (Graphics& g)
{
    well (g, *this); const auto a = area(); const auto s = proc.shape (l); g.setColour (col::line.withAlpha (0.6f));
    for (int i = 0; i <= 8; ++i) g.drawVerticalLine ((int) (a.getX() + a.getWidth() * (float) i / 8), a.getY(), a.getBottom()); for (int i = 0; i <= 4; ++i) g.drawHorizontalLine ((int) (a.getY() + a.getHeight() * (float) i / 4), a.getX(), a.getRight());
    Path p; p.startNewSubPath (at (s.pts[0])); for (size_t i = 0; i + 1 < s.pts.size(); ++i) for (int k = 1; k <= 24; ++k) { const float t = (float) k / 24; p.lineTo (at ({ s.pts[i].x + (s.pts[i + 1].x - s.pts[i].x) * t, s.pts[i].y + (s.pts[i + 1].y - s.pts[i].y) * LfoShape::bend (t, s.pts[i].curve), 0 })); }
    Path f (p); f.lineTo (a.getBottomRight()); f.lineTo (a.getBottomLeft()); f.closeSubPath(); g.setColour (col::aqua.withAlpha (0.14f)); g.fillPath (f); g.setColour (col::aqua); g.strokePath (p, PathStrokeType (2));
    for (auto& q : s.pts) { g.setColour (col::well); g.fillEllipse (Rectangle<float> (9, 9).withCentre (at (q))); g.setColour (col::text); g.drawEllipse (Rectangle<float> (7, 7).withCentre (at (q)), 1.6f); }
    if (phase >= 0) { g.setColour (col::text); g.fillEllipse (Rectangle<float> (8, 8).withCentre (at ({ phase, s.eval (phase), 0 }))); }
}
void LfoView::mouseDown (const MouseEvent& e)
{
    auto s = proc.shape (l); grab = hit (e.position, s); bend = -1; if (grab >= 0) return; const auto a = area(); const float x = (e.position.x - a.getX()) / a.getWidth();
    for (size_t i = 0; i + 1 < s.pts.size(); ++i) if (x >= s.pts[i].x && x < s.pts[i + 1].x) { bend = (int) i; bend0 = s.pts[i].curve; }
}
void LfoView::mouseDrag (const MouseEvent& e)
{
    auto s = proc.shape (l); const auto a = area();
    if (grab >= 0 && grab < (int) s.pts.size())
    {
        auto& p = s.pts[(size_t) grab]; float x = (e.position.x - a.getX()) / a.getWidth(), y = (a.getBottom() - e.position.y) / a.getHeight(); if (! e.mods.isShiftDown()) { x = std::round (x * 16) / 16; y = std::round (y * 16) / 16; }
        p.y = jlimit (0.0f, 1.0f, y); if (grab > 0 && grab < (int) s.pts.size() - 1) p.x = jlimit (s.pts[(size_t) grab - 1].x, s.pts[(size_t) grab + 1].x, x);
    }
    else if (bend >= 0 && bend + 1 < (int) s.pts.size()) { const float dir = s.pts[(size_t) bend + 1].y >= s.pts[(size_t) bend].y ? 1.0f : -1.0f; s.pts[(size_t) bend].curve = jlimit (-8.0f, 8.0f, bend0 + dir * (float) e.getDistanceFromDragStartY() * 0.06f); }
    proc.setShape (l, s);
}
void LfoView::mouseDoubleClick (const MouseEvent& e)
{
    auto s = proc.shape (l); const int h = hit (e.position, s); const auto a = area();
    if (h > 0 && h < (int) s.pts.size() - 1) s.pts.erase (s.pts.begin() + h);
    else if (h < 0 && s.pts.size() < 48) { const float x = jlimit (0.0f, 1.0f, (e.position.x - a.getX()) / a.getWidth()); size_t i = 1; while (i < s.pts.size() - 1 && s.pts[i].x < x) ++i; s.pts.insert (s.pts.begin() + (long) i, { x, jlimit (0.0f, 1.0f, (a.getBottom() - e.position.y) / a.getHeight()), 0 }); }
    grab = bend = -1; proc.setShape (l, s);
}
}
