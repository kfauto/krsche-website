---
title: "voicedesk: a small web UI for my own speech servers"
description: "voicedesk is a small self-hosted web app for my own speech-to-text and text-to-speech servers: one tab turns audio into text, the other text into audio."
image: 2026-12-02-voicedesk-speech-to-text.png
imageAlt: "voicedesk's Speech to Text tab after transcribing a six-second recording in 3.2 seconds, with the transcript 'Hello world, great to see you!'"
timetoreadmins: 5
slug: voicedesk
date: 02.12.2026
tags: 
  - voicedesk
  - speech-to-text
  - text-to-speech
  - dictation
  - self-hosted
  - whisper
  - qwen3-tts
  - claude-code
  - fastapi
  - ai-assisted
---

I run my own speech-to-text and text-to-speech servers, and until recently the only way to use them was their API. voicedesk is the missing front end: a small self-hosted web app with two tabs. One turns audio into text, the other turns text into audio.

It is version 0.1.0 and still a work in progress, but it already does what I built it for.

## Why not just use a dictation app?

It started with dictation. I wanted to speak my prompts to Claude Code instead of typing them. The tool should be open source, need little setup, and use my own speech-to-text server instead of a vendor's cloud. An open Wispr Flow, basically.

There are good candidates: OpenWhispr, VoiceInk, Handy. They share one thing with Wispr Flow. To put text into whatever app has focus, they need the macOS Accessibility permission. [Wispr Flow](https://docs.wisprflow.ai/articles/7682075140-how-to-install-wispr-flow-on-mac) and [Handy](https://handy.computer/docs) ask for it during setup, [OpenWhispr](https://docs.openwhispr.com/help/dictation/auto-paste-and-clipboard) and [VoiceInk](https://tryvoiceink.com/docs/clipboard-issues) need it to paste at the cursor.

Accessibility is one of the most powerful permissions macOS has: an app that holds it can control other apps. I am not willing to hand that, and with it potentially everything I type, to a tool I have not audited. What remains without it is "transcribe, copy to the clipboard, press ⌘V myself". For that I don't need a desktop app at all.

## My work happens in a browser tab anyway

I run Claude Code inside [Orca](https://github.com/stablyai/orca), and Orca lives on a remote VM that I reach through its web interface. Orca has dictation built in, but only in its desktop app. Claude Code has its own [voice dictation](https://code.claude.com/docs/en/voice-dictation) too. It sends the audio to Anthropic for transcription and needs a microphone on the machine it runs on, so it does not work in a remote session.

I also wanted the other direction. When I plan a feature with Claude Code, I would like to listen to a long answer instead of reading it. Neither tool reads its output aloud.

## It should be a simple thing by now

Dictating prompts is only one case. In my day to day I keep running into moments where I quickly want to turn speech into text, or text into audio, and the tool I am in does not offer it. A typical one is a long WhatsApp voice message that I would rather read. WhatsApp has [transcripts](https://blog.whatsapp.com/introducing-voice-message-transcripts) by now, but which languages work depends on the platform.

The servers were already there, they just had no interface. [Open WebUI](https://docs.openwebui.com/features/chat-conversations/audio/text-to-speech/openai-tts-integration) can connect to both, but it is built around chat: read-aloud is a speaker icon on the chatbot's replies. I found no "paste text, get an audio file" mode. The other web interfaces I looked at only work with the models they ship with.

So: a web page. It needs no permission beyond the microphone, works wherever I have a browser, and talks to whatever server I point it at.

## What it does

**Speech → Text.** Drop an audio file or press Record. When I stop the recording, the audio goes to the server and the transcript lands in a text box, where I can fix it, copy it or download it as a `.txt` file. A stats line below shows how long it took. In the screenshot above, a six-second recording came back in 3.2 seconds; a one-minute voice message took 9.4.

For dictation that means: record, Copy, ⌘V into the terminal. One step more than the desktop apps, and no extra permission.

**Text → Speech.** Paste a text and press Generate, or Ctrl/⌘ + Enter. With Autoplay switched on, the audio starts as soon as the first part is ready, while the rest is still being generated. At the end there is one MP3 to replay or download.

## Under the hood

voicedesk is a FastAPI backend and a TypeScript front end without a framework, shipped as one Docker image. It expects servers that speak the OpenAI audio API, meaning `/v1/audio/transcriptions` and `/v1/audio/speech`. Mine are Whisper and Qwen3-TTS.

A few parts turned out more interesting than I expected.

**The browser only talks to voicedesk.** The backend forwards requests to the inference servers. API keys stay on the server, and the inference servers need no CORS setup.

**Long texts have to be cut up.** Qwen3-TTS produces at most about 40 seconds of audio per request and detects the language per request. So the backend packs whole sentences into chunks of at most 400 characters. Sentence splitting sounds trivial until "z.B.", "Dr." and "am 3. Oktober" show up, so the splitter knows common German and English abbreviations and German ordinals. A very short last chunk is merged into the one before it, because language detection is unreliable on a few words.

**Chunks stream to the browser as they finish.** The response is newline-delimited JSON, one event per chunk with the MP3 inside. The front end hands the chunks to the Web Audio API, which schedules them back to back. Part one is already playing while part two is being synthesized.

**Joining MP3s is not trivial.** Each chunk arrives as a complete MP3 file, with an ID3 tag and a header frame that states the length of that one file. Glue them together unchanged and players report a wrong duration. The backend therefore reduces each chunk to its raw audio frames, with a small frame parser of under 200 lines and no ffmpeg. The browser then joins the parts into one valid MP3.

**Nothing is stored.** An upload is held in memory for the duration of its request, there is no database, and the logs record sizes and timings but never transcripts, text or keys.

## What is not there yet

- **No authentication.** That is on purpose for now: For access in broader networks it belongs behind a reverse proxy with TLS and access control.
- **No global hotkey, no typing at the cursor.** It is only a website not a fancy integrated tool. That is the tradeoff I made.
- **No language, voice or speed selection in the UI.** Those are fixed in a config file for now.
- **Audible seams.** The parts of a long text are generated one after another, and there can be a short pause where two parts meet.
- **Mixed-language text** can come out with the wrong accent, because the language is detected per chunk.
- **Only OpenAI-compatible servers** are supported.

## What comes next

voicedesk closes the gap I had. I can dictate a prompt, and I can paste an answer and listen to it, in the browser and on my own servers. Next on the list is choosing voice and automatic language translation in the UI.

Once it's more mature I plan to release it with an open-source license on GitHub and will share the link here.

---
This post was drafted with Claude from my notes and the voicedesk source code, then edited by me.