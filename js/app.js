/**
 * 暖光書影院主控制器 (app.js)
 * 整合 Three.js 3D 場景、10 本書 MP4 影片與動態銀幕貼圖、SRT 即時字幕、
 * 10 張投影片逐字稿跳轉、Tone.js 擬真音效、SEL 社會情緒學習互動、集章學習單與 PWA 安裝
 */
import { CinemaScene } from './cinema-scene.js';

const STORAGE_KEY = 'heartlight_cinema_sel_v1';

class HeartlightCinemaApp {
  constructor() {
    this.books = window.BOOKS_DATA || [];
    this.currentBook = this.books[0];
    this.currentTextAssets = { duration: 540, cues: [], slides: [] };
    this.activeCueIndex = -1;
    this.activeSlideNum = 1;
    this.subtitlesVisible = true;
    this.transcriptViewMode = 'slides'; // 'slides' | 'srt'
    this.transcriptSearchQuery = '';
    this.activeSelFilter = 'all';
    this.hdPipOpen = false;
    this.deferredInstallPrompt = null;

    this.discussionTimer = null;
    this.discussionRemaining = 180;

    this.progress = this.loadProgress();

    this.video = document.getElementById('cinema-video');
    this.pipCanvas = document.getElementById('hd-pip-canvas');
    this.pipCtx = this.pipCanvas.getContext('2d');

    this.scene3D = new CinemaScene(
      document.getElementById('canvas-container'),
      this.video,
      {
        onHover: (meta, x, y) => this.handle3DHover(meta, x, y),
        onInteract: (meta, worldPos) => this.handle3DInteract(meta, worldPos)
      }
    );

    this.bindUIEvents();
    this.renderFilterChips();
    this.renderBookList();
    this.renderStampPassport();
    this.selectBook(this.currentBook.title, false);
    this.startPipRenderLoop();
    this.setupPWAInstall();
  }

  loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        watched: saved.watched || {},
        selDone: saved.selDone || {},
        quizScores: saved.quizScores || {},
        notes: saved.notes || {},
        worryLetters: saved.worryLetters || [],
        lastMood: saved.lastMood || null
      };
    } catch (_) {
      return { watched: {}, selDone: {}, quizScores: {}, notes: {}, worryLetters: [], lastMood: null };
    }
  }

  saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  showToast(text) {
    const el = document.getElementById('toast-msg');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      el.hidden = true;
    }, 3000);
  }

  bindUIEvents() {
    // 鏡頭快捷按鈕（含「回到全景」）
    document.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.cam;
        window.CinemaAudio.playUIClick('G5');
        this.setActiveCameraButton(preset);
        this.scene3D.goToPreset(preset);
      });
    });

    // 播放 / 暫停、上一部、下一部
    document.getElementById('btn-play').addEventListener('click', () => this.togglePlay());
    document.getElementById('btn-prev-book').addEventListener('click', () => this.stepBook(-1));
    document.getElementById('btn-next-book').addEventListener('click', () => this.stepBook(1));

    // 時間軸拖曳
    const slider = document.getElementById('seek-slider');
    slider.addEventListener('input', () => {
      const dur = this.getEffectiveDuration();
      const targetTime = (parseFloat(slider.value) / 1000) * dur;
      this.seekTo(targetTime);
    });

    // 語速調整
    document.getElementById('speed-select').addEventListener('change', (e) => {
      this.video.playbackRate = parseFloat(e.target.value) || 1;
      this.showToast(`播放速度已設為 ${this.video.playbackRate}x`);
    });

    // 字幕開關
    const btnSub = document.getElementById('btn-subtitles');
    btnSub.addEventListener('click', () => {
      this.subtitlesVisible = !this.subtitlesVisible;
      btnSub.classList.toggle('active', this.subtitlesVisible);
      document.getElementById('subtitle-overlay').style.display = this.subtitlesVisible ? 'block' : 'none';
      this.showToast(this.subtitlesVisible ? '已開啟 SRT 同步字幕' : '已隱藏銀幕下方字幕');
    });

    // 布幕開闔按鈕
    document.getElementById('btn-curtain').addEventListener('click', () => {
      const opened = this.scene3D.toggleCurtain();
      window.CinemaAudio.playCurtainSweep(opened);
      this.showToast(opened ? '天鵝絨紅幕已緩緩拉開' : '天鵝絨紅幕已闔上');
    });

    // 場燈模式切換
    const modes = ['warm', 'cinema', 'discussion'];
    const modeNames = { warm: '溫馨暖場燈', cinema: '觀影暗場燈', discussion: '課堂明亮場燈' };
    let modeIdx = 0;
    document.getElementById('btn-lights').addEventListener('click', () => {
      modeIdx = (modeIdx + 1) % modes.length;
      const m = modes[modeIdx];
      this.scene3D.setLightingMode(m);
      window.CinemaAudio.playUIClick('D5');
      this.showToast(`已切換為：${modeNames[m]}`);
    });

    // 高畫質同步放大視窗 (HD 子母畫面)
    const btnPip = document.getElementById('btn-hd-pip');
    btnPip.addEventListener('click', () => this.toggleHdPip());
    document.getElementById('btn-close-pip').addEventListener('click', () => this.toggleHdPip(false));

    // 抽屜開關與分頁切換
    document.getElementById('btn-toggle-drawer').addEventListener('click', () => this.toggleDrawer());
    document.getElementById('btn-close-drawer').addEventListener('click', () => this.toggleDrawer(false));

    document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.CinemaAudio.playUIClick('E5');
        this.openDrawerTab(btn.dataset.tab);
      });
    });

    // 逐字稿 / SRT 檢視切換與搜尋
    document.querySelectorAll('.sub-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.transcriptViewMode = btn.dataset.mode;
        document.querySelectorAll('.sub-mode-btn').forEach((b) =>
          b.classList.toggle('active', b.dataset.mode === this.transcriptViewMode)
        );
        this.renderTranscriptPane();
      });
    });

    document.getElementById('transcript-search').addEventListener('input', (e) => {
      this.transcriptSearchQuery = e.target.value.trim();
      this.renderTranscriptPane();
    });

    // 頂部工具列按鈕：心情票根、解憂郵筒、教師討論卡、黑膠留聲機、操作指南
    document.getElementById('btn-mood-checkin').addEventListener('click', () => this.openMoodModal());
    document.getElementById('btn-worry-mailbox').addEventListener('click', () => this.openMailboxModal());
    document.getElementById('btn-teacher-mode').addEventListener('click', () => this.openTeacherModal());
    document.getElementById('btn-help').addEventListener('click', () => {
      document.getElementById('help-modal').hidden = false;
    });

    const btnVinyl = document.getElementById('btn-lounge-audio');
    btnVinyl.addEventListener('click', async () => {
      const playing = await window.CinemaAudio.toggleLoungeMusic();
      this.scene3D.setVinylPlaying(playing);
      btnVinyl.classList.toggle('active', playing);
      this.showToast(playing ? '🎵 黑膠留聲機開始播放暖調劇院音樂（觀影時自動柔化音量）' : '已暫停黑膠留聲機環境音樂');
    });

    // 關閉角色對話卡與各彈窗
    document.getElementById('btn-close-char').addEventListener('click', () => {
      document.getElementById('character-dialog').hidden = true;
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.closeModal;
        document.getElementById(id).hidden = true;
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    });

    // 學習單儲存與匯出
    document.getElementById('btn-save-note').addEventListener('click', () => {
      const val = document.getElementById('reflection-input').value.trim();
      this.progress.notes[this.currentBook.title] = val;
      if (val.length >= 5) {
        this.progress.selDone[this.currentBook.title] = true;
      }
      this.saveProgress();
      this.renderStampPassport();
      this.renderBookList();
      window.CinemaAudio.playQuizFeedback(true);
      this.showToast(`已儲存《${this.currentBook.title}》學習反思筆記！`);
    });

    document.getElementById('btn-export-sheet').addEventListener('click', () => this.exportLearningSheet());

    // 解憂郵筒送出回信卡
    document.getElementById('btn-submit-worry').addEventListener('click', () => this.submitWorryLetter());

    // 教師討論計時器
    document.querySelectorAll('[data-timer-sec]').forEach((btn) => {
      btn.addEventListener('click', () => this.startDiscussionTimer(parseInt(btn.dataset.timerSec, 10)));
    });
    document.getElementById('btn-stop-timer').addEventListener('click', () => this.stopDiscussionTimer());

    // HTML5 Video 事件綁定
    this.video.addEventListener('play', () => {
      document.getElementById('btn-play').textContent = '⏸ 暫停';
      this.scene3D.attachVideoTexture();
      this.scene3D.setCurtainOpen(true);
      this.scene3D.setLightingMode('cinema');
      window.CinemaAudio.setVideoPlayingState(true);
      window.CinemaAudio.setProjectorWhir(true);
    });

    this.video.addEventListener('pause', () => {
      document.getElementById('btn-play').textContent = '▶ 播放';
      window.CinemaAudio.setVideoPlayingState(false);
      window.CinemaAudio.setProjectorWhir(false);
      if (this.scene3D.lightingMode === 'cinema') {
        this.scene3D.setLightingMode('warm');
      }
    });

    this.video.addEventListener('ended', () => {
      document.getElementById('btn-play').textContent = '▶ 重播';
      this.progress.watched[this.currentBook.title] = true;
      this.saveProgress();
      this.renderStampPassport();
      this.renderBookList();
      this.scene3D.setLightingMode('warm');
      window.CinemaAudio.playTimerBell();
      this.showToast(`🎉 已看完《${this.currentBook.title}》！獲得觀影集章，快來試試 SEL 互動吧！`);
      this.openDrawerTab('sel');
    });

    this.video.addEventListener('timeupdate', () => this.handleTimeUpdate());
    this.video.addEventListener('loadedmetadata', () => this.renderChapterMarkers());
  }

  setActiveCameraButton(preset) {
    document.querySelectorAll('[data-cam]').forEach((b) => {
      if (b.classList.contains('panorama-primary')) return;
      b.classList.toggle('active', b.dataset.cam === preset);
    });
  }

  getEffectiveDuration() {
    if (Number.isFinite(this.video.duration) && this.video.duration > 1) {
      return this.video.duration;
    }
    return this.currentTextAssets.duration || 540;
  }

  async selectBook(bookTitle, autoPlay = false) {
    const book = this.books.find((b) => b.title === bookTitle) || this.books[0];
    this.currentBook = book;
    this.activeCueIndex = -1;
    this.activeSlideNum = 1;

    this.video.pause();
    this.video.src = encodeURI(book.mp4File);
    this.video.load();

    this.scene3D.showIdleScreen(book);
    document.getElementById('subtitle-box').textContent = '';
    document.getElementById('now-book-index').textContent = `第 ${book.index} 場`;
    document.getElementById('now-book-title').textContent = `《${book.title}》${book.author}`;
    document.getElementById('now-slide-badge').textContent = `第 1 張：${book.slideTitles[0]}`;
    document.getElementById('btn-play').textContent = '▶ 播放';
    document.getElementById('seek-slider').value = 0;

    // 載入 SRT 字幕與逐字稿
    this.currentTextAssets = await window.SRTParser.loadBookTextAssets(book);
    const dur = this.getEffectiveDuration();
    document.getElementById('time-label').textContent = `00:00 / ${window.SRTParser.formatTime(dur)}`;

    this.renderChapterMarkers();
    this.renderBookList();
    this.renderTranscriptPane();
    this.renderSELPane();
    this.renderPassportNoteEditor();

    if (autoPlay) {
      this.scene3D.goToPreset('screen');
      this.setActiveCameraButton('screen');
      this.playVideo();
    }
  }

  async playVideo() {
    await window.CinemaAudio.ensureInit();
    try {
      this.scene3D.setCurtainOpen(true);
      await this.video.play();
    } catch (err) {
      console.warn('Video play blocked or failed:', err);
      this.showToast('請再點一下播放鈕啟動影片音訊播放');
    }
  }

  togglePlay() {
    if (this.video.paused || this.video.ended) {
      this.playVideo();
    } else {
      this.video.pause();
    }
  }

  stepBook(delta) {
    const curIdx = this.books.findIndex((b) => b.title === this.currentBook.title);
    const nextIdx = (curIdx + delta + this.books.length) % this.books.length;
    window.CinemaAudio.playUIClick('F5');
    this.selectBook(this.books[nextIdx].title, !this.video.paused);
  }

  seekTo(seconds) {
    const dur = this.getEffectiveDuration();
    const clamped = Math.max(0, Math.min(dur - 0.2, seconds));
    try {
      this.video.currentTime = clamped;
    } catch (_) {
      // Ignore if metadata not yet ready
    }
    this.handleTimeUpdate();
  }

  handleTimeUpdate() {
    const cur = this.video.currentTime || 0;
    const dur = this.getEffectiveDuration();

    if (dur > 0) {
      document.getElementById('seek-slider').value = Math.round((cur / dur) * 1000);
    }
    document.getElementById('time-label').textContent = `${window.SRTParser.formatTime(cur)} / ${window.SRTParser.formatTime(dur)}`;

    // 若觀看超過 65% 即自動蓋上觀影印章
    if (dur > 30 && cur / dur > 0.65 && !this.progress.watched[this.currentBook.title]) {
      this.progress.watched[this.currentBook.title] = true;
      this.saveProgress();
      this.renderStampPassport();
      this.renderBookList();
    }

    // 同步 SRT 字幕
    const match = window.SRTParser.findActiveCue(this.currentTextAssets.cues, cur);
    const subBox = document.getElementById('subtitle-box');
    if (match) {
      if (subBox.textContent !== match.cue.t) {
        subBox.textContent = match.cue.t;
      }
      if (match.index !== this.activeCueIndex) {
        this.activeCueIndex = match.index;
        this.highlightActiveTranscriptItem();
      }
    } else if (subBox.textContent !== '') {
      subBox.textContent = '';
    }

    // 同步當前投影片章節標題
    const slideNum = window.SRTParser.findActiveSlide(this.currentTextAssets.slides, cur);
    if (slideNum !== this.activeSlideNum) {
      this.activeSlideNum = slideNum;
      const slideTitle = this.currentBook.slideTitles[slideNum - 1] || '';
      document.getElementById('now-slide-badge').textContent = `第 ${slideNum} 張：${slideTitle}`;
      this.highlightActiveTranscriptItem();
    }
  }

  renderChapterMarkers() {
    const container = document.getElementById('chapter-markers');
    container.innerHTML = '';
    const dur = this.getEffectiveDuration();
    const slides = this.currentTextAssets.slides || [];
    slides.forEach((s) => {
      const pct = Math.min(99, Math.max(0.5, (s.start / dur) * 100));
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'chapter-dot';
      dot.style.left = `${pct}%`;
      const title = this.currentBook.slideTitles[s.n - 1] || `第 ${s.n} 張投影片`;
      dot.title = `第 ${s.n} 張投影片（${window.SRTParser.formatTime(s.start)}）：${title}`;
      dot.setAttribute('aria-label', dot.title);
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        this.seekTo(s.start + 0.05);
        if (this.video.paused) this.playVideo();
        this.showToast(`跳轉至【第 ${s.n} 張投影片】${title}`);
      });
      container.appendChild(dot);
    });
  }

  toggleHdPip(force) {
    this.hdPipOpen = typeof force === 'boolean' ? force : !this.hdPipOpen;
    document.getElementById('hd-pip-panel').hidden = !this.hdPipOpen;
    document.getElementById('btn-hd-pip').classList.toggle('active', this.hdPipOpen);
  }

  startPipRenderLoop() {
    const drawContain = (source, sw, sh) => {
      const cw = this.pipCanvas.width;
      const ch = this.pipCanvas.height;
      this.pipCtx.fillStyle = '#0B0D14';
      this.pipCtx.fillRect(0, 0, cw, ch);
      if (!sw || !sh) return;
      const scale = Math.min(cw / sw, ch / sh);
      const dw = sw * scale;
      const dh = sh * scale;
      const dx = (cw - dw) / 2;
      const dy = (ch - dh) / 2;
      this.pipCtx.drawImage(source, dx, dy, dw, dh);
    };

    const draw = () => {
      if (this.hdPipOpen && this.pipCtx) {
        if (!this.video.paused && this.video.readyState >= 2) {
          drawContain(this.video, this.video.videoWidth || 1080, this.video.videoHeight || 1920);
        } else if (this.scene3D.idleCanvas) {
          drawContain(this.scene3D.idleCanvas, this.scene3D.idleCanvas.width, this.scene3D.idleCanvas.height);
        }
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  toggleDrawer(force) {
    const isOpen = document.body.classList.contains('drawer-open');
    const next = typeof force === 'boolean' ? force : !isOpen;
    document.body.classList.toggle('drawer-open', next);
    document.getElementById('btn-toggle-drawer').classList.toggle('active', next);
  }

  openDrawerTab(tabName) {
    this.toggleDrawer(true);
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-pane').forEach((pane) => {
      pane.hidden = pane.id !== `pane-${tabName}`;
    });
  }

  handle3DHover(meta, x, y) {
    const tip = document.getElementById('hover-tooltip');
    if (!meta) {
      tip.hidden = true;
      return;
    }
    document.getElementById('hover-title').textContent = meta.title;
    document.getElementById('hover-sub').textContent = meta.subtitle;
    tip.style.left = `${Math.min(x, window.innerWidth - 270)}px`;
    tip.style.top = `${Math.max(50, y)}px`;
    tip.hidden = false;
  }

  async handle3DInteract(meta, worldPos) {
    if (!meta) return;

    switch (meta.type) {
      case 'screen':
        this.scene3D.goToPreset('screen');
        this.setActiveCameraButton('screen');
        this.togglePlay();
        break;

      case 'curtain': {
        const opened = this.scene3D.toggleCurtain();
        window.CinemaAudio.playCurtainSweep(opened);
        this.showToast(opened ? '電動紅幕已拉開' : '電動紅幕已闔上');
        break;
      }

      case 'projector':
        window.CinemaAudio.playUIClick('A5');
        this.scene3D.goToPreset('booth');
        this.setActiveCameraButton('booth');
        this.showToast('🎥 放映室視角：35mm 雙膠捲盤隨說書影片同步轉動中');
        break;

      case 'popcorn':
        this.scene3D.triggerPopcornBurst();
        window.CinemaAudio.playPopcornBurst();
        this.showToast('🍿 啵啵啵！熱騰騰焦糖爆米花出爐囉！');
        break;

      case 'vinyl': {
        const playing = await window.CinemaAudio.toggleLoungeMusic();
        this.scene3D.setVinylPlaying(playing);
        document.getElementById('btn-lounge-audio').classList.toggle('active', playing);
        this.showToast(playing ? '🎵 黑膠留聲機開始播放暖調環境音樂' : '已關閉黑膠留聲機環境音樂');
        break;
      }

      case 'bookItem':
        window.CinemaAudio.playUIClick('G5');
        await this.selectBook(meta.bookTitle, true);
        this.showToast(`🎬 正在為您放映《${meta.bookTitle}》說書電影`);
        break;

      case 'mailbox':
        window.CinemaAudio.playUIClick('E5');
        this.openMailboxModal();
        break;

      case 'moodOrb':
        window.CinemaAudio.playUIClick('C5');
        this.openMoodModal();
        break;

      case 'character':
        this.openCharacterDialog(meta.characterId, meta.characterIndex, worldPos);
        break;
    }
  }

  openCharacterDialog(characterId, charIdx, worldPos) {
    const charData = (window.CINEMA_CHARACTERS || []).find((c) => c.id === characterId);
    if (!charData) return;

    this.scene3D.triggerCharacterWave(characterId);
    if (worldPos) {
      this.scene3D.focusWorldPoint(worldPos);
    }

    if (characterId === 'cat-linu') {
      window.CinemaAudio.playCatMeow();
    } else {
      window.CinemaAudio.playCharacterGreeting(charIdx);
    }

    const dialog = document.getElementById('character-dialog');
    document.getElementById('char-dot').style.background = charData.shirtColor;
    document.getElementById('char-name').textContent = charData.name;
    document.getElementById('char-role').textContent = `${charData.role}｜${charData.zone}`;
    document.getElementById('char-greeting').textContent = charData.greeting;
    document.getElementById('char-sel-note').textContent = `✦ 心靈共鳴：${charData.selPrompt}`;

    const actionsWrap = document.getElementById('char-actions');
    actionsWrap.innerHTML = '';
    (charData.actions || []).forEach((act) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-action-btn';
      btn.textContent = act.label;
      btn.addEventListener('click', () => {
        if (act.action === 'selectBook') {
          this.selectBook(act.bookTitle, true);
          dialog.hidden = true;
        } else if (act.action === 'openTab') {
          this.openDrawerTab(act.tab);
        } else if (act.action === 'popPopcorn') {
          this.scene3D.triggerPopcornBurst();
          window.CinemaAudio.playPopcornBurst();
        } else if (act.action === 'openMailboxModal') {
          this.openMailboxModal();
        } else if (act.action === 'openTeacherSpotlight') {
          this.openTeacherModal();
        } else if (act.action === 'cameraPreset') {
          this.scene3D.goToPreset(act.preset);
        } else if (act.action === 'petCat') {
          this.scene3D.triggerCharacterWave('cat-linu');
          window.CinemaAudio.playCatMeow();
          this.showToast('🐾 貍奴開心地跳起來呼嚕呼嚕～');
        } else if (act.action === 'randomBook') {
          const rand = this.books[Math.floor(Math.random() * this.books.length)];
          this.selectBook(rand.title, true);
          dialog.hidden = true;
          this.showToast(`🐾 貍奴為你叼來了命定好書：《${rand.title}》！`);
        }
      });
      actionsWrap.appendChild(btn);
    });

    dialog.hidden = false;
  }

  renderFilterChips() {
    const wrap = document.getElementById('sel-filter-chips');
    wrap.innerHTML = '';
    const items = [
      { id: 'all', label: '全部十書 (10)' },
      ...Object.values(window.SEL_COMPETENCIES).map((c) => ({ id: c.id, label: c.name }))
    ];
    items.forEach((item) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `chip ${this.activeSelFilter === item.id ? 'active' : ''}`;
      chip.textContent = item.label;
      chip.addEventListener('click', () => {
        this.activeSelFilter = item.id;
        this.renderFilterChips();
        this.renderBookList();
      });
      wrap.appendChild(chip);
    });
  }

  renderBookList() {
    const listEl = document.getElementById('book-list');
    listEl.innerHTML = '';
    const filtered = this.books.filter(
      (b) => this.activeSelFilter === 'all' || b.selPrimary === this.activeSelFilter || b.selSecondary === this.activeSelFilter
    );

    filtered.forEach((book) => {
      const card = document.createElement('div');
      card.className = `book-card ${book.title === this.currentBook.title ? 'active' : ''}`;
      const sel1 = window.SEL_COMPETENCIES[book.selPrimary];
      const watched = !!this.progress.watched[book.title];
      const selDone = !!this.progress.selDone[book.title];

      card.innerHTML = `
        <div class="book-card-top">
          <div>
            <div class="book-card-title">${book.index}.《${book.title}》</div>
            <div class="book-card-author">${book.author} · ${book.category}</div>
          </div>
          <span class="book-pill-index">${book.title === this.currentBook.title ? '放映中' : '選播'}</span>
        </div>
        <div class="book-card-tagline">${book.tagline}</div>
        <div class="book-card-badges">
          <span class="badge-sel" style="color:${sel1.color}; border:1px solid ${sel1.color}55">✦ ${sel1.name}</span>
          ${watched ? '<span class="badge-done">✓ 已觀影</span>' : ''}
          ${selDone ? '<span class="badge-done">♥ 已完成 SEL</span>' : ''}
        </div>
      `;
      card.addEventListener('click', () => {
        window.CinemaAudio.playUIClick('F5');
        this.selectBook(book.title, true);
      });
      listEl.appendChild(card);
    });
  }

  renderTranscriptPane() {
    const container = document.getElementById('transcript-content');
    container.innerHTML = '';
    const q = this.transcriptSearchQuery.toLowerCase();

    if (this.transcriptViewMode === 'slides') {
      const slides = this.currentTextAssets.slides || [];
      slides.forEach((s) => {
        const title = this.currentBook.slideTitles[s.n - 1] || `第 ${s.n} 張投影片`;
        if (q && !s.text.toLowerCase().includes(q) && !title.toLowerCase().includes(q)) return;

        const div = document.createElement('div');
        div.className = `slide-card ${s.n === this.activeSlideNum ? 'current' : ''}`;
        div.dataset.slideNum = s.n;
        div.innerHTML = `
          <div class="slide-card-head">
            <span>【第 ${s.n} 張投影片】${title}</span>
            <span class="slide-time">▶ ${window.SRTParser.formatTime(s.start)}</span>
          </div>
          <p class="slide-card-text">${s.text}</p>
        `;
        div.addEventListener('click', () => {
          this.seekTo(s.start + 0.05);
          if (this.video.paused) this.playVideo();
        });
        container.appendChild(div);
      });
    } else {
      const cues = this.currentTextAssets.cues || [];
      cues.forEach((cue, idx) => {
        if (q && !cue.t.toLowerCase().includes(q)) return;
        const row = document.createElement('div');
        row.className = `srt-cue-row ${idx === this.activeCueIndex ? 'current' : ''}`;
        row.dataset.cueIdx = idx;
        row.innerHTML = `
          <span class="srt-cue-time">${window.SRTParser.formatTime(cue.s)}</span>
          <span>${cue.t}</span>
        `;
        row.addEventListener('click', () => {
          this.seekTo(cue.s + 0.02);
          if (this.video.paused) this.playVideo();
        });
        container.appendChild(row);
      });
    }

    if (!container.children.length) {
      container.innerHTML = '<p style="color:var(--text-muted); font-size:0.86rem;">找不到符合關鍵字的段落，請嘗試其他關鍵詞。</p>';
    }
  }

  highlightActiveTranscriptItem() {
    const container = document.getElementById('transcript-content');
    if (!container) return;

    if (this.transcriptViewMode === 'slides') {
      container.querySelectorAll('.slide-card').forEach((el) => {
        const active = parseInt(el.dataset.slideNum, 10) === this.activeSlideNum;
        el.classList.toggle('current', active);
      });
    } else {
      container.querySelectorAll('.srt-cue-row').forEach((el) => {
        const active = parseInt(el.dataset.cueIdx, 10) === this.activeCueIndex;
        el.classList.toggle('current', active);
        if (active && !this.transcriptSearchQuery) {
          el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    }
  }

  renderSELPane() {
    const book = this.currentBook;
    const pane = document.getElementById('sel-dynamic-content');
    const sel1 = window.SEL_COMPETENCIES[book.selPrimary];
    const sel2 = window.SEL_COMPETENCIES[book.selSecondary];

    pane.innerHTML = `
      <div class="sel-section-box">
        <h3 class="sel-section-title">《${book.title}》× 社會情緒學習 (SEL)</h3>
        <div class="book-card-badges" style="margin-bottom:8px;">
          <span class="badge-sel" style="color:${sel1.color}; border:1px solid ${sel1.color}66">主素養：${sel1.name}</span>
          <span class="badge-sel" style="color:${sel2.color}; border:1px solid ${sel2.color}66">次素養：${sel2.name}</span>
        </div>
        <p style="margin:0; font-size:0.86rem; line-height:1.6; color:var(--text-secondary);">${book.selSummary}</p>
        <blockquote class="sel-quote">「${book.quote}」</blockquote>
      </div>

      <div class="sel-section-box" id="scenario-box">
        <h3 class="sel-section-title">🌱 高中校園情境抉擇：${book.selScenario.title}</h3>
        <p style="margin:0 0 8px; font-size:0.86rem; line-height:1.6;">${book.selScenario.situation}</p>
        <div id="scenario-choices"></div>
        <div id="scenario-feedback" class="feedback-banner" hidden></div>
      </div>

      <div class="sel-section-box">
        <h3 class="sel-section-title">🎯 說書重點理解小測驗（共 3 題）</h3>
        <div id="quiz-container"></div>
      </div>
    `;

    // 綁定情境抉擇選項
    const choicesWrap = pane.querySelector('#scenario-choices');
    const feedbackEl = pane.querySelector('#scenario-feedback');
    book.selScenario.choices.forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      btn.textContent = ch.label;
      btn.addEventListener('click', () => {
        choicesWrap.querySelectorAll('.choice-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        feedbackEl.innerHTML = `<strong>【${ch.selTag}】</strong><br>${ch.feedback}`;
        feedbackEl.hidden = false;
        this.progress.selDone[book.title] = true;
        this.saveProgress();
        this.renderStampPassport();
        this.renderBookList();
        window.CinemaAudio.playMoodChord(['C4', 'E4', 'G4', 'C5']);
      });
      choicesWrap.appendChild(btn);
    });

    // 綁定 3 題書籍理解測驗
    const quizWrap = pane.querySelector('#quiz-container');
    let correctCount = 0;
    const answered = new Set();

    book.quiz.forEach((item, qIdx) => {
      const block = document.createElement('div');
      block.className = 'quiz-item';
      block.innerHTML = `<p class="quiz-q">Q${qIdx + 1}. ${item.q}</p><div class="opts"></div><div class="feedback-banner exp" hidden></div>`;
      const optsDiv = block.querySelector('.opts');
      const expDiv = block.querySelector('.exp');

      item.options.forEach((optText, optIdx) => {
        const optBtn = document.createElement('button');
        optBtn.type = 'button';
        optBtn.className = 'quiz-opt-btn';
        optBtn.textContent = `${['A', 'B', 'C', 'D'][optIdx]}. ${optText}`;
        optBtn.addEventListener('click', () => {
          if (answered.has(qIdx)) return;
          answered.add(qIdx);
          const isRight = optIdx === item.answer;
          optBtn.classList.add(isRight ? 'correct' : 'wrong');
          if (!isRight) {
            optsDiv.children[item.answer]?.classList.add('correct');
          } else {
            correctCount++;
          }
          expDiv.innerHTML = `${isRight ? '✅ 答對了！' : '💡 解析提醒：'}${item.exp}`;
          expDiv.hidden = false;
          window.CinemaAudio.playQuizFeedback(isRight);

          if (answered.size === book.quiz.length) {
            this.progress.quizScores[book.title] = correctCount;
            this.progress.selDone[book.title] = true;
            this.saveProgress();
            this.renderStampPassport();
            this.renderBookList();
            this.showToast(`《${book.title}》測驗完成！答對 ${correctCount} / ${book.quiz.length} 題`);
          }
        });
        optsDiv.appendChild(optBtn);
      });

      quizWrap.appendChild(block);
    });
  }

  renderStampPassport() {
    const grid = document.getElementById('stamp-grid');
    grid.innerHTML = '';
    let earnedTotal = 0;

    this.books.forEach((b) => {
      const done = !!(this.progress.watched[b.title] || this.progress.selDone[b.title]);
      if (done) earnedTotal++;
      const cell = document.createElement('div');
      cell.className = `stamp-cell ${done ? 'earned' : ''}`;
      cell.innerHTML = `<div>${done ? '🎟️' : '○'}</div><div>${b.title}</div>`;
      cell.title = `點擊切換至《${b.title}》`;
      cell.addEventListener('click', () => this.selectBook(b.title, false));
      grid.appendChild(cell);
    });

    document.getElementById('stamp-summary').textContent = `已收集 ${earnedTotal} / 10 枚書影院心靈票章`;
  }

  renderPassportNoteEditor() {
    const book = this.currentBook;
    document.getElementById('note-book-heading').textContent = `✍️《${book.title}》個人反思與學習單`;
    document.getElementById('note-prompt-text').textContent = book.reflectionPrompt;
    document.getElementById('reflection-input').value = this.progress.notes[book.title] || '';

    const tgList = document.getElementById('teacher-guide-list');
    tgList.innerHTML = book.teacherGuide.map((g) => `<li style="margin-bottom:6px;">${g}</li>`).join('');
  }

  openMoodModal() {
    const modal = document.getElementById('mood-modal');
    const grid = document.getElementById('mood-grid');
    const recBox = document.getElementById('mood-recommendation');
    grid.innerHTML = '';

    (window.MOOD_CHECKINS || []).forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mood-btn ${this.progress.lastMood === m.id ? 'active' : ''}`;
      btn.innerHTML = `
        <div style="font-size:1.45rem; margin-bottom:4px;">${m.emoji}</div>
        <div style="font-weight:700; font-size:0.9rem; color:${m.color};">${m.label}</div>
      `;
      btn.addEventListener('click', () => {
        this.progress.lastMood = m.id;
        this.saveProgress();
        this.scene3D.setMoodOrbColor(m.color);
        window.CinemaAudio.playMoodChord(m.chord);
        grid.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');

        recBox.hidden = false;
        recBox.innerHTML = `
          <p style="margin:0 0 10px;">${m.message}</p>
          <div class="char-actions" id="mood-book-btns"></div>
        `;
        const btnWrap = recBox.querySelector('#mood-book-btns');
        m.recommendedBooks.forEach((title) => {
          const bBtn = document.createElement('button');
          bBtn.type = 'button';
          bBtn.className = 'char-action-btn';
          bBtn.textContent = `▶ 放映《${title}》`;
          bBtn.addEventListener('click', () => {
            modal.hidden = true;
            this.selectBook(title, true);
          });
          btnWrap.appendChild(bBtn);
        });
      });
      grid.appendChild(btn);
    });

    modal.hidden = false;
  }

  openMailboxModal() {
    const modal = document.getElementById('mailbox-modal');
    this.renderWorryLettersList();
    modal.hidden = false;
  }

  submitWorryLetter() {
    const input = document.getElementById('worry-input');
    const text = input.value.trim();
    if (!text) {
      this.showToast('請先寫下一句你的心情、煩惱或給自己的鼓勵喔！');
      return;
    }

    const warmReplies = [
      '謝謝你願意把這份心情寫下來。就像《解憂雜貨店》的浪矢爺爺說的，願意誠實面對迷惘本身就是很大的勇氣，慢慢來，你並不孤單。',
      '收到你的來信了！如果這件事牽涉到別人的眼光，試著用《被討厭的勇氣》練習「課題分離」，先溫柔照顧好今天自己的心。',
      '這段日子辛苦你了！當目標看起來很遠時，記得《原子習慣》的「兩分鐘法則」，今天只要完成一件照顧自己的小事就非常棒了！',
      '有時候心裡下著雨也沒關係，《挪威的森林》與《海邊的房間》都提醒我們：允許安靜與脆弱存在，文字與時間會陪你慢慢走過去。'
    ];
    const reply = warmReplies[this.progress.worryLetters.length % warmReplies.length];

    this.progress.worryLetters.unshift({
      date: new Date().toLocaleDateString('zh-TW'),
      book: this.currentBook.title,
      worry: text,
      reply
    });
    input.value = '';
    this.saveProgress();
    this.renderWorryLettersList();
    window.CinemaAudio.playMoodChord(['F4', 'A4', 'C5', 'E5']);
    this.showToast('📮 信件已投遞！牛奶箱裡收到了一封溫暖回信');
  }

  renderWorryLettersList() {
    const wrap = document.getElementById('worry-letters-list');
    const list = this.progress.worryLetters || [];
    if (!list.length) {
      wrap.innerHTML = '<p style="color:var(--text-muted); font-size:0.85rem;">牛奶箱目前還沒有信件，寫下第一張心靈回信卡吧！</p>';
      return;
    }
    wrap.innerHTML = list
      .slice(0, 5)
      .map(
        (item) => `
        <div class="sel-section-box" style="margin-top:10px;">
          <div style="font-size:0.75rem; color:var(--text-muted); margin-bottom:4px;">${item.date} · 觀賞《${item.book}》時投遞</div>
          <div style="font-size:0.88rem; margin-bottom:8px;"><strong>你的來信：</strong>${item.worry.replace(/</g, '&lt;')}</div>
          <div style="font-size:0.84rem; color:#DDF6EC; border-left:3px solid var(--sage-mint); padding-left:10px;">
            <strong>🥛 牛奶箱溫暖回信：</strong>${item.reply}
          </div>
        </div>
      `
      )
      .join('');
  }

  openTeacherModal() {
    const book = this.currentBook;
    const sel1 = window.SEL_COMPETENCIES[book.selPrimary];
    document.getElementById('teacher-book-title').textContent = `《${book.title}》課堂討論與 SEL 教學引導`;
    document.getElementById('teacher-spotlight-body').innerHTML = `
      <div class="sel-section-box">
        <div style="font-size:0.82rem; color:${sel1.color}; font-weight:700; margin-bottom:6px;">
          SEL 核心素養：${sel1.name} (${sel1.en})
        </div>
        <p style="font-size:1.05rem; line-height:1.65; margin:0 0 10px; font-weight:600;">
          💬 小組討論提問：${book.reflectionPrompt}
        </p>
        <ul style="margin:0; padding-left:20px; font-size:0.9rem; line-height:1.65; color:var(--text-secondary);">
          ${book.teacherGuide.map((t) => `<li>${t}</li>`).join('')}
        </ul>
      </div>
    `;
    this.scene3D.setLightingMode('discussion');
    document.getElementById('teacher-modal').hidden = false;
  }

  startDiscussionTimer(seconds) {
    this.stopDiscussionTimer();
    this.discussionRemaining = seconds;
    this.updateTimerText();
    window.CinemaAudio.playUIClick('C5');
    this.discussionTimer = setInterval(() => {
      this.discussionRemaining--;
      this.updateTimerText();
      if (this.discussionRemaining <= 0) {
        this.stopDiscussionTimer();
        window.CinemaAudio.playTimerBell();
        this.showToast('🔔 小組討論時間到！請各組準備分享觀點');
      }
    }, 1000);
  }

  stopDiscussionTimer() {
    if (this.discussionTimer) {
      clearInterval(this.discussionTimer);
      this.discussionTimer = null;
    }
  }

  updateTimerText() {
    document.getElementById('timer-display').textContent = window.SRTParser.formatTime(this.discussionRemaining);
  }

  exportLearningSheet() {
    const lines = [
      '====================================================',
      '   暖光書影院 · 十本書說書與 SEL 社會情緒學習紀錄單',
      `   匯出時間：${new Date().toLocaleString('zh-TW')}`,
      '====================================================',
      ''
    ];

    this.books.forEach((b) => {
      const watched = this.progress.watched[b.title] ? '已觀影' : '未觀影';
      const score = this.progress.quizScores[b.title] !== undefined ? `${this.progress.quizScores[b.title]}/3` : '尚未作答';
      const note = this.progress.notes[b.title] || '（尚未填寫個人反思）';
      const sel = window.SEL_COMPETENCIES[b.selPrimary]?.name || '';
      lines.push(`【${b.index}. 《${b.title}》— ${b.author}】（SEL：${sel}｜狀態：${watched}｜測驗：${score}）`);
      lines.push(`反思提問：${b.reflectionPrompt}`);
      lines.push(`我的筆記：${note}`);
      lines.push('----------------------------------------------------');
    });

    if (this.progress.worryLetters.length > 0) {
      lines.push('\n【解憂牛奶箱投遞紀錄】');
      this.progress.worryLetters.forEach((w, i) => {
        lines.push(`${i + 1}. (${w.date} / 《${w.book}》) 來信：${w.worry}`);
        lines.push(`   回信：${w.reply}`);
      });
    }

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `暖光書影院_SEL閱讀學習單_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('📄 已匯出下載「SEL 閱讀學習紀錄單」！');
  }

  setupPWAInstall() {
    const installBtn = document.getElementById('btn-pwa-install');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      installBtn.hidden = false;
    });

    installBtn.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      this.deferredInstallPrompt.prompt();
      await this.deferredInstallPrompt.userChoice;
      this.deferredInstallPrompt = null;
      installBtn.hidden = true;
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.app = new HeartlightCinemaApp();
});
