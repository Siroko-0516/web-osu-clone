# Pulse Garden

[Play the latest browser build](https://siroko-0516.github.io/web-osu-clone/)

An unofficial, open-source browser rhythm game experiment inspired by circle-clicking rhythm games.

## Play locally

Serve the `dist` directory with any static web server, or open `dist/index.html` in a modern browser.

## Local audio

Choose audio to load a browser-supported recording (2 seconds to 10 minutes, up to 50 MB). The file stays in memory on your device. Enter the song's steady BPM (40–240) and first beat in milliseconds from the start. Normal places one target every two beats, Hard every beat and Insane every half beat. There is a 1.7 second lead-in. The game estimates a fixed 60–200 BPM and beat phase from the first 90 seconds. Adjust the values for sync, particularly for songs with tempo changes or weak beats.

Press Escape to pause or resume. Completed runs save a personal best per file, timing and difficulty in browser storage when available. Use demo to return to synthesized tracks.

## Importing a map

Select a local .osz (up to 50 MB) with standard-mode charts and playable audio. Choose a difficulty from the list. The browser reads ZIP entries locally using DecompressionStream, with support for stored and deflated files. Up to 64 charts and 8 MB total chart text are supported. Audio must be 2 seconds to 10 minutes long.

Map timing, positions, inherited slider speeds, repeats and spinner durations are used. Slider paths approximate curves with straight segments between control points. Pulse Garden uses its own scoring, fixed Hard timing windows and hit radius. Other modes, skins, storyboards and custom samples are not imported.

## Playing Pulse Garden

Click, tap or press Z/X over a circle on the beat. For a mint path, hold the input and follow the moving marker. On a rotation cue, hold and trace circles around the centre in either direction. The gauge fills at one turn per second. Sustained gestures replace groups of beats, with a single judgement at the end. Very short tracks may only have circles.

## Included

- Mouse, keyboard (`Z` / `X`), and touch input
- Timing windows with 300 / 100 / 50 / miss judgements
- Score, combo, accuracy, health, results, pause, and retry
- Three generated demo difficulties
- Procedurally generated Web Audio tones; no bundled songs
- Responsive full-screen canvas playfield

## Project status

This browser release is an independent web implementation. It is not a binary conversion of osu!lazer; osu!framework's desktop rendering, audio, input, storage, and networking layers do not run unchanged in a browser.

## Legal notice

This is an unofficial fan-made project. It is not affiliated with, sponsored by, or endorsed by ppy Pty Ltd. `osu!` is a trademark of ppy Pty Ltd. No official osu! logos, songs, beatmaps, character art, or other game assets are included.

The upstream osu!lazer source project is available under the MIT License. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). This repository's original code is licensed under the MIT License.
