cmake_minimum_required(VERSION 3.22)
set(CMAKE_OSX_DEPLOYMENT_TARGET "10.13" CACHE STRING "")
set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "")
project(Tidecaster VERSION 1.0.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")   # no extra runtime to install

# Use -DTIDE_JUCE_DIR=/path/to/JUCE to build with a local copy
set(TIDE_JUCE_DIR "" CACHE PATH "Local JUCE checkout")
if(TIDE_JUCE_DIR)
  add_subdirectory("${TIDE_JUCE_DIR}" JUCE)
else()
  include(FetchContent)
  FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.15 GIT_SHALLOW ON)
  FetchContent_MakeAvailable(JUCE)
endif()

set(formats VST3 Standalone)
if(APPLE)
  list(APPEND formats AU)
endif()
juce_add_plugin(Tidecaster
  PRODUCT_NAME "Tidecaster" COMPANY_NAME "Mikibudo" BUNDLE_ID com.mikibudo.tidecaster
  PLUGIN_MANUFACTURER_CODE Mkbd PLUGIN_CODE Tide FORMATS ${formats}
  IS_SYNTH TRUE NEEDS_MIDI_INPUT TRUE NEEDS_MIDI_OUTPUT FALSE
  VST3_CATEGORIES Instrument Synth AU_MAIN_TYPE kAudioUnitType_MusicDevice
  MICROPHONE_PERMISSION_ENABLED FALSE COPY_PLUGIN_AFTER_BUILD FALSE)
juce_add_binary_data(TideAssets SOURCES assets/BarlowSemiCondensed-Medium.ttf assets/BarlowSemiCondensed-SemiBold.ttf)
target_sources(Tidecaster PRIVATE src/Params.cpp src/Wavetable.cpp src/Voice.cpp src/Effects.cpp src/Engine.cpp src/PluginProcessor.cpp src/Widgets.cpp src/PluginEditor.cpp)
target_compile_definitions(Tidecaster PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0)
target_link_libraries(Tidecaster PRIVATE TideAssets juce::juce_audio_utils juce::juce_dsp
  PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_lto_flags)
if(NOT MSVC)
  target_compile_options(Tidecaster PRIVATE -fno-math-errno -fno-trapping-math)
endif()

option(TIDE_TESTS "Build the tests" ON)
if(TIDE_TESTS)
  juce_add_console_app(TideTests PRODUCT_NAME "TideTests")
  target_sources(TideTests PRIVATE tests/Tests.cpp)
  target_include_directories(TideTests PRIVATE src $<TARGET_PROPERTY:Tidecaster,INCLUDE_DIRECTORIES>)
  target_compile_definitions(TideTests PRIVATE $<TARGET_PROPERTY:Tidecaster,COMPILE_DEFINITIONS>)
  target_link_libraries(TideTests PRIVATE Tidecaster TideAssets)
  enable_testing()
  add_test(NAME sound COMMAND TideTests)
endif()
