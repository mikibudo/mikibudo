#include "PluginProcessor.h"
#include "PluginEditor.h"
#include "Presets.h"
namespace tide
{
Processor::Processor()
    : AudioProcessor (BusesProperties().withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "Tidecaster", createLayout())
{
    for (int i = 0; i < numParams; ++i)
    {
        params[(size_t) i] = apvts.getParameter (defs()[(size_t) i].id);
        raw[(size_t) i] = apvts.getRawParameterValue (defs()[(size_t) i].id);
    }
    for (auto& c : ccMap) c = -1;
    for (auto& c : ccPending) c = -1;
    for (int l = 0; l < numLfos; ++l) lfoTables[(size_t) l].bake (shapes[(size_t) l]);
    if (auto f = dataFolder().getChildFile ("midi-map.txt"); f.existsAsFile()) setMapFromString (f.loadFileAsString());
    startTimerHz (60);
}
juce::File Processor::dataFolder()
{
    auto f = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory);
   #if JUCE_MAC
    f = f.getChildFile ("Application Support");
   #endif
    return f.getChildFile ("Tidecaster");
}
void Processor::prepareToPlay (double sr, int) { engine.prepare (sr); }

void Processor::processBlock (juce::AudioBuffer<float>& buf, juce::MidiBuffer& midi)
{
    juce::ScopedNoDenormals nd;
    const int n = buf.getNumSamples();
    if (n == 0 || buf.getNumChannels() < 2) { buf.clear(); return; }
    if (resetWanted.exchange (false)) engine.reset();
    keyboard.processNextMidiBuffer (midi, 0, n, true);
    for (const auto m : midi)
    {
        const auto msg = m.getMessage(); ++midiCount;
        if (! msg.isController() || msg.getControllerNumber() >= 120) continue;
        const int cc = msg.getControllerNumber(), val = msg.getControllerValue();
        lastCc = cc; lastCcValue = val;
        if (const int t = learnTarget.exchange (-1); t >= 0)
        {
            for (auto& c : ccMap) if (c == t) c = -1;
            ccMap[(size_t) cc] = t; ++version;
        }
        if (ccMap[(size_t) cc] >= 0) ccPending[(size_t) cc] = val;
    }
    if (isNonRealtime() && juce::MessageManager::existsAndIsCurrentThread()) updateControllers();

    for (int i = 0; i < numParams; ++i) block[(size_t) i] = raw[(size_t) i]->load (std::memory_order_relaxed);
    Context c; c.sampleRate = getSampleRate(); c.base = block.data(); double ppq = -1;
    if (auto* ph = getPlayHead()) if (auto pos = ph->getPosition())
    {
        if (auto b = pos->getBpm(); b && *b > 1) c.bpm = *b;
        if (pos->getIsPlaying()) if (auto q = pos->getPpqPosition()) ppq = juce::jmax (0.0, *q);
    }
    for (int o = 0; o < numOscs; ++o) { c.table[(size_t) o] = table (o); c.sample[(size_t) o] = sample (o); }
    for (int l = 0; l < numLfos; ++l) c.lfo[(size_t) l] = &lfoTables[(size_t) l];
    engine.process (c, midi, buf.getWritePointer (0), buf.getWritePointer (1), n, ppq);
    for (int ch = 2; ch < buf.getNumChannels(); ++ch) buf.clear (ch, 0, n);
    midi.clear();

    if (auto* v = engine.newest())
    {
        const bool on = v->active();
        for (int s = 0; s < numSources; ++s) liveSrc[(size_t) s] = on ? v->src[(size_t) s] : 0;
        for (int l = 0; l < numLfos; ++l) livePhase[(size_t) l] = on ? (float) v->lfoPhase[(size_t) l] : -1;
    }
    liveVoices = engine.activeVoices();
    peak = juce::jmax (peak * 0.9f, buf.getMagnitude (0, n));
}

// ------------------------------------------------------------------ controllers
void Processor::timerCallback()
{
    updateControllers();
    const juce::ScopedLock sl (lock); const auto now = juce::Time::getMillisecondCounter();
    std::erase_if (retired, [now] (auto& r) { return now - r.first > 4000; });
}
void Processor::updateControllers()                            // the host sees each move as normal automation
{
    for (int cc = 0; cc < 128; ++cc)
        if (const int v = ccPending[(size_t) cc].exchange (-1); v >= 0)
            if (const int p = ccMap[(size_t) cc]; p >= 0) params[(size_t) p]->setValueNotifyingHost ((float) v / 127.0f);
}
int Processor::ccFor (int p) const { for (int i = 0; i < 128; ++i) if (ccMap[(size_t) i] == p) return i; return -1; }
juce::String Processor::mapToString() const
{
    juce::StringArray a; for (int i = 0; i < 128; ++i) if (const int p = ccMap[(size_t) i]; p >= 0) a.add (juce::String (i) + "=" + defs()[(size_t) p].id);
    return a.joinIntoString (" ");
}
void Processor::setMapFromString (const juce::String& s)
{
    for (auto& c : ccMap) c = -1;
    for (auto& t : juce::StringArray::fromTokens (s, true))
    {
        const int cc = t.upToFirstOccurrenceOf ("=", false, false).getIntValue(); const auto id = t.fromFirstOccurrenceOf ("=", false, false);
        for (int i = 0; i < numParams; ++i) if (defs()[(size_t) i].id == id && cc >= 0 && cc < 120) ccMap[(size_t) cc] = i;
    }
}
void Processor::saveMapAsDefault() const { dataFolder().createDirectory(); dataFolder().getChildFile ("midi-map.txt").replaceWithText (mapToString()); }

// ------------------------------------------------------------------ content
void Processor::set (int i, float plain)
{
    auto* p = params[(size_t) i]; p->beginChangeGesture(); p->setValueNotifyingHost (p->convertTo0to1 (plain)); p->endChangeGesture();
}
void Processor::setShape (int l, const LfoShape& s) { const juce::ScopedLock sl (lock); shapes[(size_t) l] = s; lfoTables[(size_t) l].bake (s); ++version; }
const Wavetable* Processor::table (int o) const
{
    const auto i = (size_t) value (osc (o, oTable));
    if (i < factory->tables.size()) return factory->tables[i].get();
    auto* u = userTableRt[(size_t) o].load(); return u ? u : factory->tables[0].get();
}
const Sample* Processor::sample (int o) const
{
    const auto i = (size_t) value (osc (o, oSample));
    if (i < factory->samples.size()) return factory->samples[i].get();
    auto* u = userSampleRt[(size_t) o].load(); return u ? u : factory->samples[0].get();
}
juce::String Processor::userName (int o, bool t) const
{
    const juce::ScopedLock sl (lock);
    if (t) return userTable[(size_t) o] ? userTable[(size_t) o]->name : juce::String ("User (none loaded)");
    return userSample[(size_t) o] ? userSample[(size_t) o]->name : juce::String ("User (none loaded)");
}
juce::String Processor::loadUserFile (int o, const juce::File& f, bool asTable)
{
    juce::String err; const auto now = juce::Time::getMillisecondCounter(); const auto i = (size_t) o;
    if (asTable)
    {
        auto w = Wavetable::fromFile (f, err); if (! w) return err;
        const juce::ScopedLock sl (lock); userTableRt[i] = w.get(); if (userTable[i]) retired.push_back ({ now, userTable[i] }); userTable[i] = w; tablePath[i] = f.getFullPathName();
    }
    else
    {
        auto s = Sample::fromFile (f, err); if (! s) return err;
        const juce::ScopedLock sl (lock); userSampleRt[i] = s.get(); if (userSample[i]) retired.push_back ({ now, userSample[i] }); userSample[i] = s; samplePath[i] = f.getFullPathName();
    }
    ++version; return {};
}
int Processor::assign (int source, int p, float amount)
{
    const int choice = targetChoiceFor (p); if (choice == 0) return -1;
    int freeSlot = -1;
    for (int s = numSlots; --s >= 0;)
    {
        const int so = (int) value (slot (s, sSrc)), ds = (int) value (slot (s, sDst));
        if (so == source && ds == choice) return s;            // already connected
        if (so == 0 && ds == 0) freeSlot = s;
    }
    if (freeSlot < 0) return -1;
    set (slot (freeSlot, sBi), 0); set (slot (freeSlot, sAmt), amount); set (slot (freeSlot, sDst), (float) choice); set (slot (freeSlot, sSrc), (float) source);
    return freeSlot;
}

// ------------------------------------------------------------------ state and presets
juce::ValueTree Processor::makeState (bool withMidi)
{
    auto t = apvts.copyState(); const juce::ScopedLock sl (lock);
    for (int l = 0; l < numLfos; ++l) t.setProperty ("lfoShape" + juce::String (l + 1), shapes[(size_t) l].toString(), nullptr);
    for (int m = 0; m < numMacros; ++m) t.setProperty ("macroName" + juce::String (m + 1), macroNames[m], nullptr);
    for (int o = 0; o < numOscs; ++o) { t.setProperty ("table" + juce::String (o), tablePath[(size_t) o], nullptr); t.setProperty ("sample" + juce::String (o), samplePath[(size_t) o], nullptr); }
    t.setProperty ("preset", currentPreset, nullptr);
    if (withMidi) t.setProperty ("midiMap", mapToString(), nullptr); else t.removeProperty ("midiMap", nullptr);
    return t;
}
void Processor::applyState (juce::ValueTree t, bool withMidi)
{
    apvts.replaceState (t);
    for (int l = 0; l < numLfos; ++l) setShape (l, LfoShape::fromString (t["lfoShape" + juce::String (l + 1)].toString()));
    for (int o = 0; o < numOscs; ++o)
        for (bool isTable : { true, false })
            if (const juce::String path = t[(isTable ? "table" : "sample") + juce::String (o)].toString(); juce::File::isAbsolutePath (path)) loadUserFile (o, juce::File (path), isTable);
    if (withMidi && t.hasProperty ("midiMap")) setMapFromString (t["midiMap"].toString());
    const juce::ScopedLock sl (lock);
    for (int m = 0; m < numMacros; ++m) macroNames.set (m, t["macroName" + juce::String (m + 1)].toString());
    currentPreset = t["preset"].toString(); ++version;
}
void Processor::getStateInformation (juce::MemoryBlock& mb) { if (auto x = makeState (true).createXml()) copyXmlToBinary (*x, mb); }
void Processor::setStateInformation (const void* d, int n)
{
    if (auto x = getXmlFromBinary (d, n)) if (x->hasTagName (apvts.state.getType())) applyState (juce::ValueTree::fromXml (*x), true);
}

std::vector<PresetInfo> Processor::presets() const
{
    std::vector<PresetInfo> v; int i = 0;
    for (auto& p : factoryPresets) v.push_back ({ p.category, p.name, i++, {} });
    auto files = dataFolder().getChildFile ("Presets").findChildFiles (juce::File::findFiles, false, "*.tide"); files.sort();
    for (auto& f : files) v.push_back ({ "My presets", f.getFileNameWithoutExtension(), -1, f });
    return v;
}
void Processor::loadPreset (const PresetInfo& info)
{
    if (info.factory < 0)
    {
        if (auto x = juce::parseXML (info.file)) if (x->hasTagName (apvts.state.getType())) { applyState (juce::ValueTree::fromXml (*x), false); const juce::ScopedLock sl (lock); currentPreset = info.name; }
        resetWanted = true; return;
    }
    auto& p = factoryPresets[info.factory];
    std::array<float, (size_t) numParams> v; for (int i = 0; i < numParams; ++i) v[(size_t) i] = defs()[(size_t) i].def;
    v[pMaster] = value (pMaster);                              // keep the player's volume
    for (auto& t : juce::StringArray::fromTokens (p.settings, true))
    {
        const auto id = t.upToFirstOccurrenceOf ("=", false, false); bool ok = false;
        for (int i = 0; i < numParams; ++i) if (defs()[(size_t) i].id == id) { v[(size_t) i] = t.fromFirstOccurrenceOf ("=", false, false).getFloatValue(); ok = true; }
        jassert (ok || t.isEmpty()); juce::ignoreUnused (ok);
    }
    int s = 0;
    for (auto& t : juce::StringArray::fromTokens (p.mods, ";", ""))
    {
        if (t.isEmpty()) continue;
        const int src = sourceNames().indexOf (t.upToFirstOccurrenceOf (">", false, false)), dst = defs()[(size_t) slot (0, sDst)].choices.indexOf (t.fromFirstOccurrenceOf (">", false, false).upToFirstOccurrenceOf (":", false, false));
        jassert (src > 0 && dst > 0);
        v[(size_t) slot (s, sSrc)] = (float) src; v[(size_t) slot (s, sDst)] = (float) dst;
        v[(size_t) slot (s, sAmt)] = t.fromFirstOccurrenceOf (":", false, false).getFloatValue(); v[(size_t) slot (s, sBi)] = t.endsWith ("~") ? 1.0f : 0.0f; ++s;
    }
    for (int i = 0; i < numParams; ++i) params[(size_t) i]->setValueNotifyingHost (params[(size_t) i]->convertTo0to1 (v[(size_t) i]));
    auto lf = juce::StringArray::fromTokens (p.lfos, "|", "");
    for (int l = 0; l < numLfos; ++l) setShape (l, LfoShape::fromString (lf[l]));
    auto mn = juce::StringArray::fromTokens (p.macros, ",", "");
    const juce::ScopedLock sl (lock);
    for (int m = 0; m < numMacros; ++m) macroNames.set (m, mn[m]);
    currentPreset = p.name; resetWanted = true; ++version;
}
juce::String Processor::savePreset (const juce::String& name)
{
    const auto legal = juce::File::createLegalFileName (name.trim()); if (legal.isEmpty()) return "Type a name first.";
    { const juce::ScopedLock sl (lock); currentPreset = legal; }
    auto dir = dataFolder().getChildFile ("Presets"); dir.createDirectory();
    auto x = makeState (false).createXml(); ++version;
    return x && x->writeTo (dir.getChildFile (legal + ".tide")) ? juce::String() : "Could not write to " + dir.getFullPathName();
}
juce::AudioProcessorEditor* Processor::createEditor() { return new Editor (*this); }
}
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new tide::Processor(); }
