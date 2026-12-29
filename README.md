# Starfarer Trader

A small original space game for the browser: fly, trade, fight pirates, and build a fleet.

- 4 star systems, 10 planets and stations
- 6 ship types, which you can buy, switch, upgrade and sell
- Quantum travel within a system, jumps between systems
- Live multiplayer when published as a Claude artifact (`room` capability): fight other pilots in open space or in the Arena
- Walk around every station: market, shipyard, workshop, lounge and hangar
- Build your own base on the moon Haven from 19 free pieces, up to 5 floors
- Visit other players' bases live, and see each other on foot
- Progress is saved in your browser

## Run

The page uses JavaScript modules, so serve the folder rather than opening the file:

    npx serve .

It loads Three.js from cdn.jsdelivr.net, so it needs an internet connection.

## Controls

Mouse or arrows steer, W/S throttle, A/D roll, Shift boost, Space or click fire,
T choose station, J quantum travel, F dock, N star map.

Phones and tablets get on-screen controls: joystick on the left, Fire, Boost and speed on the right.

## Test

    node --test
