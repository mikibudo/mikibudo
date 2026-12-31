#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include <vector>

// Every parameter has a fixed index, so the audio code can use plain arrays
// and the modulation matrix can address any of them.
namespace tide
{
constexpr int numOscs = 3, numFilters = 2, numEnvs = 4, numLfos = 4, numMacros = 4, numSlots = 16;

enum OscP { oOn, oEngine, oTable, oSample, oOct, oSemi, oFine, oPos, oWarpMode, oWarp, oUnison, oDetune, oWidth,
            oPhase, oRandPhase, oLevel, oPan, oRoute, oLoop, oGrainSize, oGrainRate, oSpray, oScan, oCount };
enum FltP { fOn, fType, fCut, fRes, fDrive, fKey, fMix, fCount };
enum EnvP { eA, eH, eD, eS, eR, eCount };
enum LfoP { lRate, lSync, lDiv, lMode, lRise, lCount };
enum SlotP { sSrc, sDst, sAmt, sBi, sCount };

enum Idx
{
    pOsc = 0,
    pSubOn = pOsc + numOscs * oCount, pSubShape, pSubOct, pSubLevel, pSubRoute,
    pNoiseOn, pNoiseType, pNoiseLevel, pNoiseRoute,
    pFlt, pFltSerial = pFlt + numFilters * fCount,
    pEnv, pLfo = pEnv + numEnvs * eCount,
    pMacro = pLfo + numLfos * lCount,
    pVoiceMode = pMacro + numMacros, pGlide, pBend, pVelAmp, pTune, pMaster,
    pArpOn, pArpMode, pArpDiv, pArpOct, pArpGate, pArpSwing,
    pDistOn, pDistType, pDistDrive, pDistTone, pDistMix,
    pChorOn, pChorRate, pChorDepth, pChorMix,
    pPhasOn, pPhasRate, pPhasDepth, pPhasFb, pPhasMix,
    pEqOn, pEqLow, pEqMid, pEqMidF, pEqHigh,
    pCompOn, pCompAmt, pCompTime, pCompGain,
    pDelOn, pDelSync, pDelTime, pDelDiv, pDelFb, pDelTone, pDelPing, pDelMix,
    pRevOn, pRevSize, pRevDecay, pRevDamp, pRevPre, pRevMix,
    pSlot, numParams = pSlot + numSlots * sCount
};
constexpr int osc (int o, int p)  { return pOsc + o * oCount + p; }
constexpr int flt (int f, int p)  { return pFlt + f * fCount + p; }
constexpr int env (int e, int p)  { return pEnv + e * eCount + p; }
constexpr int lfo (int l, int p)  { return pLfo + l * lCount + p; }
constexpr int slot (int s, int p) { return pSlot + s * sCount + p; }

enum Source { srcNone, srcEnv1, srcLfo1 = srcEnv1 + numEnvs, srcMacro1 = srcLfo1 + numLfos,
              srcVelocity = srcMacro1 + numMacros, srcNote, srcModWheel, srcPressure, srcBend, srcRandom, numSources };

enum class Kind { Float, Int, Choice, Toggle };
struct Def
{
    juce::String id, name, unit;
    Kind kind = Kind::Float;
    juce::NormalisableRange<float> range;
    float def = 0;
    bool mod = false;
    juce::StringArray choices;
};

const std::vector<Def>& defs();
const std::vector<int>& modTargets();          // parameter index for each destination choice (0 = none -> -1)
int targetChoiceFor (int paramIndex);
const juce::StringArray& sourceNames();
const juce::StringArray& divNames();
double divBeats (int);
juce::String formatValue (int index, float value);
juce::AudioProcessorValueTreeState::ParameterLayout createLayout();
}
