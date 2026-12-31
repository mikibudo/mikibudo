#include "PluginEditor.h"
namespace tide
{
using namespace juce;
using RI = Rectangle<int>;
void Page::paint (Graphics& g)
{
    for (auto& p : panels) { g.setColour (col::panel); g.fillRoundedRectangle (p.toFloat(), 9); }
    for (auto& t : texts) { g.setColour (t.c); g.setFont (font (t.size, t.bold)); g.drawFittedText (t.s, t.r, Justification::centredLeft, 2, 0.85f); }
}

// ------------------------------------------------------------------ Synth page: 1200 x 540
SynthPage::SynthPage (Processor& p) : Page (p), envView (p), lfoView (p)
{
    constexpr int wt = 1, sm = 2, gr = 4, all = 7;
    for (int o = 0; o < numOscs; ++o)
    {
        const auto c = col::osc (o); const int x = 12 + o * 330, kw = 51, kh = 62; panel ({ x, 0, 322, 278 }); auto& v = oscCtl[(size_t) o];
        add<Switch> (osc (o, oOn), c, "Osc " + String::charToString ((juce_wchar) ('A' + o)), { x + 8, 7, 74, 24 });
        add<Choice> (osc (o, oEngine), c, "", { x + 86, 7, 110, 24 }); add<Choice> (osc (o, oRoute), c, "", { x + 202, 7, 110, 24 });
        auto* t = tables.add (new TableView (p, o)); t->setBounds (x + 10, 38, 302, 72); addAndMakeVisible (t);
        auto* tb = add<Choice> (osc (o, oTable), c, "", { x + 10, 115, 142, 24 }); tb->textFor = [&p, o] { return (size_t) p.value (osc (o, oTable)) + 1 == (size_t) defs()[(size_t) osc (o, oTable)].choices.size() ? p.userName (o, true) : String(); };
        auto* sb = add<Choice> (osc (o, oSample), c, "", { x + 10, 115, 142, 24 }); sb->textFor = [&p, o] { return (size_t) p.value (osc (o, oSample)) + 1 == (size_t) defs()[(size_t) osc (o, oSample)].choices.size() ? p.userName (o, false) : String(); };
        auto* ld = loads.add (new TextButton ("Load")); ld->setBounds (x + 157, 115, 50, 24); ld->onClick = [t] { t->open(); }; ld->setTooltip ("Load your own sound file. You can also drop one on the display."); addAndMakeVisible (ld);
        v.push_back ({ wt, tb }); v.push_back ({ sm | gr, sb });
        v.push_back ({ wt, add<Choice> (osc (o, oWarpMode), c, "", { x + 212, 115, 100, 24 }) }); v.push_back ({ sm, add<Switch> (osc (o, oLoop), c, "Loop", { x + 218, 115, 90, 24 }) });
        auto k = [&] (int mask, int q, const char* l, int cx, int cy) { v.push_back ({ mask, add<Knob> (osc (o, q), c, l, { x + 8 + cx * kw, 146 + cy * (kh + 2), kw, kh }) }); };
        k (all, oOct, "Octave", 0, 0); k (all, oSemi, "Semi", 1, 0); k (all, oFine, "Fine", 2, 0); k (wt, oPhase, "Phase", 3, 0); k (wt | sm, oRandPhase, "Random", 4, 0); k (all, oPan, "Pan", 5, 0);
        k (gr, oGrainSize, "Size", 3, 0); k (gr, oGrainRate, "Rate", 4, 0);
        k (wt, oPos, "Position", 0, 1); k (sm | gr, oPos, "Start", 0, 1); k (wt, oWarp, "Warp", 1, 1); k (wt | sm, oUnison, "Unison", 2, 1); k (gr, oSpray, "Spray", 1, 1); k (gr, oScan, "Scan", 2, 1);
        k (all, oDetune, "Detune", 3, 1); k (all, oWidth, "Width", 4, 1); k (all, oLevel, "Level", 5, 1);
    }
    panel ({ 1002, 0, 186, 135 }); panel ({ 1002, 143, 186, 135 });
    add<Switch> (pSubOn, col::text, "Sub", { 1010, 7, 60, 24 }); add<Choice> (pSubRoute, col::text, "", { 1078, 7, 102, 24 }); add<Choice> (pSubShape, col::text, "", { 1010, 38, 170, 24 }); add<Knob> (pSubOct, col::text, "Octave", { 1020, 67, 70, 64 }); add<Knob> (pSubLevel, col::text, "Level", { 1100, 67, 70, 64 });
    add<Switch> (pNoiseOn, col::text, "Noise", { 1010, 150, 64, 24 }); add<Choice> (pNoiseRoute, col::text, "", { 1078, 150, 102, 24 }); add<Choice> (pNoiseType, col::text, "", { 1010, 181, 170, 24 }); add<Knob> (pNoiseLevel, col::text, "Level", { 1060, 210, 70, 64 });

    const int y = 286, h = 250; panel ({ 12, y, 492, h }); panel ({ 512, y, 304, h }); panel ({ 824, y, 364, h });
    for (int f = 0; f < numFilters; ++f)
    {
        const int x = 20 + f * 242; add<Switch> (flt (f, fOn), col::aqua, "Filter " + String (f + 1), { x, y + 7, 86, 24 }); add<Choice> (flt (f, fType), col::aqua, "", { x + 92, y + 7, 142, 24 });
        auto* v = filters.add (new FilterView (p, f)); v->setBounds (x, y + 38, 234, 74); addAndMakeVisible (v);
        add<Knob> (flt (f, fCut), col::aqua, "Cutoff", { x, y + 117, 78, 64 }); add<Knob> (flt (f, fRes), col::aqua, "Resonance", { x + 78, y + 117, 78, 64 }); add<Knob> (flt (f, fDrive), col::aqua, "Drive", { x + 156, y + 117, 78, 64 });
        add<Knob> (flt (f, fKey), col::aqua, "Key track", { x, y + 183, 78, 62 }); add<Knob> (flt (f, fMix), col::aqua, "Mix", { x + 78, y + 183, 78, 62 });
    }
    add<Switch> (pFltSerial, col::aqua, "1 into 2", { 176, y + 200, 82, 24 });

    for (int e = 0; e < numEnvs; ++e)
    {
        auto* t = tags.add (new SourceTag (p, srcEnv1 + e, "Env " + String (e + 1))); t->setBounds (520 + e * 73, y + 7, 69, 24); t->onClick = [this, e] { showEnv (e); }; addAndMakeVisible (t);
        static const char* n[] { "Attack", "Hold", "Decay", "Sustain", "Release" }; for (int q = 0; q < eCount; ++q) envCtl[(size_t) e].push_back (add<Knob> (env (e, q), col::sand, n[q], { 518 + q * 58, y + 180, 58, 64 }));
    }
    envView.setBounds (520, y + 38, 288, 136); addAndMakeVisible (envView);
    for (int l = 0; l < numLfos; ++l)
    {
        auto* t = tags.add (new SourceTag (p, srcLfo1 + l, "LFO " + String (l + 1))); t->setBounds (832 + l * 68, y + 7, 64, 24); t->onClick = [this, l] { showLfo (l); }; addAndMakeVisible (t); auto& v = lfoCtl[(size_t) l];
        v = { add<Switch> (lfo (l, lSync), col::aqua, "Sync", { 834, y + 200, 62, 24 }), add<Knob> (lfo (l, lRate), col::aqua, "Rate", { 900, y + 180, 70, 64 }), add<Choice> (lfo (l, lDiv), col::aqua, "", { 900, y + 200, 76, 24 }), add<Choice> (lfo (l, lMode), col::aqua, "", { 986, y + 200, 112, 24 }), add<Knob> (lfo (l, lRise), col::aqua, "Rise", { 1112, y + 180, 64, 64 }) };
    }
    lfoView.setBounds (832, y + 38, 348, 136); addAndMakeVisible (lfoView); shapesBtn.setBounds (1108, y + 7, 72, 24); addAndMakeVisible (shapesBtn);
    shapesBtn.onClick = [this] {
        static const std::pair<const char*, const char*> s[] { { "Triangle", "0,0,0;0.5,1,0;1,0,0" }, { "Smooth", "0,0,3;0.25,0.5,-3;0.5,1,3;0.75,0.5,-3;1,0,0" }, { "Saw down", "0,1,0;1,0,0" }, { "Saw up", "0,0,0;1,1,0" }, { "Square", "0,1,0;0.5,1,0;0.5,0,0;1,0,0" }, { "Pluck", "0,1,-5;1,0,0" }, { "Sidechain", "0,0,-3;0.6,1,0;1,1,0" },
            { "Double hit", "0,1,-3;0.25,0,0;0.25,1,-4;1,0,0" }, { "Stairs", "0,0,0;0.25,0,0;0.25,0.33,0;0.5,0.33,0;0.5,0.67,0;0.75,0.67,0;0.75,1,0;1,1,0" }, { "Gate 3-3-2", "0,1,0;0.25,1,0;0.25,0,0;0.375,0,0;0.375,1,0;0.625,1,0;0.625,0,0;0.75,0,0;0.75,1,0;0.9375,1,0;0.9375,0,0;1,0,0" } };
        PopupMenu m; int i = 1; for (auto& q : s) m.addItem (i++, q.first);
        m.showMenuAsync (PopupMenu::Options().withTargetComponent (shapesBtn).withParentComponent (getTopLevelComponent()), [sp = SafePointer<SynthPage> (this)] (int r) { if (sp && r > 0) sp->proc.setShape (sp->lfoSel, LfoShape::fromString (s[r - 1].second)); }); };
    showEnv (0); showLfo (0); for (int o = 0; o < numOscs; ++o) showEngine (o);
}
void SynthPage::showEngine (int o) { const int e = (int) proc.value (osc (o, oEngine)); if (e == engine[(size_t) o]) return; engine[(size_t) o] = e; for (auto& [m, c] : oscCtl[(size_t) o]) c->setVisible ((m >> e) & 1); }
void SynthPage::showEnv (int e) { envSel = envView.e = e; for (int i = 0; i < numEnvs; ++i) { for (auto* c : envCtl[(size_t) i]) c->setVisible (i == e); tags[i]->selected = i == e; tags[i]->repaint(); } }
void SynthPage::showLfo (int l) { lfoSel = lfoView.l = l; for (int i = 0; i < numLfos; ++i) { for (auto* c : lfoCtl[(size_t) i]) c->setVisible (i == l); tags[numEnvs + i]->selected = i == l; tags[numEnvs + i]->repaint(); } }
void SynthPage::tick()
{
    for (int o = 0; o < numOscs; ++o) showEngine (o);
    const bool sync = proc.value (lfo (lfoSel, lSync)) > 0.5f; lfoCtl[(size_t) lfoSel][1]->setVisible (! sync); lfoCtl[(size_t) lfoSel][2]->setVisible (sync);
    Page::tick(); for (auto* t : tables) t->tick(); for (auto* f : filters) f->tick(); envView.tick(); lfoView.tick(); for (auto* t : tags) t->tick();
}

// ------------------------------------------------------------------ Effects page
FxPage::FxPage (Processor& p) : Page (p)
{
    using KV = std::vector<std::pair<int, const char*>>;
    auto unit = [this] (RI r, int on, const char* name, Colour c, KV knobs, int cols) {
        panel (r); add<Switch> (on, c, name, { r.getX() + 10, r.getY() + 8, 120, 26 }); const int w = (r.getWidth() - 20) / cols, rows = ((int) knobs.size() + cols - 1) / cols, h = (r.getHeight() - 48) / rows; int i = 0;
        for (auto& [q, l] : knobs) { if (q >= 0) add<Knob> (q, c, l, RI (w, h).reduced (2, 0).withHeight (jmin (h, 96)).withPosition (r.getX() + 12 + (i % cols) * w, r.getY() + 42 + (i / cols) * h + jmax (0, h - 96) / 2)); ++i; } };
    const int h = 264, y2 = 272;
    unit ({ 12, 0, 288, h }, pDistOn, "Distortion", col::coral, { { pDistDrive, "Drive" }, { pDistTone, "Tone" }, { pDistMix, "Mix" } }, 3); add<Choice> (pDistType, col::coral, "", { 180, 9, 110, 24 });
    unit ({ 308, 0, 288, h }, pChorOn, "Chorus", col::aqua, { { pChorRate, "Rate" }, { pChorDepth, "Depth" }, { pChorMix, "Mix" } }, 3);
    unit ({ 604, 0, 288, h }, pPhasOn, "Phaser", col::lilac, { { pPhasRate, "Rate" }, { pPhasDepth, "Depth" }, { pPhasFb, "Feedback" }, { pPhasMix, "Mix" } }, 2);
    unit ({ 900, 0, 288, h }, pEqOn, "EQ", col::sand, { { pEqLow, "Low" }, { pEqMid, "Mid" }, { pEqMidF, "Mid freq" }, { pEqHigh, "High" } }, 2);
    unit ({ 12, y2, 288, h }, pCompOn, "Squash", col::rose, { { pCompAmt, "Amount" }, { pCompTime, "Time" }, { pCompGain, "Gain" } }, 3); text ("Three-band compressor", { 24, y2 + 226, 260, 24 }, 14);
    unit ({ 308, y2, 436, h }, pDelOn, "Delay", col::kelp, { { -1, "" }, { pDelFb, "Feedback" }, { pDelTone, "Tone" }, { pDelMix, "Mix" } }, 4);
    add<Switch> (pDelSync, col::kelp, "Sync", { 470, y2 + 9, 70, 24 }); add<Switch> (pDelPing, col::kelp, "Ping-pong", { 560, y2 + 9, 110, 24 });
    delTime = add<Knob> (pDelTime, col::kelp, "Time", { 322, y2 + 102, 100, 96 }); delDiv = add<Choice> (pDelDiv, col::kelp, "", { 326, y2 + 132, 92, 26 });
    unit ({ 752, y2, 436, h }, pRevOn, "Reverb", col::aqua, { { pRevSize, "Size" }, { pRevDecay, "Decay" }, { pRevDamp, "Damping" }, { pRevPre, "Pre-delay" }, { pRevMix, "Mix" } }, 5);
}
void FxPage::tick() { const bool s = proc.value (pDelSync) > 0.5f; delTime->setVisible (! s); delDiv->setVisible (s); Page::tick(); }

// ------------------------------------------------------------------ Matrix page
MatrixPage::MatrixPage (Processor& p) : Page (p)
{
    for (int c = 0; c < 2; ++c) { const int x = 12 + c * 592; panel ({ x, 0, 584, 536 }); int cx = x + 46; for (auto& [t, w] : { std::pair<const char*, int> { "Source", 122 }, { "Amount", 142 }, { "Target", 176 }, { "Bipolar", 60 } }) { text (t, { cx, 8, w, 24 }, 15, col::dim, true); cx += w; } }
    for (int s = 0; s < numSlots; ++s)
    {
        const int x = 12 + (s / 8) * 592, y = 38 + (s % 8) * 61; text (String (s + 1), { x + 16, y + 14, 26, 28 }, 16, col::dim, true);
        add<Choice> (slot (s, sSrc), col::sand, "", { x + 46, y + 14, 114, 28 }); add<Bar> (slot (s, sAmt), col::aqua, "", { x + 168, y + 14, 134, 28 }); add<Choice> (slot (s, sDst), col::coral, "", { x + 310, y + 14, 168, 28 })->grouped = true; add<Switch> (slot (s, sBi), col::aqua, "", { x + 498, y + 14, 24, 28 });
        auto* b = clears.add (new TextButton ("Clear")); b->setBounds (x + 528, y + 14, 46, 28); b->onClick = [this, s] { for (int q = 0; q < sCount; ++q) proc.set (slot (s, q), 0); }; addAndMakeVisible (b);
    }
}

// ------------------------------------------------------------------ MIDI page
MidiPage::MidiPage (Processor& p) : Page (p)
{
    panel ({ 12, 0, 400, 536 }); panel ({ 420, 0, 768, 536 });
    text ("Your controller", { 30, 14, 360, 28 }, 21, col::text, true);
    text ("To map a control", { 30, 150, 360, 24 }, 17, col::text, true);
    int y = 176; for (auto* s : { "1.  Right-click any knob, menu or switch.", "2.  Choose MIDI Learn. The control gets a pink outline.", "3.  Move a knob or fader on your controller.", "The map is saved with your Live set." }) { text (s, { 30, y, 364, 26 }, 16); y += 27; }
    text ("Always connected", { 30, 308, 360, 24 }, 17, col::text, true);
    y = 334; for (auto* s : { "Keys, velocity and aftertouch", "Pitch bend", "Mod wheel (CC 1), used by most presets", "Sustain pedal (CC 64)" }) { text (s, { 30, y, 364, 26 }, 16); y += 27; }
    text ("Mapped controls", { 438, 14, 400, 28 }, 21, col::text, true);
    save.setBounds (30, 480, 230, 32); addAndMakeVisible (save); save.onClick = [this] { proc.saveMapAsDefault(); save.setButtonText ("Saved"); };
}
void MidiPage::tick()
{
    std::vector<Row> n; for (int c = 0; c < 128; ++c) if (const int q = proc.paramForCc (c); q >= 0) n.push_back ({ c, q });
    if (n != rows)
    {
        rows = n; forget.clear(); save.setButtonText ("Use this map in new projects"); int i = 0;
        for (auto& r : rows) { if (i >= 28) break; auto* b = forget.add (new TextButton ("Forget")); b->setBounds (438 + (i / 14) * 374 + 300, 56 + (i % 14) * 33, 56, 26); b->onClick = [this, cc = r.cc] { proc.forgetCc (cc); }; addAndMakeVisible (b); ++i; }
        repaint();
    }
    String s; s << proc.lastCc.load() << ":" << proc.lastCcValue.load() << ":" << (proc.midiCount > 0 ? 1 : 0); for (auto& r : rows) s << String (proc.value (r.p), 2); if (s != stamp) { stamp = s; repaint(); }
}
void MidiPage::paint (Graphics& g)
{
    Page::paint (g); const int cc = proc.lastCc; g.setColour (col::well); g.fillRoundedRectangle (30, 52, 364, 78, 6); g.setFont (font (17)); g.setColour (proc.midiCount > 0 ? col::text : col::dim);
    if (cc < 0) g.drawFittedText (proc.midiCount > 0 ? "MIDI is arriving. Move a knob to see its number." : "No MIDI yet. Arm this track in Live, then play a key.", { 44, 52, 336, 78 }, Justification::centredLeft, 2);
    else { g.drawText ("Last control:  CC " + String (cc) + "   value " + String (proc.lastCcValue.load()), 44, 60, 336, 30, Justification::centredLeft); g.setColour (col::line); g.fillRoundedRectangle (44, 104, 336, 8, 4); g.setColour (col::rose); g.fillRoundedRectangle (44, 104, 336 * (float) proc.lastCcValue / 127.0f, 8, 4); }
    if (rows.empty()) { g.setColour (col::dim); g.setFont (font (17)); g.drawText ("Nothing mapped yet.", 438, 56, 400, 28, Justification::centredLeft); }
    int i = 0; for (auto& r : rows) { if (i >= 28) break; const int x = 438 + (i / 14) * 374, y = 56 + (i % 14) * 33; g.setFont (font (16, true)); g.setColour (col::rose); g.drawText ("CC " + String (r.cc), x, y, 56, 26, Justification::centredLeft); g.setFont (font (16)); g.setColour (col::text); g.drawFittedText (defs()[(size_t) r.p].name, { x + 58, y, 150, 26 }, Justification::centredLeft, 1); g.setColour (col::dim); g.drawFittedText (formatValue (r.p, proc.value (r.p)), { x + 212, y, 82, 26 }, Justification::centredRight, 1); ++i; }
}

// ------------------------------------------------------------------ Footer: macros, voice, arpeggiator, keyboard (1200 x 196)
Footer::Footer (Processor& p) : Page (p), keys (p.keyboard, MidiKeyboardComponent::horizontalKeyboard)
{
    panel ({ 12, 0, 392, 112 }); panel ({ 412, 0, 376, 112 }); panel ({ 796, 0, 392, 112 });
    for (int m = 0; m < numMacros; ++m)
    {
        auto* t = tags.add (new SourceTag (p, srcMacro1 + m, "Macro " + String (m + 1))); t->setBounds (20 + m * 95, 7, 90, 22); addAndMakeVisible (t); t->setTooltip ("Drag onto a knob to control it. Click to rename.");
        t->onClick = [this, m] {
            auto* w = new AlertWindow ("Name macro " + String (m + 1), "", MessageBoxIconType::NoIcon, getTopLevelComponent()); w->addTextEditor ("n", proc.macroName (m)); w->addButton ("Save", 1, KeyPress (KeyPress::returnKey)); w->addButton ("Cancel", 0, KeyPress (KeyPress::escapeKey));
            w->enterModalState (true, ModalCallbackFunction::create ([sp = SafePointer<Footer> (this), w, m] (int ok) { if (ok && sp) sp->proc.setMacroName (m, w->getTextEditorContents ("n").substring (0, 16)); }), true); };
        macros[(size_t) m] = add<Knob> (pMacro + m, col::rose, "", { 26 + m * 95, 32, 78, 76 });
    }
    int x = 420; for (auto& [s, n] : { std::pair<int, const char*> { srcVelocity, "Velocity" }, { srcNote, "Note" }, { srcModWheel, "Mod wheel" }, { srcPressure, "Aftertouch" }, { srcRandom, "Random" } }) { auto* t = tags.add (new SourceTag (p, s, n)); t->setBounds (x, 7, 70, 22); x += 73; addAndMakeVisible (t); }
    add<Choice> (pVoiceMode, col::text, "", { 422, 54, 82, 26 }); add<Knob> (pGlide, col::text, "Glide", { 510, 38, 66, 68 }); add<Knob> (pBend, col::text, "Bend range", { 578, 38, 66, 68 }); add<Knob> (pVelAmp, col::text, "Velocity", { 646, 38, 66, 68 }); add<Knob> (pTune, col::text, "Pitch", { 714, 38, 66, 68 });
    add<Switch> (pArpOn, col::kelp, "Arpeggiator", { 804, 6, 110, 24 }); add<Choice> (pArpMode, col::kelp, "", { 920, 6, 126, 24 }); add<Choice> (pArpDiv, col::kelp, "", { 1052, 6, 126, 24 });
    add<Knob> (pArpOct, col::kelp, "Octaves", { 830, 38, 80, 68 }); add<Knob> (pArpGate, col::kelp, "Gate", { 952, 38, 80, 68 }); add<Knob> (pArpSwing, col::kelp, "Swing", { 1074, 38, 80, 68 });
    keys.setAvailableRange (24, 108); keys.setKeyWidth (1176.0f / 50); keys.setScrollButtonsVisible (false); keys.setBounds (12, 120, 1176, 68); keys.setOctaveForMiddleC (3); keys.setWantsKeyboardFocus (false);
    keys.setColour (MidiKeyboardComponent::whiteNoteColourId, col::text); keys.setColour (MidiKeyboardComponent::blackNoteColourId, col::ink); keys.setColour (MidiKeyboardComponent::keyDownOverlayColourId, col::coral.withAlpha (0.85f)); keys.setColour (MidiKeyboardComponent::mouseOverKeyOverlayColourId, col::coral.withAlpha (0.25f));
    keys.setColour (MidiKeyboardComponent::keySeparatorLineColourId, col::dim); keys.setColour (MidiKeyboardComponent::shadowColourId, Colours::transparentBlack); keys.setColour (MidiKeyboardComponent::textLabelColourId, col::ink); addAndMakeVisible (keys);
}
void Footer::tick() { Page::tick(); for (auto* t : tags) t->tick(); if (const int v = proc.version; v != seen) { seen = v; for (int m = 0; m < numMacros; ++m) { const auto n = proc.macroName (m); macros[(size_t) m]->setLabel (n.isEmpty() ? "Unnamed" : n); } } }

// ------------------------------------------------------------------ Editor
Editor::Editor (Processor& p) : AudioProcessorEditor (p), proc (p)
{
    LookAndFeel::setDefaultLookAndFeel (&look); setLookAndFeel (&look); addAndMakeVisible (canvas); canvas.setSize (W, H); canvas.setOpaque (true);
    pages.add (new SynthPage (p)); pages.add (new FxPage (p)); pages.add (new MatrixPage (p)); pages.add (new MidiPage (p)); pages.add (new Footer (p));
    for (int i = 0; i < 5; ++i) { pages[i]->setBounds (0, i == 4 ? 604 : 60, W, i == 4 ? 196 : 540); canvas.addChildComponent (pages[i]); } pages[4]->setVisible (true);
    int i = 0; for (auto* n : { "Synth", "Effects", "Matrix", "MIDI" }) { auto* b = tabs.add (new TextButton (n)); b->setBounds (180 + i * 80, 14, 74, 32); b->onClick = [this, i] { showPage (i); }; canvas.addAndMakeVisible (b); ++i; }
    prev.setBounds (520, 14, 30, 32); name.setBounds (554, 14, 270, 32); next.setBounds (828, 14, 30, 32); save.setBounds (864, 14, 60, 32); for (auto* b : { &prev, &name, &next, &save }) canvas.addAndMakeVisible (b);
    prev.setTooltip ("Previous preset"); next.setTooltip ("Next preset"); prev.onClick = [this] { stepPreset (-1); }; next.onClick = [this] { stepPreset (1); }; name.onClick = [this] { presetMenu(); }; save.onClick = [this] { askSave(); };
    master = std::make_unique<Knob> (p, pMaster, col::text); master->setLabel ("Master"); master->setBounds (1126, 2, 64, 56); canvas.addAndMakeVisible (*master);
    showPage (0); timerCallback(); setResizable (true, true); getConstrainer()->setFixedAspectRatio ((double) W / H); setResizeLimits (840, 560, 2400, 1600); setSize (W, H); startTimerHz (30);
}
Editor::~Editor() { stopTimer(); setLookAndFeel (nullptr); LookAndFeel::setDefaultLookAndFeel (nullptr); }
void Editor::resized() { canvas.setTransform (AffineTransform::scale ((float) getWidth() / W)); }
void Editor::showPage (int i) { page = i; for (int k = 0; k < 4; ++k) { pages[k]->setVisible (k == i); tabs[k]->setToggleState (k == i, dontSendNotification); } pages[i]->tick(); }
void Editor::Canvas::paint (Graphics& g)
{
    g.fillAll (col::ink); g.setColour (col::text); g.setFont (font (27, true)); g.drawText ("Tidecaster", 46, 12, 130, 36, Justification::centredLeft);
    for (int k = 0; k < 3; ++k) { Path w; for (int i = 0; i <= 26; ++i) { const float x = 14 + (float) i, y = 23 + (float) k * 7 + 2.4f * std::sin ((float) i * 0.48f + (float) k); if (i) w.lineTo (x, y); else w.startNewSubPath (x, y); } g.setColour (col::osc (k)); g.strokePath (w, PathStrokeType (2.4f, PathStrokeType::curved, PathStrokeType::rounded)); }
    const bool learning = e.proc.learning() >= 0; g.setColour (e.flash > 0 || learning ? col::rose : col::line); g.fillEllipse (938, 25, 10, 10); g.setColour (learning ? col::rose : col::dim); g.setFont (font (14)); g.drawFittedText (e.status, { 954, 12, 128, 36 }, Justification::centredLeft, 2);
    g.setColour (col::well); g.fillRoundedRectangle (1096, 12, 10, 36, 3); const float h = 36 * jlimit (0.0f, 1.0f, (Decibels::gainToDecibels (e.meter, -60.0f) + 60) / 60); g.setColour (e.meter > 0.9f ? col::coral : col::kelp); g.fillRoundedRectangle (1096, 48 - h, 10, h, 3);
}
void Editor::timerCallback()
{
    pages[page]->tick(); pages[4]->tick(); master->tick(); if (name.getButtonText() != proc.presetName()) name.setButtonText (proc.presetName().isEmpty() ? "Untitled" : proc.presetName());
    const int m = proc.midiCount; if (m != midiSeen) { midiSeen = m; flash = 4; } else if (flash > 0) --flash;
    const int l = proc.learning(); status = l >= 0 ? "Move a knob on your controller" : "MIDI in"; meter = jmax (proc.peak.load(), meter * 0.85f); canvas.repaint (930, 0, 190, 60);
}
void Editor::presetMenu()
{
    auto list = proc.presets(); PopupMenu m, sub; String cat; int id = 1;
    for (auto& p : list) { if (p.category != cat) { if (cat.isNotEmpty()) m.addSubMenu (cat, sub); sub = {}; cat = p.category; } sub.addItem (id++, p.name, true, p.name == proc.presetName()); } m.addSubMenu (cat, sub);
    m.showMenuAsync (PopupMenu::Options().withTargetComponent (name).withParentComponent (this), [sp = SafePointer<Editor> (this), list] (int r) { if (sp && r > 0) sp->proc.loadPreset (list[(size_t) r - 1]); });
}
void Editor::stepPreset (int d) { auto l = proc.presets(); const int n = (int) l.size(); int c = 0; for (int i = 0; i < n; ++i) if (l[(size_t) i].name == proc.presetName()) c = i; proc.loadPreset (l[(size_t) ((c + d + n) % n)]); }
void Editor::askSave()
{
    auto* w = new AlertWindow ("Save preset", "Saving with an existing name replaces it.", MessageBoxIconType::NoIcon, this); w->addTextEditor ("n", proc.presetName()); w->addButton ("Save", 1, KeyPress (KeyPress::returnKey)); w->addButton ("Cancel", 0, KeyPress (KeyPress::escapeKey));
    w->enterModalState (true, ModalCallbackFunction::create ([sp = SafePointer<Editor> (this), w] (int ok) { if (! ok || ! sp) return; if (const auto e = sp->proc.savePreset (w->getTextEditorContents ("n")); e.isNotEmpty()) AlertWindow::showMessageBoxAsync (MessageBoxIconType::NoIcon, "Preset not saved", e); }), true);
}
}
