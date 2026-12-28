# Starfarer Trader

A small original space game for the browser: fly, trade, fight pirates, and build a fleet.

- 4 star systems, 10 planets and stations
- 6 ship types, which you can buy, switch, upgrade and sell
- Quantum travel within a system, jumps between systems
- Live multiplayer when published as a Claude artifact (`room` capability): fight other pilots in open space or in the Arena
- Progress is saved in your browser

## Run

The page uses JavaScript modules, so serve the folder rather than opening the file:

    npx serve .

It loads Three.js from cdn.jsdelivr.net, so it needs an internet connection.

## Controls

Mouse or arrows steer, W/S throttle, A/D roll, Shift boost, Space or click fire,
T choose station, J quantum travel, F dock, N star map.

## Test

    node --test
