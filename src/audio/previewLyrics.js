// A preview may start in the middle of a line, skip an intro, or use a different
// master. Match the *source* timestamp, not the line number in a crowd-sourced LRC.
export function matchPreviewLines(lrc, cues) {
  const byTime = new Map();
  for (const line of lrc.split(/\r?\n/)) {
    const match = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/);
    if (!match) continue;
    const time = Number(match[1]) * 60 + Number(match[2]);
    byTime.set(Math.round(time * 100), match[3].trim());
  }

  return cues.map(([time, source, from = 0, to]) => {
    if (source === null) return { time, text: '' };
    const line = byTime.get(Math.round(source * 100));
    // Fail closed if a provider revision invalidates the alignment.
    if (!line) throw new Error('Unmatched preview cue');
    return { time, text: line.slice(from, to).trim() };
  });
}

const requests = new Map();

// Request only a known recording ID. No user audio, gift text or metadata is sent.
// Failed requests leave the printed opening line intact and can retry on re-open.
export function loadPreviewLyrics(lyrics) {
  if (!lyrics || lyrics.lines || !Number.isInteger(lyrics.id)) return;
  const { id, cues } = lyrics;
  if (!requests.has(id)) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
    const request = fetch(`https://lrclib.net/api/get/${id}`, {
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    }).then((response) => {
      if (!response.ok) throw new Error('Lyrics unavailable');
      return response.json();
    }).then((data) => {
      if (data.id !== id || !data.syncedLyrics) throw new Error('Missing lyrics');
      return data.syncedLyrics;
    }).finally(() => {
      clearTimeout(timeout);
      requests.delete(id);
    });
    requests.set(id, request);
  }
  return requests.get(id).then((lrc) => {
    lyrics.lines = matchPreviewLines(lrc, cues);
  }).catch(() => {
    // The audio and the opening line remain usable even if LRCLIB is offline.
  });
}
