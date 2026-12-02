/**
 * SRT 字幕與逐字稿解析器 (支援即時 fetch 外部檔案 + 離線 Archive 備援)
 */
window.SRTParser = {
  parseSRT(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];
    const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
    const blocks = normalized.split(/\n\s*\n/);
    const cues = [];
    const timeRegex = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/;

    for (const block of blocks) {
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) continue;
      const timeLineIdx = lines[0].includes('-->') ? 0 : 1;
      const match = lines[timeLineIdx]?.match(timeRegex);
      if (!match) continue;
      const s = (+match[1]) * 3600 + (+match[2]) * 60 + (+match[3]) + (+match[4]) / 1000;
      const e = (+match[5]) * 3600 + (+match[6]) * 60 + (+match[7]) + (+match[8]) / 1000;
      const text = lines.slice(timeLineIdx + 1).join(' ').trim();
      if (text) {
        cues.push({ s: Math.round(s * 1000) / 1000, e: Math.round(e * 1000) / 1000, t: text });
      }
    }
    return cues;
  },

  parseTranscript(rawText, fallbackSlides = []) {
    if (!rawText || typeof rawText !== 'string') return fallbackSlides;
    const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const parts = normalized.split(/【第\s*(\d+)\s*張投影片】/);
    if (parts.length < 3) return fallbackSlides;

    const slides = [];
    for (let i = 1; i < parts.length; i += 2) {
      const n = parseInt(parts[i], 10);
      const text = (parts[i + 1] || '').trim();
      const fb = fallbackSlides.find(item => item.n === n);
      slides.push({
        n,
        text,
        start: fb ? fb.start : (n - 1) * 52,
        end: fb ? fb.end : n * 52
      });
    }
    return slides;
  },

  async loadBookTextAssets(book) {
    const fallback = (window.BOOKS_ARCHIVE && window.BOOKS_ARCHIVE[book.title]) || {
      duration: 540,
      slides: [],
      cues: []
    };

    if (window.location.protocol === 'file:') {
      return {
        duration: fallback.duration,
        cues: fallback.cues,
        slides: fallback.slides,
        source: 'archive'
      };
    }

    let cues = fallback.cues;
    let slides = fallback.slides;
    let loadedLive = false;

    try {
      const [srtRes, txtRes] = await Promise.all([
        fetch(encodeURI(book.srtFile)),
        fetch(encodeURI(book.txtFile))
      ]);
      if (srtRes.ok) {
        const srtRaw = await srtRes.text();
        const parsedCues = this.parseSRT(srtRaw);
        if (parsedCues.length > 0) {
          cues = parsedCues;
          loadedLive = true;
        }
      }
      if (txtRes.ok) {
        const txtRaw = await txtRes.text();
        const parsedSlides = this.parseTranscript(txtRaw, fallback.slides);
        if (parsedSlides.length > 0) {
          slides = parsedSlides;
          loadedLive = true;
        }
      }
    } catch (_) {
      // Fallback silently to pre-bundled BOOKS_ARCHIVE
    }

    return {
      duration: fallback.duration,
      cues,
      slides,
      source: loadedLive ? 'live-files' : 'archive'
    };
  },

  findActiveCue(cues, currentTime) {
    if (!cues || !cues.length) return null;
    let lo = 0;
    let hi = cues.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cue = cues[mid];
      if (currentTime < cue.s) {
        hi = mid - 1;
      } else if (currentTime > cue.e) {
        lo = mid + 1;
      } else {
        return { cue, index: mid };
      }
    }
    return null;
  },

  findActiveSlide(slides, currentTime) {
    if (!slides || !slides.length) return 1;
    for (let i = slides.length - 1; i >= 0; i--) {
      if (currentTime >= slides[i].start - 0.3) {
        return slides[i].n;
      }
    }
    return 1;
  },

  formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
};
