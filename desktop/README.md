# Lango AI for the laptop

A frame around Lango's web app (Electron, the same engine as Chrome, where the web app is tested).
It adds what a browser tab cannot do:

1. **It stays in the menu bar** when its window is closed, so the Live Coach keeps listening.
2. **It notices a call** in any app (Zoom, Teams, Meet in a browser, a Slack huddle) from one fact: another
   app opened the microphone. Then it **asks**. It never turns the coach on by itself.
3. **A small window stays on top of the call** while the coach is on: the sign that Lango is listening, the
   way to turn it off, and a note to copy into the call's chat so the other people know.
4. **When the call ends**, the coach that was turned on for it is turned off, and the small window offers
   the report. A coach turned on by hand for the day is left on.

It joins no call and sends no bot. It listens through this computer's microphone only, so it hears the
learner, anyone else in the room and, without headphones, whatever the speakers play. It does not record the
computer's sound.

## Rules it keeps (the same as the Live Coach everywhere)

- Off until a tap. Noticing a call only shows a question.
- A take, a call with Santa or a rehearsal call ends when Lango's window is closed, as in a browser tab. Only
  the Live Coach goes on in the menu bar.
- While it is on, the small window cannot be closed, and the menu bar icon shows a red dot.
- The frame hears nothing. The page listens; the frame is told only "on", "listening" and how many
  conversations were saved. It logs nothing that was said and nothing about which apps were used.
- Only Lango's own address is shown in the window, and only it may use the microphone. The camera is refused.

## Try it on a Mac

```bash
cd desktop
npm install
npm run helper   # once: builds the small program that asks macOS who has the microphone (needs Xcode's tools)
npm start
```

`LANGO_URL=https://<a test link> npm start` opens another copy of the web app instead of the live one.
The web app must include `src/components/DesktopBridge.tsx` (this branch) for the small window and the menu
to know whether the coach is on.

## Files

- `main.js`: the windows, the menu bar, the question about a call, the rules above.
- `detect.js`: when "another app has the microphone" counts as a call. Pure, tested in `test/`.
- `native/mic-users.swift`: asks macOS (14.2 or newer) which apps have a microphone open. Reads no sound.
- `preload.js`, `src/components/DesktopBridge.tsx` (in the web app): the three messages between page and frame.
- `widget.html`, `widget.js`: the small window. `words.js`: its words in the five app languages.

## Tests

- `npm test`: the call logic and the translations.
- `xvfb-run -a node ../scripts/e2e/desktop.cjs <web export dir>`: the whole app with a **mocked** AI, a fake
  microphone and a made-up list of apps using the microphone.

## Not done yet

- A noise filter or another app that keeps the microphone open all day looks like one endless call: one
  question, and later calls are not noticed. FaceTime probably uses a part of the system that is left out.
- Any app that holds the microphone for five seconds is asked about (a voice memo too). It only asks.
- Quitting while it listens loses what was not yet written up (the app asks first).

- Never run on a real Mac: `mic-users.swift` has not been compiled, and a real call has not been noticed.
- Windows: the app starts, but it does not notice calls there yet.
- An installer other people can open needs an Apple Developer account (signing and notarising), then
  `npm run dist`. That command has not been run.
- No automatic updates of the frame itself. The pages update with the website.
