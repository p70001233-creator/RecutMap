# RecutMap

An offline tool for editors who receive feedback about an earlier version of a video. If you remove eight seconds before a note at 00:28, the note now belongs at 00:20.

## Quick start

Open **RecutMap.html** in a recent desktop browser. Try the built-in example, then start a **New project**.

1. Enter the original runtime and paste client notes, one per line. See [examples/notes.txt](examples/notes.txt).
2. Enter all cuts and insertions using the clock of the **original** video.
3. Look at **Needs review** for notes that were removed, trimmed, split, outside the video or untimed. Use the pencil to edit them.
4. Optionally choose a local copy of the revised video. Click a new time to seek to it.
5. Export TXT, CSV or SRT. **Save project** downloads a JSON file with the edit list, notes and checkmarks. Open that file to continue later.

| Original time | Example outcome |
| --- | --- |
| 00:16 | This part of the video was cut. The note remains visible. |
| 00:28 | The note moves to 00:20. |
| 00:49–00:55 | The note splits into 00:41–00:44 and 00:49–00:52, skipping an insert. |

Use player times starting from zero. Supported times are M:SS, H:MM:SS and fractional seconds. A cut removes its first moment and keeps its end. Inserts come before the original material at that time. Overlapping cuts and inserts strictly inside a cut are rejected. Review subtitles show point notes for up to three seconds. Only notes with a new time appear in the SRT.

The tool uses milliseconds and normal playback speed. It cannot infer edits from a video, handle speed ramps, reorder shots or read SMPTE frame numbers. No video is saved in project files. Unsaved changes disappear on reload.

## Command line and development

With Node.js 20 or newer, run these commands from the project folder. No installation is required.

```sh
node cli.mjs examples/studio.json
node cli.mjs examples/studio.json --notes examples/notes.txt --open --format csv
node cli.mjs examples/studio.json --format srt > review.srt
npm run build
npm run check
```

The browser and command line share [the time mapper](src/core.mjs). Edit the source files, regenerate the HTML, and include tests for changed behavior. Use invented feedback in issues. Licensed under [MIT](LICENSE).
