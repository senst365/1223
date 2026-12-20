/* ==========================================================================
   深化 AI 備課力：互動網頁簡報控制腳本
   ========================================================================== */
(function () {
  'use strict';

  const slides = Array.from(document.querySelectorAll('.slide'));
  const totalSlides = slides.length;
  let currentIndex = 0;

  const prevBtn = document.getElementById('btn-prev');
  const nextBtn = document.getElementById('btn-next');
  const counterEl = document.getElementById('slide-counter-num');
  const chapterEl = document.getElementById('chapter-indicator');
  const progressFill = document.getElementById('progress-fill');
  const notesPanel = document.getElementById('notes-panel');
  const notesBody = document.getElementById('notes-panel-body');
  const notesBtn = document.getElementById('btn-notes');
  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  /* ------------------------------------------------------------------------
     Toast Feedback
     ------------------------------------------------------------------------ */
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2200);
  }

  /* ------------------------------------------------------------------------
     Clipboard Copy (Modern API + Fallback for offline/file://)
     ------------------------------------------------------------------------ */
  function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('execCommand copy failed'));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  function bindCopyButton(btn, getText) {
    const origHTML = btn.innerHTML;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const text = getText();
      copyTextToClipboard(text)
        .then(() => {
          btn.classList.add('copied');
          btn.innerHTML =
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg><span>已複製！</span>';
          showToast('已複製到剪貼簿，可直接貼給 AI 或分享給夥伴！');
          setTimeout(() => {
            btn.classList.remove('copied');
            btn.innerHTML = origHTML;
          }, 2000);
        })
        .catch(() => {
          showToast('複製失敗，請手動選取文字複製');
        });
    });
  }

  /* ------------------------------------------------------------------------
     Slide State & Progressive Reveal (.fragment)
     ------------------------------------------------------------------------ */
  function getFragments(slide) {
    return Array.from(slide.querySelectorAll('.fragment'));
  }

  function revealAllFragments(slide) {
    getFragments(slide).forEach((el) => el.classList.add('visible'));
  }

  function resetFragments(slide) {
    getFragments(slide).forEach((el) => el.classList.remove('visible'));
  }

  function updateNotes() {
    const slide = slides[currentIndex];
    const aside = slide.querySelector('aside.notes');
    if (aside && aside.innerHTML.trim()) {
      notesBody.innerHTML = aside.innerHTML;
    } else {
      notesBody.innerHTML = '<p style="opacity:.75;margin:0;">本頁無額外講者備忘稿。</p>';
    }
  }

  function updateUI() {
    const slide = slides[currentIndex];
    const num = currentIndex + 1;
    counterEl.textContent = `${num} / ${totalSlides}`;
    const chapter = slide.getAttribute('data-chapter') || '';
    chapterEl.textContent = chapter;
    chapterEl.style.display = chapter ? '' : 'none';

    const pct = totalSlides > 1 ? ((num - 1) / (totalSlides - 1)) * 100 : 100;
    progressFill.style.width = `${pct}%`;

    prevBtn.disabled = currentIndex === 0;
    const unrevealed = getFragments(slide).some((f) => !f.classList.contains('visible'));
    if (currentIndex === totalSlides - 1 && !unrevealed) {
      nextBtn.disabled = true;
    } else {
      nextBtn.disabled = false;
    }

    updateNotes();
    updateTocActive();

    // Update URL hash cleanly without scrolling page
    const targetHash = `#slide-${num}`;
    if (window.location.hash !== targetHash) {
      try {
        history.replaceState(null, '', targetHash);
      } catch (_) {
        // ignore in restricted contexts
      }
    }
  }

  function goTo(index, opts = {}) {
    const clamped = Math.max(0, Math.min(totalSlides - 1, index));
    const goingBack = clamped < currentIndex;

    slides[currentIndex].classList.remove('active');
    currentIndex = clamped;
    const activeSlide = slides[currentIndex];
    activeSlide.classList.add('active');
    activeSlide.scrollTop = 0;

    if (opts.revealAll || goingBack) {
      revealAllFragments(activeSlide);
    } else {
      resetFragments(activeSlide);
    }

    updateUI();
  }

  function next() {
    const activeSlide = slides[currentIndex];
    const hidden = getFragments(activeSlide).filter((f) => !f.classList.contains('visible'));
    if (hidden.length > 0) {
      hidden[0].classList.add('visible');
      updateUI();
      return;
    }
    if (currentIndex < totalSlides - 1) {
      goTo(currentIndex + 1);
    }
  }

  function prev() {
    if (currentIndex > 0) {
      goTo(currentIndex - 1, { revealAll: true });
    }
  }

  /* ------------------------------------------------------------------------
     Modals & Lightbox
     ------------------------------------------------------------------------ */
  function openModal(id) {
    closeAllModals();
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('open');
      el.setAttribute('aria-hidden', 'false');
    }
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop.open').forEach((m) => {
      m.classList.remove('open');
      m.setAttribute('aria-hidden', 'true');
    });
  }

  function isAnyModalOpen() {
    return !!document.querySelector('.modal-backdrop.open');
  }

  function openLightbox(src, caption) {
    const img = document.getElementById('lightbox-img');
    const cap = document.getElementById('lightbox-caption');
    if (img) {
      img.src = src;
      img.alt = caption || '原版教學圖解';
    }
    if (cap) cap.textContent = caption || '';
    openModal('modal-lightbox');
  }

  /* ------------------------------------------------------------------------
     Auto-build TOC & Prompts Vault from DOM
     ------------------------------------------------------------------------ */
  function buildTOC() {
    const container = document.getElementById('toc-list');
    if (!container) return;
    container.innerHTML = '';
    slides.forEach((slide, idx) => {
      const title = slide.getAttribute('data-title') || `第 ${idx + 1} 頁`;
      const chapter = slide.getAttribute('data-chapter') || '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item';
      btn.setAttribute('data-toc-idx', String(idx));
      btn.innerHTML = `
        <span class="toc-num">${String(idx + 1).padStart(2, '0')}</span>
        <span class="toc-text">${escapeHtml(title)}${chapter ? `<br><small style="opacity:.72;font-weight:500;">${escapeHtml(chapter)}</small>` : ''}</span>
      `;
      btn.addEventListener('click', () => {
        goTo(idx, { revealAll: true });
        closeAllModals();
      });
      container.appendChild(btn);
    });
  }

  function updateTocActive() {
    document.querySelectorAll('.toc-item').forEach((item) => {
      const idx = Number(item.getAttribute('data-toc-idx'));
      item.classList.toggle('current', idx === currentIndex);
    });
  }

  function buildPromptsVault() {
    const container = document.getElementById('prompts-vault-list');
    if (!container) return;
    container.innerHTML = '';

    const promptCards = Array.from(document.querySelectorAll('.slide .prompt-card'));
    promptCards.forEach((card) => {
      const slide = card.closest('.slide');
      const slideIdx = slides.indexOf(slide);
      const title = card.getAttribute('data-prompt-title') || '提示詞';
      const bodyEl = card.querySelector('.prompt-body');
      const rawText = bodyEl ? bodyEl.textContent : '';

      const wrap = document.createElement('div');
      wrap.className = 'prompt-card';
      wrap.innerHTML = `
        <div class="prompt-header">
          <div class="prompt-label">
            <span>P.${slideIdx + 1}｜${escapeHtml(title)}</span>
          </div>
          <div class="prompt-header-actions">
            <button type="button" class="expand-btn" data-jump-slide="${slideIdx}">跳至此頁</button>
            <button type="button" class="copy-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span>複製提示詞</span>
            </button>
          </div>
        </div>
        <pre class="prompt-body compact">${escapeHtml(rawText)}</pre>
      `;

      const copyBtn = wrap.querySelector('.copy-btn');
      bindCopyButton(copyBtn, () => rawText);

      const jumpBtn = wrap.querySelector('[data-jump-slide]');
      jumpBtn.addEventListener('click', () => {
        goTo(slideIdx, { revealAll: true });
        closeAllModals();
      });

      container.appendChild(wrap);
    });
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ------------------------------------------------------------------------
     Wire Up Prompt Copy, Expand, Tabs, Visuals, Navigation
     ------------------------------------------------------------------------ */
  function initInteractions() {
    // All inline prompt cards
    document.querySelectorAll('.slide .prompt-card').forEach((card) => {
      const copyBtn = card.querySelector('.copy-btn');
      const bodyEl = card.querySelector('.prompt-body');
      if (copyBtn && bodyEl) {
        bindCopyButton(copyBtn, () => bodyEl.textContent);
      }
      const expandBtn = card.querySelector('.expand-btn');
      if (expandBtn && bodyEl) {
        expandBtn.addEventListener('click', () => {
          const isExp = bodyEl.classList.toggle('expanded');
          expandBtn.textContent = isExp ? '收合預覽' : '展開全文';
        });
      }
    });

    // Share current slide URL button(s)
    document.querySelectorAll('[data-share-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyTextToClipboard(window.location.href).then(() => {
          showToast('已複製本簡報頁網址，可直接貼給其他老師！');
        });
      });
    });

    // Lightbox triggers
    document.querySelectorAll('[data-lightbox-src]').forEach((el) => {
      el.addEventListener('click', () => {
        openLightbox(
          el.getAttribute('data-lightbox-src'),
          el.getAttribute('data-lightbox-caption') || ''
        );
      });
    });

    // Jump buttons (e.g. cover CTA)
    document.querySelectorAll('[data-go-slide]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-go-slide'));
        goTo(idx);
      });
    });

    // Modal triggers
    document.querySelectorAll('[data-open-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openModal(btn.getAttribute('data-open-modal'));
      });
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeAllModals();
      });
    });
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', closeAllModals);
    });

    // Slide tabs (Slide 19 DIY Skill)
    document.querySelectorAll('.tab-group').forEach((group) => {
      const btns = Array.from(group.querySelectorAll('.tab-btn'));
      const panels = Array.from(group.querySelectorAll('.tab-panel'));
      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetId = btn.getAttribute('data-tab');
          btns.forEach((b) => {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
          });
          panels.forEach((p) => {
            p.classList.toggle('active', p.id === targetId);
          });
        });
      });
    });

    // Prev / Next buttons
    prevBtn.addEventListener('click', prev);
    nextBtn.addEventListener('click', next);

    // Speaker notes toggle
    notesBtn.addEventListener('click', () => {
      const open = notesPanel.classList.toggle('open');
      notesBtn.classList.toggle('active', open);
    });
    document.getElementById('btn-notes-close').addEventListener('click', () => {
      notesPanel.classList.remove('open');
      notesBtn.classList.remove('active');
    });

    // Fullscreen toggle
    const fsBtn = document.getElementById('btn-fullscreen');
    fsBtn.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => {
      fsBtn.classList.toggle('active', !!document.fullscreenElement);
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        showToast('瀏覽器未允許自動全螢幕，可按 F11 切換');
      });
    } else {
      document.exitFullscreen?.();
    }
  }

  /* ------------------------------------------------------------------------
     Keyboard Navigation (Safe against form inputs / buttons / modals)
     ------------------------------------------------------------------------ */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isAnyModalOpen()) {
        closeAllModals();
        e.preventDefault();
      } else if (notesPanel.classList.contains('open')) {
        notesPanel.classList.remove('open');
        notesBtn.classList.remove('active');
      }
      return;
    }

    if (isAnyModalOpen()) return;

    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    const isInteractive = ['input', 'textarea', 'select', 'button', 'a'].includes(tag) || e.target.isContentEditable;
    if (isInteractive && (e.key === ' ' || e.key === 'Enter')) {
      return;
    }

    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !isInteractive)) {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      prev();
    } else if (e.key === 'Home') {
      e.preventDefault();
      goTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goTo(totalSlides - 1, { revealAll: true });
    } else if ((e.key === 'n' || e.key === 'N') && !isInteractive) {
      e.preventDefault();
      const open = notesPanel.classList.toggle('open');
      notesBtn.classList.toggle('active', open);
    } else if ((e.key === 'f' || e.key === 'F') && !isInteractive) {
      e.preventDefault();
      toggleFullscreen();
    }
  });

  /* ------------------------------------------------------------------------
     Touch Swipe Navigation (Never interferes with vertical scroll or prompt box)
     ------------------------------------------------------------------------ */
  let touchStartX = 0;
  let touchStartY = 0;
  let touchInScrollablePre = false;

  const deckStage = document.getElementById('deck-stage');
  deckStage.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchInScrollablePre = !!e.target.closest('pre, .data-table');
  }, { passive: true });

  deckStage.addEventListener('touchend', (e) => {
    if (touchInScrollablePre || isAnyModalOpen()) return;
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 58 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) next();
      else prev();
    }
  }, { passive: true });

  /* ------------------------------------------------------------------------
     Initial Load (Read #slide-N hash if shared)
     ------------------------------------------------------------------------ */
  buildTOC();
  buildPromptsVault();
  initInteractions();

  const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  const initialIdx = hashMatch ? Math.max(0, Math.min(totalSlides - 1, Number(hashMatch[1]) - 1)) : 0;
  slides[0].classList.remove('active');
  currentIndex = initialIdx;
  slides[currentIndex].classList.add('active');
  if (initialIdx > 0) revealAllFragments(slides[currentIndex]);
  updateUI();

  window.addEventListener('hashchange', () => {
    const m = window.location.hash.match(/^#slide-(\d+)$/);
    if (m) {
      const idx = Math.max(0, Math.min(totalSlides - 1, Number(m[1]) - 1));
      if (idx !== currentIndex) {
        goTo(idx, { revealAll: true });
      }
    }
  });
})();
