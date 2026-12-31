#include "Engine.h"
namespace tide
{
void Engine::prepare (double s) { sr = s; uint32_t i = 1; for (auto& v : voices) v.prepare (s, i++); fx.prepare (s); reset(); }
void Engine::reset()
{
    allOff (true); fx.reset(); numHeld = 0; pedal = false; pedalled.fill (false); bendV = wheel = press = 0; last = nullptr; lastNote = -1; arpWas = false; arpCount = 0; arpOff = -1; freeP.fill (0);
}
void Engine::allOff (bool hard) { for (auto& v : voices) { if (hard) v.kill(); else v.release(); } }

void Engine::playNote (int note, float vel)
{
    const int mode = (int) base[pVoiceMode]; const float from = base[pGlide] >= 1 ? lastNote : -1; lastNote = (float) note;
    Voice* v = nullptr;
    if (mode != 0)
    {
        v = &voices[0];
        for (int i = 1; i < numVoices; ++i) if (voices[(size_t) i].active() && ! voices[(size_t) i].releasing()) voices[(size_t) i].release();
        v->start (note, vel, v->active() && from >= 0 ? v->currentNote() : from, mode == 2 && v->active() && ! v->releasing());
    }
    else
    {
        for (auto& x : voices) if (x.active() && x.note == note) { v = &x; break; }
        if (! v) for (auto& x : voices) if (! x.active()) { v = &x; break; }
        if (! v) for (auto& x : voices) if (x.releasing() && (! v || x.level() < v->level())) v = &x;
        if (! v) for (auto& x : voices) if (! v || x.age < v->age) v = &x;
        v->start (note, vel, from, false);
    }
    v->age = ++clock; last = v;
}
void Engine::stopNote (int note) { for (auto& v : voices) if (v.note == note && v.held) v.release(); }

void Engine::noteOn (int note, float vel)
{
    int k = 0; for (int i = 0; i < numHeld; ++i) if (held[(size_t) i].note != note) held[(size_t) k++] = held[(size_t) i];
    numHeld = k; if (numHeld < 128) held[(size_t) numHeld++] = { note, vel };
    pedalled[(size_t) note] = false;
    if (base[pArpOn] < 0.5f) playNote (note, vel);
    else if (numHeld == 1) { arpStep = 0; arpNext = arpPos; }            // first key starts the pattern straight away
}
void Engine::noteOff (int note)
{
    if (pedal) { pedalled[(size_t) note] = true; return; }
    const bool top = numHeld > 0 && held[(size_t) numHeld - 1].note == note;
    int k = 0; for (int i = 0; i < numHeld; ++i) if (held[(size_t) i].note != note) held[(size_t) k++] = held[(size_t) i];
    numHeld = k; pedalled[(size_t) note] = false;
    if (base[pArpOn] > 0.5f) return;
    if ((int) base[pVoiceMode] != 0 && numHeld > 0) { if (top) playNote (held[(size_t) numHeld - 1].note, held[(size_t) numHeld - 1].vel); }
    else stopNote (note);
}
void Engine::sustain (bool down) { pedal = down; if (! down) for (int i = 0; i < 128; ++i) if (pedalled[(size_t) i]) noteOff (i); }

void Engine::midi (const juce::MidiMessage& m)
{
    if (m.isNoteOn())            noteOn (m.getNoteNumber(), m.getFloatVelocity());
    else if (m.isNoteOff())      noteOff (m.getNoteNumber());
    else if (m.isPitchWheel())   bendV = (float) (m.getPitchWheelValue() - 8192) / 8192.0f;
    else if (m.isChannelPressure()) press = (float) m.getChannelPressureValue() / 127.0f;
    else if (m.isAftertouch())   { for (auto& v : voices) if (v.note == m.getNoteNumber()) v.pressure = (float) m.getAfterTouchValue() / 127.0f; }
    else if (m.isAllNotesOff() || m.isAllSoundOff()) { numHeld = 0; pedal = false; pedalled.fill (false); allOff (m.isAllSoundOff()); }
    else if (m.isController())
    {
        if (m.getControllerNumber() == 1) wheel = (float) m.getControllerValue() / 127.0f;
        if (m.getControllerNumber() == 64) sustain (m.getControllerValue() >= 64);
    }
}

void Engine::arpTick()
{
    for (int i = 0; i < arpCount; ++i) stopNote (arpNotes[(size_t) i]);
    arpCount = 0; arpOff = -1;
    if (numHeld == 0) return;
    std::array<Held, 128> s = held; const int mode = (int) base[pArpMode], octs = (int) base[pArpOct];
    if (mode != 4) std::sort (s.begin(), s.begin() + numHeld, [] (auto& a, auto& b) { return a.note < b.note; });
    const int total = numHeld * octs; int i = arpStep % total;
    if (mode == 1) i = total - 1 - i;
    if (mode == 2 && total > 1) { const int cyc = 2 * total - 2; i = arpStep % cyc; if (i >= total) i = cyc - i; }
    if (mode == 3) i = (int) (rnd.next() % (uint32_t) total);
    auto play = [&] (int k, int o) { const int nt = juce::jmin (127, s[(size_t) k].note + 12 * o); if (arpCount < 16) { arpNotes[(size_t) arpCount++] = nt; playNote (nt, s[(size_t) k].vel); } };
    if (mode == 5) for (int k = 0; k < juce::jmin (16, numHeld); ++k) play (k, arpStep % octs); else play (i % numHeld, i / numHeld);
    const double len = divBeats ((int) base[pArpDiv]);
    arpOff = arpNext + len * base[pArpGate] * 0.98;
    ++arpStep;
}

// Effects are shared by all voices. They follow the newest voice's envelopes and LFOs,
// and keep following macros and controllers when nothing is sounding.
void Engine::modulateEffects()
{
    std::array<float, numSources> src {};
    if (last) src = last->src;
    for (int m = 0; m < numMacros; ++m) src[(size_t) (srcMacro1 + m)] = base[pMacro + m];
    src[srcModWheel] = wheel; src[srcPressure] = juce::jmax (press, last ? last->pressure : 0.0f); src[srcBend] = bendV * 0.5f + 0.5f;
    if (last && ! last->active()) for (int e = 0; e < numEnvs; ++e) src[(size_t) (srcEnv1 + e)] = 0;
    for (int s = 0; s < numSlots; ++s)
    {
        const int so = (int) base[slot (s, sSrc)], p = modTargets()[(size_t) base[slot (s, sDst)]];
        if (so == 0 || p < pDistOn) continue;
        const float x = base[slot (s, sBi)] > 0.5f ? 2 * src[(size_t) so] - 1 : src[(size_t) so];
        auto& r = defs()[(size_t) p].range;
        fxVals[(size_t) p] = r.convertFrom0to1 (juce::jlimit (0.0f, 1.0f, r.convertTo0to1 (fxVals[(size_t) p]) + x * base[slot (s, sAmt)]));
    }
}

void Engine::process (Context& c, const juce::MidiBuffer& mb, float* l, float* r, int n, double ppq)
{
    base = c.base; bpm = c.bpm; const double beat = bpm / 60 / sr;       // beats per sample
    const bool arp = base[pArpOn] > 0.5f;
    if (arp != arpWas)
    {
        arpWas = arp;
        for (int i = 0; i < numHeld; ++i) stopNote (held[(size_t) i].note);
        for (int i = 0; i < arpCount; ++i) stopNote (arpNotes[(size_t) i]);
        arpCount = 0; arpOff = -1; arpStep = 0; arpNext = arpPos;
        if (! arp) for (int i = 0; i < numHeld; ++i) playNote (held[(size_t) i].note, held[(size_t) i].vel);
    }
    const double div = divBeats ((int) base[pArpDiv]);
    if (ppq >= 0 && std::abs (ppq - arpPos) > 0.01)                      // follow the host's timeline, also after a jump
    {
        const double old = arpPos; arpPos = ppq; arpNext = std::ceil (ppq / div - 1.0e-6) * div;
        if (arpOff >= 0) arpOff = ppq + juce::jlimit (0.0, div, arpOff - old);
    }
    auto it = mb.begin(); int pos = 0;
    while (pos < n)
    {
        while (it != mb.end() && (*it).samplePosition <= pos) { midi ((*it).getMessage()); ++it; }
        int len = juce::jmin (blockMax, n - pos);
        if (it != mb.end()) len = juce::jmin (len, juce::jmax (1, (*it).samplePosition - pos));
        if (arp)
        {
            if (arpOff >= 0 && arpPos >= arpOff) { for (int i = 0; i < arpCount; ++i) stopNote (arpNotes[(size_t) i]); arpCount = 0; arpOff = -1; }
            const double swing = (arpStep & 1) ? div * 0.5 * base[pArpSwing] : 0;
            if (arpPos >= arpNext + swing - beat * 0.5)
            {
                if (numHeld > 0 || arpCount > 0) { arpTick(); if (arpOff >= 0) arpOff += swing; }
                // stay on the grid when the host is running
                arpNext = ppq >= 0 ? (std::floor (arpNext / div + 1.0e-6) + 1) * div : arpNext + div;
                if (arpNext < arpPos - div) arpNext = arpPos;
            }
            const double due = juce::jmin (arpNext + ((arpStep & 1) ? div * 0.5 * base[pArpSwing] : 0), arpOff >= 0 ? arpOff : 1.0e18);
            len = juce::jlimit (1, len, (int) std::ceil ((due - arpPos) / beat));
        }
        for (int i = 0; i < numLfos; ++i)
        {
            const bool sync = base[lfo (i, lSync)] > 0.5f; const double beats = divBeats ((int) base[lfo (i, lDiv)]); auto& p = freeP[(size_t) i];
            if (sync && ppq >= 0) p = (ppq + pos * beat) / beats;
            else p += (sync ? bpm / 60 / beats : (double) base[lfo (i, lRate)]) * len / sr;
            p -= std::floor (p);
        }
        c.freePhase = freeP; c.bend = bendV; c.modWheel = wheel; c.pressure = press;
        std::fill (l + pos, l + pos + len, 0.0f); std::fill (r + pos, r + pos + len, 0.0f);
        for (auto& v : voices) v.render (c, l + pos, r + pos, len);
        std::copy (base, base + numParams, fxVals.begin());
        modulateEffects();
        fx.process (fxVals.data(), bpm, l + pos, r + pos, len);
        pos += len; arpPos += len * beat;
    }
    for (; it != mb.end(); ++it) midi ((*it).getMessage());
}
}
