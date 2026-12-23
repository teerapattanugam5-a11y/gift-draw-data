/* ========================================
   จับของขวัญปีใหม่ — app.js
   ระบบลงทะเบียนคิว + จับฉลาก (localStorage)
   ======================================== */

(function () {
  'use strict';

  // ---------- Constants / storage keys ----------
  const STORAGE_KEY = 'nys_gift_v1';
  const DEFAULT_PRIZES = [
    { name: 'ตุ๊กตาหมีน่ารัก', qty: 1, initialQty: 1 },
    { name: 'บัตรกำนัลมูลค่า 500 บาท', qty: 1, initialQty: 1 },
    { name: 'หูฟังไร้สาย', qty: 1, initialQty: 1 },
    { name: 'หม้อทอดไร้น้ำมัน', qty: 1, initialQty: 1 },
    { name: 'เครื่องชงกาแฟ', qty: 1, initialQty: 1 },
    { name: 'กระเป๋าเป้ดีไซน์เก๋', qty: 1, initialQty: 1 },
    { name: 'ชุดเครื่องครัว', qty: 1, initialQty: 1 },
    { name: 'น้ำหอมแบรนด์เนม', qty: 1, initialQty: 1 },
    { name: 'สายชาร์จด่วน แบรนด์ดัง', qty: 1, initialQty: 1 },
    { name: 'ตะกร้าผลไม้พรีเมียม', qty: 1, initialQty: 1 },
  ];

  // ---------- State ----------
  let state = {
    participants: [], // { id, name, dept, classRoom, queueNo, joinedAt, prize, drawnAt }
    prizes: [...DEFAULT_PRIZES],
    centralDraws: [], // { id, name, code, type, dept, classRoom, prize, drawnAt } — รางวัลส่วนกลาง
    giftExchange: {
      active: false,
      currentDrawerId: null,
      chain: [], // { drawerId, drawerCode, drawerName, targetId, targetCode, targetName }
      completed: false,
    },
    animationEnabled: true, // เปิด/ปิดเอฟเฟกต์หมุนชื่อก่อนสุ่ม
  };

  // ---------- DOM elements ----------
  const els = {
    tabs: document.querySelectorAll('.tab'),
    panels: document.querySelectorAll('.panel'),

    formRegister: document.getElementById('form-register'),
    inputName: document.getElementById('input-name'),
    inputRegType: document.getElementById('input-reg-type'),
    inputDept: document.getElementById('input-dept'),
    inputClass: document.getElementById('input-class'),
    btnRegister: document.getElementById('btn-register'),
    registerResult: document.getElementById('register-result'),

    tbodyQueue: document.getElementById('tbody-queue'),
    badgeQueueCount: document.getElementById('badge-queue-count'),
    queueEmpty: document.getElementById('queue-empty'),

    selectPrize: document.getElementById('select-prize'),
    btnDraw: document.getElementById('btn-draw'),
    btnDrawAnimate: document.getElementById('btn-draw-animate'),
    drawResult: document.getElementById('draw-result'),
    winnerPrizeText: document.getElementById('winner-prize-text'),
    winnerNameText: document.getElementById('winner-name-text'),
    winnerQueueText: document.getElementById('winner-queue-text'),
    listDrawn: document.getElementById('list-drawn'),

    // Central draw (หางบัตร / รางวัลส่วนกลาง)
    formCentral: document.getElementById('form-central'),
    inputCentralName: document.getElementById('input-central-name'),
    inputCentralNote: document.getElementById('input-central-note'),
    selectCentralPrize: document.getElementById('select-central-prize'),
    btnCentralDraw: document.getElementById('btn-central-draw'),
    btnCentralReset: document.getElementById('btn-central-reset'),
    centralResult: document.getElementById('central-result'),
    badgeCentralCount: document.getElementById('badge-central-count'),
    listCentral: document.getElementById('list-central'),

    // Gift exchange (แลกของขวัญแบบต่อเนื่อง)
    btnGiftStart: document.getElementById('btn-gift-start'),
    btnGiftDraw: document.getElementById('btn-gift-draw'),
    btnGiftReset: document.getElementById('btn-gift-reset'),
    giftExchangeCurrent: document.getElementById('gift-exchange-current'),
    giftCurrentName: document.getElementById('gift-current-name'),
    giftCurrentCode: document.getElementById('gift-current-code'),
    giftResult: document.getElementById('gift-exchange-result'),
    listGiftChain: document.getElementById('list-gift-chain'),

    formPrize: document.getElementById('form-prize'),
    inputPrizeName: document.getElementById('input-prize-name'),
    inputPrizeQty: document.getElementById('input-prize-qty'),
    listPrizes: document.getElementById('list-prizes'),

    btnResetDraw: document.getElementById('btn-reset-draw'),
    btnClearAll: document.getElementById('btn-clear-all'),
    toggleAnimation: document.getElementById('toggle-animation'),
    btnExport: document.getElementById('btn-export'),
    btnImport: document.getElementById('btn-import'),
    inputImport: document.getElementById('input-import'),
  };

  // ---------- Supabase shared participants ----------
  const supabaseClient = (() => {
    const config = window.SUPABASE_CONFIG;
    const sdk = window.supabase;
    if (!config?.url || !config?.publishableKey || !sdk?.createClient) return null;
    return sdk.createClient(config.url, config.publishableKey);
  })();

  let participantsChannel = null;
  let isLoadingSharedParticipants = false;

  function mapParticipant(row) {
    return {
      id: row.id,
      name: row.name,
      dept: row.dept || '—',
      classRoom: row.class_room || '—',
      type: row.participant_type,
      code: row.code,
      queueNo: Number(row.queue_no),
      joinedAt: row.joined_at,
      prize: row.prize || null,
      drawnAt: row.drawn_at || null,
    };
  }

  function setConnectionStatus(message, isError = false) {
    const status = document.getElementById('sync-status');
    if (!status) return;
    status.textContent = message;
    status.dataset.state = isError ? 'error' : 'ok';
  }

  async function refreshSharedParticipants() {
    if (!supabaseClient || isLoadingSharedParticipants) return;
    isLoadingSharedParticipants = true;
    try {
      const { data, error } = await supabaseClient
        .from('participants')
        .select('id,name,dept,class_room,participant_type,code,queue_no,joined_at,prize,drawn_at')
        .order('queue_no', { ascending: true });
      if (error) throw error;
      state.participants = (data || []).map(mapParticipant);
      renderQueue();
      updateDrawButton();
      renderGiftExchange();
      setConnectionStatus('เชื่อมต่อฐานข้อมูลกลางแล้ว • อัปเดตข้อมูลอัตโนมัติ');
    } catch (error) {
      console.error('โหลดข้อมูลผู้เข้าร่วมจาก Supabase ไม่สำเร็จ', error);
      setConnectionStatus('เชื่อมต่อฐานข้อมูลไม่สำเร็จ กรุณาตรวจสอบการตั้งค่า Supabase', true);
      showToast('ไม่สามารถโหลดคิวจากฐานข้อมูลกลางได้', 'warn');
    } finally {
      isLoadingSharedParticipants = false;
    }
  }

  function subscribeParticipants() {
    if (!supabaseClient || participantsChannel) return;
    participantsChannel = supabaseClient
      .channel('public:participants')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'participants' }, () => {
        refreshSharedParticipants();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setConnectionStatus('เชื่อมต่อ Realtime แล้ว');
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionStatus('Realtime ขัดข้อง • กำลังรอการเชื่อมต่อใหม่', true);
        }
      });
  }

  // ---------- Init ----------
  async function init() {
    loadState();
    if (supabaseClient) {
      setConnectionStatus('กำลังเชื่อมต่อฐานข้อมูลกลาง...');
      await refreshSharedParticipants();
      subscribeParticipants();
    } else {
      setConnectionStatus('โหมดข้อมูลในเครื่อง • ยังไม่ได้โหลด Supabase SDK/config');
    }
    renderPrizes();
    renderQueue();
    renderDrawnList();
    renderCentralDraws();
    updateDrawButton();
    bindEvents();
    renderGiftExchange();
    showToast('ยินดีต้อนรับสู่ระบบจับของขวัญปีใหม่', 'info');
  }

  // ---------- Storage ----------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.participants) state.participants = parsed.participants;
        if (parsed.prizes && parsed.prizes.length) {
        // รองรับทั้งรูปแบบใหม่ {name, qty, initialQty} และรูปแบบเก่าที่เป็นสตริงล้วนๆ
        state.prizes = parsed.prizes.map((p) => {
          if (typeof p === 'string') return { name: p, qty: 1, initialQty: 1 };
          if (p && typeof p.name === 'string') {
            const q = Math.max(1, p.qty || 1);
            return { name: p.name, qty: q, initialQty: p.initialQty || q };
          }
          return { name: 'รางวัล', qty: 1, initialQty: 1 };
        });
      }
      }
    } catch (e) {
      console.warn('โหลดข้อมูลไม่สำเร็จ', e);
    }
    // ensure prizes seeded
    if (!state.prizes || state.prizes.length === 0) state.prizes = [...DEFAULT_PRIZES];
    if (!state.centralDraws) state.centralDraws = [];
    if (!state.giftExchange) state.giftExchange = { active: false, currentDrawerId: null, chain: [], completed: false };
    saveState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('บันทึกข้อมูลไม่สำเร็จ', e);
    }
  }

  function clearAllData() {
    state.participants = [];
    state.prizes = [...DEFAULT_PRIZES];
    state.centralDraws = [];
    saveState();
    renderPrizes();
    renderQueue();
    renderDrawnList();
    renderCentralDraws();
    updateDrawButton();
    showToast('ล้างข้อมูลทั้งหมดเรียบร้อยแล้ว', 'info');
  }

  // ---------- Tab navigation ----------
  function bindEvents() {
    // Tabs
    els.tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        els.tabs.forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        els.panels.forEach((p) => p.classList.remove('active'));
        const panel = document.getElementById(`panel-${target}`);
        if (panel) panel.classList.add('active');
        if (target === 'central') renderCentralDraws();
      });
    });

    // Register form
    els.formRegister.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = els.inputName.value.trim();
      const type = els.inputRegType.value;
      const dept = els.inputDept.value.trim();
      const classRoom = els.inputClass.value.trim();
      if (!name || !type) return;

      els.btnRegister.disabled = true;
      try {
        await registerParticipant(name, dept, classRoom, type);
        els.inputName.value = '';
        els.inputRegType.value = '';
        els.inputDept.value = '';
        els.inputClass.value = '';
        els.inputName.focus();
      } catch (error) {
        // Keep entered values so the participant can retry after a connection issue.
      } finally {
        els.btnRegister.disabled = false;
      }
    });

    // Queue re-render on show (safe guard)
    // (ปุ่มจับรางวัลแบบเดิมถูกนำออกจากหน้าแลกของขวัญแล้ว เหลือไว้เฉพาะหมวดส่วนกลาง)

    // Gift exchange
    els.btnGiftStart.addEventListener('click', startGiftExchange);
    els.btnGiftDraw.addEventListener('click', drawGiftExchange);
    els.btnGiftReset.addEventListener('click', resetGiftExchange);

    // Prize management
    els.formPrize.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = els.inputPrizeName.value.trim();
      const qty = parseInt(els.inputPrizeQty?.value, 10) || 1;
      if (!name) return;
      if (state.prizes.some((p) => p.name === name)) {
        showToast('มีรางวัลนี้อยู่แล้วในระบบ', 'warn');
        return;
      }
      state.prizes.push({ name, qty, initialQty: qty });
      saveState();
      renderPrizes();
      if (els.selectPrize) renderPrizeSelect(els.selectPrize);
      if (els.selectCentralPrize) renderPrizeSelect(els.selectCentralPrize);
      els.inputPrizeName.value = '';
      els.inputPrizeQty.value = '1';
      showToast(`เพิ่มรางวัล "${name}" จำนวน ${qty} ชิ้น เรียบร้อย`, 'success');
    });

    // Central draw (สุ่มจากทะเบียน)
    els.btnCentralDraw.addEventListener('click', runCentralDraw);
    els.btnCentralReset.addEventListener('click', resetCentralDraws);

    // Admin tools
    els.btnResetDraw.addEventListener('click', () => {
      if (!confirm('ยืนยันรีเซ็ตสถานะการจับฉลากทั้งหมด? ผู้เข้าร่วมจะยังคงอยู่ แต่ของรางวัลจะถูกคืนให้ทุกคน')) return;
      state.participants.forEach((p) => { delete p.prize; delete p.drawnAt; });
      saveState();
      renderQueue();
      renderDrawnList();
      updateDrawButton();
      showToast('รีเซ็ตการจับฉลากเรียบร้อยแล้ว', 'info');
    });

    els.btnClearAll.addEventListener('click', () => {
      if (!confirm('ยืนยันล้างข้อมูลทั้งหมด? การกระทำนี้ไม่สามารถกู้คืนได้')) return;
      clearAllData();
    });

    els.toggleAnimation.addEventListener('change', (e) => {
      state.animationEnabled = e.target.checked;
      saveState();
    });

    els.btnExport.addEventListener('click', exportCSV);
    els.btnImport.addEventListener('change', handleImport);
  }

  // ---------- Registration ----------
  async function registerParticipant(name, dept, classRoom, type) {
    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient.rpc('register_participant', {
          p_name: name,
          p_type: type,
          p_dept: dept || '',
          p_class_room: classRoom || '',
        });
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        if (!row) throw new Error('ฐานข้อมูลไม่ได้ส่งข้อมูลคิวกลับมา');
        const participant = mapParticipant(row);
        state.participants.push(participant);
        state.participants.sort((a, b) => a.queueNo - b.queueNo);
        renderQueue();
        updateDrawButton();
        showRegistrationResult(participant);
        showToast('บันทึกข้อมูลลงฐานข้อมูลกลางเรียบร้อย', 'success');
        return participant;
      } catch (error) {
        console.error('ลงทะเบียนผ่าน Supabase ไม่สำเร็จ', error);
        showToast(error.message || 'ลงทะเบียนไม่สำเร็จ กรุณาลองใหม่', 'warn');
        throw error;
      }
    }

    const prefix = type === 'student' ? 'S' : 'T';
    const sameTypeCount = state.participants.filter((p) => p.type === type).length;
    const code = prefix + String(sameTypeCount + 1).padStart(3, '0');
    const queueNo = state.participants.length + 1;
    const participant = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
      name,
      dept: dept || '—',
      classRoom: classRoom || '—',
      type,
      code,
      queueNo,
      joinedAt: new Date().toISOString(),
      prize: null,
      drawnAt: null,
    };
    state.participants.push(participant);
    saveState();
    renderQueue();
    updateDrawButton();

    showRegistrationResult(participant);
    return participant;
  }

  function showRegistrationResult(participant) {
    const { name, code, type, dept, classRoom } = participant;
    // Show result card
    els.registerResult.classList.remove('hidden');
    els.registerResult.innerHTML = `
      <div style="background:var(--success-light); color:var(--success); border-radius:10px; padding:14px 16px; border:1px solid var(--border); display:flex; align-items:center; gap:12px;">
        <div style="font-size:2rem;">🪧</div>
        <div>
          <div style="font-weight:700;">ลงทะเบียนสำเร็จ!</div>
          <div style="font-size:0.9rem; opacity:0.9;">ชื่อ: <strong>${escapeHtml(name)}</strong></div>
          <div style="font-size:0.9rem; opacity:0.9;">รหัส: <strong style="font-size:1.1rem; color:var(--primary);">${escapeHtml(code)}</strong> | ประเภท: ${type === 'student' ? 'นักเรียน' : 'ครู/บุคลากร'} | ${escapeHtml(dept || '—')} | ${escapeHtml(classRoom || '—')}</div>
        </div>
      </div>
    `;
    scrollToElement(els.registerResult);
  }

  // ---------- Drawing ----------
  function runDraw(animated = false) {
    const prize = els.selectPrize.value.trim();
    if (!prize) {
      showToast('กรุณาเลือกรางวัลก่อนจับฉลาก', 'warn');
      els.selectPrize.focus();
      return;
    }

    const available = state.participants.filter((p) => !p.prize);
    if (available.length === 0) {
      showToast('ไม่มีผู้เข้าร่วมที่ยังไม่ได้รับรางวัลแล้ว', 'info');
      return;
    }

    if (animated) {
      animateDraw(prize, available);
    } else {
      finalizeDraw(prize, available);
    }
  }

  function animateDraw(prize, available) {
    // Simple spinning animation: flash random names then pick one
    const nameEl = els.winnerNameText;
    const queueEl = els.winnerQueueText;
    const prizeEl = els.winnerPrizeText;

    els.btnDraw.disabled = true;
    els.btnDrawAnimate.disabled = true;

    let count = 0;
    const total = 28; // frames
    const interval = setInterval(() => {
      const rnd = available[Math.floor(Math.random() * available.length)];
      nameEl.textContent = rnd.name;
      queueEl.textContent = 'คิว #' + rnd.queueNo;
      prizeEl.textContent = prize;
      count++;
      if (count >= total) {
        clearInterval(interval);
        const winner = available[Math.floor(Math.random() * available.length)];
        finalizeDrawWithUI(prize, winner, available);
        els.btnDraw.disabled = false;
        els.btnDrawAnimate.disabled = false;
      }
    }, 60);
  }

  function finalizeDraw(prize, available) {
    const winner = available[Math.floor(Math.random() * available.length)];
    finalizeDrawWithUI(prize, winner, available);
  }

  function finalizeDrawWithUI(prize, winner, available) {
    winner.prize = prize;
    winner.drawnAt = new Date().toISOString();
    saveState();

    // UI result
    els.winnerPrizeText.textContent = prize;
    els.winnerNameText.textContent = winner.name;
    els.winnerQueueText.textContent = winner.code;
    els.drawResult.classList.remove('hidden');
    scrollToElement(els.drawResult);

    renderQueue();
    renderDrawnList();
    updateDrawButton();

    const remain = available.filter((p) => p.id !== winner.id && !p.prize).length;
    if (remain === 0) {
      showToast(`จับครบแล้ว! ผู้โชคดีคือ ${winner.name}`, 'success');
    } else {
      showToast(`ผู้โชคดี: ${winner.name} ได้รางวัล "${prize}" (เหลืออีก ${remain} คน)`, 'success');
    }
  }

  function undoLastDraw() {
    // find most recent drawn
    const drawn = state.participants.filter((p) => p.prize).sort((a, b) => new Date(b.drawnAt) - new Date(a.drawnAt));
    if (!drawn.length) {
      showToast('ไม่มีประวัติการจับฉลากให้ยกเลิก', 'info');
      return;
    }
    const last = drawn[0];
    delete last.prize;
    delete last.drawnAt;
    saveState();
    renderQueue();
    renderDrawnList();
    updateDrawButton();
    showToast(`ยกเลิกการจับรางวัลของ ${last.name} เรียบร้อย`, 'info');
  }

  // ---------- Central draw (สุ่มจากทะเบียน) ----------
  function getCentralDrawnNames() {
    return new Set(state.centralDraws.map((c) => c.name));
  }

  function getCentralDrawnPrizes() {
    return new Set(state.centralDraws.map((c) => c.prize));
  }

  function runCentralDraw() {
    const drawnNames = getCentralDrawnNames();

    const remainingPeople = state.participants.filter((p) => !drawnNames.has(p.name));
    const availablePrizes = state.prizes.filter((prize) => prize.qty > 0);

    if (remainingPeople.length === 0) {
      showToast('ผู้ลงทะเบียนทุกคนได้รับรางวัลส่วนกลางไปแล้ว', 'info');
      return;
    }
    if (availablePrizes.length === 0) {
      showToast('รางวัลทั้งหมดถูกแจกครบแล้ว', 'info');
      return;
    }

    const person = remainingPeople[Math.floor(Math.random() * remainingPeople.length)];
    const prizeObj = availablePrizes[Math.floor(Math.random() * availablePrizes.length)];

    if (state.animationEnabled) {
      showSpinOverlay(remainingPeople, person.name, prizeObj.name, () => {
        finalizeCentralDraw(person, prizeObj);
      });
    } else {
      finalizeCentralDraw(person, prizeObj);
    }
  }

  function finalizeCentralDraw(person, prizeObj) {
    // ลดจำนวนรางวัลลง 1 ชิ้น
    prizeObj.qty -= 1;

    const entry = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
      name: person.name,
      code: person.code,
      type: person.type,
      dept: person.dept,
      classRoom: person.classRoom,
      prize: prizeObj.name,
      drawnAt: new Date().toISOString(),
    };
    state.centralDraws.push(entry);
    saveState();
    renderCentralDraws();

    els.centralResult.classList.remove('hidden');
    els.centralResult.innerHTML = `
      <div style="background:var(--success-light); color:var(--success); border-radius:10px; padding:14px 16px; border:1px solid var(--border); display:flex; align-items:center; gap:12px;">
        <div style="font-size:2rem;">🔧</div>
        <div>
          <div style="font-weight:700;">สุ่มรางวัลส่วนกลางสำเร็จ</div>
          <div style="font-size:0.9rem; opacity:0.9;">ชื่อ: <strong>${escapeHtml(person.name)}</strong> (${escapeHtml(person.code)})</div>
          <div style="font-size:0.9rem; opacity:0.9;">ประเภท: ${person.type === 'student' ? 'นักเรียน' : 'ครู/บุคลากร'} | รางวัล: <strong style="color:var(--primary);">${escapeHtml(prizeObj.name)}</strong></div>
        </div>
      </div>
    `;
    scrollToElement(els.centralResult);
    showToast(`${person.name} ได้รางวัล "${prizeObj.name}"`, 'success');
  }

  function showSpinOverlay(candidates, finalName, finalPrize, onComplete) {
    const overlay = document.createElement('div');
    overlay.className = 'spin-overlay';
    overlay.innerHTML = `
      <div class="spin-card">
        <div class="spin-hint">กำลังสุ่มรางวัล...</div>
        <div class="spin-name" id="spin-name">—</div>
        ${finalPrize ? `<div style="margin-top:8px; color:var(--primary); font-weight:700;">รางวัล: ${escapeHtml(finalPrize)}</div>` : ''}
      </div>
    `;
    document.body.appendChild(overlay);

    const nameEl = overlay.querySelector('#spin-name');
    let start = Date.now();
    const duration = 1500;
    const interval = setInterval(() => {
      if (Date.now() - start >= duration) {
        clearInterval(interval);
        nameEl.textContent = finalName;
        setTimeout(() => {
          overlay.remove();
          if (onComplete) onComplete();
        }, 400);
        return;
      }
      const rnd = candidates.length > 0 ? candidates[Math.floor(Math.random() * candidates.length)] : null;
      nameEl.textContent = rnd ? rnd.name : finalName;
    }, 50);
  }

  function resetCentralDraws() {
    if (!confirm('ยืนยันรีเซ็ตรางวัลส่วนกลางทั้งหมด? การกระทำนี้ไม่สามารถกู้คืนได้')) return;
    // คืนจำนวนรางวัลทั้งหมดกลับเป็นค่าเริ่มต้น
    state.prizes.forEach((prize) => {
      prize.qty = prize.initialQty || prize.qty;
    });
    state.centralDraws = [];
    saveState();
    renderCentralDraws();
    renderPrizes();
    showToast('รีเซ็ตรางวัลส่วนกลางเรียบร้อยแล้ว', 'info');
  }

  function renderCentralDraws() {
    const list = els.listCentral;
    list.innerHTML = '';
    els.badgeCentralCount.textContent = state.centralDraws.length;

    // สถิติ
    const drawnNames = getCentralDrawnNames();
    const drawnPrizes = getCentralDrawnPrizes();
    const remainingPeople = state.participants.filter((p) => !drawnNames.has(p.name)).length;
    const remainingPrizes = state.prizes.filter((prize) => !drawnPrizes.has(prize.name)).length;

    const statPeople = document.getElementById('stat-remaining-people');
    const statPrizes = document.getElementById('stat-remaining-prizes');
    if (statPeople) statPeople.textContent = remainingPeople;
    if (statPrizes) statPrizes.textContent = remainingPrizes;

    if (state.centralDraws.length === 0) {
      list.innerHTML = '<div style="color:var(--text-muted); font-size:0.9rem; padding:12px 0;">ยังไม่มีประวัติรางวัลส่วนกลาง</div>';
      return;
    }

    const sorted = [...state.centralDraws].sort((a, b) => new Date(b.drawnAt) - new Date(a.drawnAt));
    sorted.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'drawn-item';
      item.innerHTML = `
        <div>
          <span class="prize">${escapeHtml(entry.prize)}</span>
          <span class="name">• ${escapeHtml(entry.name)} ${entry.code ? `(${escapeHtml(entry.code)})` : ''}</span>
          ${entry.dept && entry.dept !== '—' ? `<div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">แผนก: ${escapeHtml(entry.dept)}</div>` : ''}
          ${entry.classRoom && entry.classRoom !== '—' ? `<div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">ชั้น: ${escapeHtml(entry.classRoom)}</div>` : ''}
        </div>
        <div class="queue">${new Date(entry.drawnAt).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
      `;
      list.appendChild(item);
    });
  }

  // ---------- Gift Exchange (แลกของขวัญแบบต่อเนื่อง) ----------
  function startGiftExchange() {
    if (state.participants.length === 0) {
      showToast('ยังไม่มีผู้ลงทะเบียนในระบบ กรุณาลงทะเบียนก่อนเริ่มจับฉลาก', 'warn');
      return;
    }
    state.giftExchange.active = true;
    state.giftExchange.completed = false;
    state.giftExchange.chain = [];
    // สุ่มคนแรกที่จะเริ่มจับฉลากจากทุกคน (ครู + นักเรียนรวมกัน)
    const first = state.participants[Math.floor(Math.random() * state.participants.length)];
    state.giftExchange.currentDrawerId = first.id;
    saveState();
    renderGiftExchange();
    showToast(`เริ่มต้นแล้ว! ผู้จับฉลากคนแรกคือ ${first.code} ${first.name}`, 'info');
  }

  function drawGiftExchange() {
    if (!state.giftExchange.active || state.giftExchange.completed) return;

    const currentDrawer = state.participants.find((p) => p.id === state.giftExchange.currentDrawerId);
    if (!currentDrawer) return;

    const alreadyTargeted = new Set(state.giftExchange.chain.map((c) => c.targetId));

    // เป้าหมาย: ไม่ใช่ตัวเอง และยังไม่เคยถูกจับเป็นเป้าหมายมาก่อน
    let candidates = state.participants.filter(
      (p) => p.id !== currentDrawer.id && !alreadyTargeted.has(p.id)
    );

    // ถ้าไม่มีคนที่ยังไม่ถูกจับเลย (เหลือแต่คนที่เคยเป็น target แล้วทั้งหมด)
    if (candidates.length === 0) {
      // คนที่ยังไม่เคยถูกจับเป็น target อาจมีเพียงคนเดียวคือ currentDrawer เอง (รอบสุดท้าย)
      // ให้ปิดวงโดยจับกลับหาคนแรกในห่วงโซ่
      const firstDrawer = state.giftExchange.chain[0];
      if (firstDrawer) {
        const target = state.participants.find((p) => p.id === firstDrawer.drawerId);
        if (target) {
          if (state.animationEnabled) {
            showSpinOverlay([currentDrawer], target.name, null, () => {
              finalizeGiftExchange(currentDrawer, target, true);
            });
          } else {
            finalizeGiftExchange(currentDrawer, target, true);
          }
          return;
        }
      }
      // fallback ทั่วไป: จบโดยไม่บังคับปิดวง
      state.giftExchange.completed = true;
      state.giftExchange.currentDrawerId = null;
      saveState();
      renderGiftExchange();
      showToast('จับฉลากครบถ้วนแล้ว', 'info');
      return;
    }

    const target = candidates[Math.floor(Math.random() * candidates.length)];

    if (state.animationEnabled) {
      showSpinOverlay(candidates, target.name, null, () => {
        finalizeGiftExchange(currentDrawer, target, false);
      });
    } else {
      finalizeGiftExchange(currentDrawer, target, false);
    }
  }

  function finalizeGiftExchange(currentDrawer, target, isClosingLoop) {
    state.giftExchange.chain.push({
      drawerId: currentDrawer.id,
      drawerCode: currentDrawer.code,
      drawerName: currentDrawer.name,
      targetId: target.id,
      targetCode: target.code,
      targetName: target.name,
    });

    // ผู้จับคนต่อไป = คนที่ถูกจับรอบนี้
    state.giftExchange.currentDrawerId = target.id;

    if (state.giftExchange.chain.length >= state.participants.length) {
      state.giftExchange.completed = true;
      state.giftExchange.currentDrawerId = null;
    }

    saveState();
    renderGiftExchange();

    if (isClosingLoop) {
      showToast(`จับครบทุกคนแล้ว! ${currentDrawer.code} ${currentDrawer.name} → ${target.code} ${target.name} (ปิดวงกลับหาคนแรก)`, 'success');
    } else {
      showToast(`${currentDrawer.code} ${currentDrawer.name} จับได้ ${target.code} ${target.name}`, 'success');
    }
  }

  function renderGiftExchange() {
    const ge = state.giftExchange;

    // ควบคุมการแสดงปุ่ม
    const hasParticipants = state.participants.length > 0;
    els.btnGiftStart.disabled = ge.active && !ge.completed;
    els.btnGiftDraw.disabled = !ge.active || ge.completed || !hasParticipants;

    // ผู้จับฉลากคนปัจจุบัน
    if (ge.active && !ge.completed && ge.currentDrawerId) {
      const cur = state.participants.find((p) => p.id === ge.currentDrawerId);
      if (cur) {
        els.giftCurrentName.textContent = cur.name;
        els.giftCurrentCode.textContent = `รหัส: ${cur.code}`;
        els.giftExchangeCurrent.classList.remove('hidden');
      }
    } else {
      els.giftExchangeCurrent.classList.add('hidden');
    }

    // แสดงห่วงโซ่
    const list = els.listGiftChain;
    list.innerHTML = '';
    if (ge.chain.length === 0) {
      list.innerHTML = '<div style="color:var(--text-muted); font-size:0.9rem; padding:12px 0;">ยังไม่มีการจับฉลากเกิดขึ้น</div>';
    } else {
      ge.chain.forEach((link) => {
        const item = document.createElement('div');
        item.className = 'drawn-item';
        item.innerHTML = `
          <div>
            <span class="prize">${escapeHtml(link.drawerCode)} ${escapeHtml(link.drawerName)}</span>
            <span class="name">→ จับได้ ${escapeHtml(link.targetCode)} ${escapeHtml(link.targetName)}</span>
          </div>
          <div class="queue">${link.drawerCode}</div>
        `;
        list.appendChild(item);
      });
    }

    // ผลลัพธ์ล่าสุด
    if (ge.completed) {
      els.giftResult.classList.remove('hidden');
      els.giftResult.innerHTML = `
        <div style="background:var(--success-light); color:var(--success); border-radius:10px; padding:14px 16px; border:1px solid var(--border); display:flex; align-items:center; gap:12px;">
          <div style="font-size:2rem;">🏗️</div>
          <div>
            <div style="font-weight:700;">จับฉลากแลกของขวัญครบถ้วนแล้ว</div>
            <div style="font-size:0.9rem; opacity:0.9;">ผู้เข้าร่วมทั้งหมด ${state.participants.length} คน ได้จับฉลากครบเรียบร้อย</div>
          </div>
        </div>
      `;
    } else if (ge.chain.length > 0 && !ge.active) {
      els.giftResult.classList.add('hidden');
    } else {
      els.giftResult.classList.add('hidden');
    }
  }

  function resetGiftExchange() {
    state.giftExchange = { active: false, currentDrawerId: null, chain: [], completed: false };
    saveState();
    renderGiftExchange();
    showToast('รีเซ็ตการแลกของขวัญเรียบร้อยแล้ว', 'info');
  }

  // ---------- Render ----------
  function renderQueue() {
    const tbody = els.tbodyQueue;
    tbody.innerHTML = '';

    if (state.participants.length === 0) {
      els.queueEmpty.classList.remove('hidden');
      els.badgeQueueCount.textContent = '0';
      return;
    }
    els.queueEmpty.classList.add('hidden');
    els.badgeQueueCount.textContent = state.participants.length;

    state.participants.forEach((p) => {
      const tr = document.createElement('tr');
      const drawn = !!p.prize;
      const statusClass = drawn ? 'status-drawn' : 'status-waiting';
      const statusText = drawn ? 'จับรางวัลแล้ว' : 'รอจับ';
      const prizeCell = drawn ? escapeHtml(p.prize) : '<span style="color:var(--text-muted);">—</span>';

      tr.innerHTML = `
        <td class="queue-number">${escapeHtml(p.code)}</td>
        <td><strong>${escapeHtml(p.name)}</strong></td>
        <td>${escapeHtml(p.dept)}</td>
        <td>${escapeHtml(p.classRoom)}</td>
        <td><span class="status-badge ${statusClass}">${statusText}</span></td>
        <td>${prizeCell}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function renderPrizeSelect(selectEl) {
    const current = selectEl.value;
    selectEl.innerHTML = '<option value="">-- เลือกรางวัล --</option>';
    state.prizes.forEach((prize) => {
      const opt = document.createElement('option');
      opt.value = prize.name;
      opt.textContent = prize.qty > 0 ? `${prize.name} (เหลือ ${prize.qty} ชิ้น)` : `${prize.name} (หมดแล้ว)`;
      selectEl.appendChild(opt);
    });
    if (state.prizes.some((p) => p.name === current)) selectEl.value = current;
  }

  function renderPrizes() {
    if (els.selectPrize) renderPrizeSelect(els.selectPrize);
    if (els.selectCentralPrize) renderPrizeSelect(els.selectCentralPrize);
    const list = els.listPrizes;
    list.innerHTML = '';
    state.prizes.forEach((prize, idx) => {
      const item = document.createElement('div');
      item.className = 'prize-item';
      item.innerHTML = `
        <span>${escapeHtml(prize.name)} <span style="color:var(--text-muted); font-size:0.85rem;">(${prize.qty} ชิ้น)</span></span>
        <button class="del" data-idx="${idx}" title="ลบรางวัล">ลบ</button>
      `;
      item.querySelector('.del').addEventListener('click', () => {
        // only delete if not yet used in a draw
        const used = state.participants.some((p) => p.prize === prize.name);
        if (used) {
          showToast('ไม่สามารถลบรางวัลที่มีผู้ถูกรางวัลแล้วได้', 'warn');
          return;
        }
        state.prizes.splice(idx, 1);
        saveState();
        renderPrizes();
        updateDrawButton();
        showToast(`ลบรางวัล "${prize.name}" เรียบร้อย`, 'info');
      });
      list.appendChild(item);
    });
  }

  function renderDrawnList() {
    if (!els.listDrawn) return;
    const list = els.listDrawn;
    list.innerHTML = '';
    const drawn = state.participants
      .filter((p) => p.prize)
      .sort((a, b) => new Date(b.drawnAt) - new Date(a.drawnAt));

    if (drawn.length === 0) {
      list.innerHTML = '<div style="color:var(--text-muted); font-size:0.9rem; padding:12px 0;">ยังไม่มีการจับฉลากเกิดขึ้น</div>';
      return;
    }
    drawn.forEach((p) => {
      const item = document.createElement('div');
      item.className = 'drawn-item';
      item.innerHTML = `
        <div>
          <span class="prize">${escapeHtml(p.prize)}</span>
          <span class="name">• ${escapeHtml(p.name)}</span>
        </div>
        <div class="queue">${p.code}</div>
      `;
      list.appendChild(item);
    });
  }

  function updateDrawButton() {
    // ปุ่มจับรางวัลแบบเดิมถูกนำออกจากหน้าแลกของขวัญแล้ว ถ้าไม่มี elements ให้หยุดตรงนี้
    if (!els.btnDraw || !els.btnDrawAnimate || !els.selectPrize) return;
    const available = state.participants.filter((p) => !p.prize).length;
    const hasPrize = els.selectPrize.value.trim() !== '';
    els.btnDraw.disabled = available === 0 || !hasPrize;
    els.btnDrawAnimate.disabled = available === 0 || !hasPrize;
    // re-evaluate when select changes
    els.selectPrize.onchange = () => {
      els.btnDraw.disabled = available === 0 || !els.selectPrize.value.trim();
      els.btnDrawAnimate.disabled = available === 0 || !els.selectPrize.value.trim();
    };
  }

  // ---------- Export / Import ----------
  function exportCSV() {
    if (state.participants.length === 0 && state.centralDraws.length === 0) {
      showToast('ไม่มีข้อมูลให้ส่งออก', 'warn');
      return;
    }
    let csv = 'ส่วนที่ 1: ลงทะเบียนและจับฉลาก\n';
    csv += 'รหัส,ประเภท,ชื่อ-นามสกุล,แผนกวิชา,ชั้นเรียน,สถานะ,รางวัล,วันที่จับ\n';
    state.participants.forEach((p) => {
      const drawnAt = p.drawnAt ? new Date(p.drawnAt).toLocaleString('th-TH') : '';
      csv += `"${escapeCsv(p.code)}","${p.type === 'student' ? 'นักเรียน' : 'ครู/บุคลากร'}","${escapeCsv(p.name)}","${escapeCsv(p.dept)}","${escapeCsv(p.classRoom)}","${p.prize ? 'จับแล้ว' : 'รอจับ'}","${escapeCsv(p.prize || '')}","${drawnAt}"\n`;
    });
    csv += '\nส่วนที่ 2: รางวัลส่วนกลาง (หางบัตร)\n';
    csv += 'ชื่อผู้โชคดี,รางวัล,หมายเหตุ,วันที่บันทึก\n';
    state.centralDraws.forEach((c) => {
      const drawnAt = c.drawnAt ? new Date(c.drawnAt).toLocaleString('th-TH') : '';
      csv += `"${escapeCsv(c.name)}","${escapeCsv(c.prize)}","${escapeCsv(c.note)}","${drawnAt}"\n`;
    });
    downloadBlob(csv, 'text/csv', 'gift_draw_all_data.csv');
    showToast('ส่งออกข้อมูลทั้งหมดเป็น CSV เรียบร้อย', 'success');
  }

  function handleInputImportFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target.result;
        let parsed;
        if (file.name.toLowerCase().endsWith('.json')) {
          parsed = JSON.parse(text);
        } else {
          parsed = parseCSV(text);
        }
        if (!parsed || !Array.isArray(parsed.participants)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
        state.participants = parsed.participants;
        if (parsed.prizes && Array.isArray(parsed.prizes) && parsed.prizes.length) state.prizes = parsed.prizes;
        saveState();
        renderPrizes();
        renderQueue();
        renderDrawnList();
        updateDrawButton();
        showToast('นำเข้าข้อมูลเรียบร้อยแล้ว', 'success');
      } catch (err) {
        showToast('นำเข้าข้อมูลไม่สำเร็จ: ' + err.message, 'warn');
      }
    };
    reader.readAsText(file);
  }

  function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    handleInputImportFile(file);
    e.target.value = '';
  }

  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length === 0) return { participants: [], prizes: [] };
    const header = lines[0].split(',').map((h) => h.replace(/"/g, '').trim());
    const participants = [];
    const prizes = new Set();
    for (let i = 1; i < lines.length; i++) {
      const vals = parseCSVLine(lines[i]);
      const obj = {};
      header.forEach((h, idx) => { obj[h] = vals[idx] || ''; });
      participants.push({
        id: obj['เลขคิว'] ? `imp_${Date.now()}_${i}` : `imp_${Date.now()}_${i}_${Math.random().toString(36).slice(2)}`,
        name: obj['ชื่อ-นามสกุล'] || obj['ชื่อ'] || 'ไม่ระบุชื่อ',
        dept: obj['แผนก/ชั้นเรียน'] || obj['แผนก/ห้อง'] || obj['แผนก'] || '—',
        queueNo: parseInt(obj['เลขคิว']) || participants.length + 1,
        joinedAt: obj['วันที่จับ'] || new Date().toISOString(),
        prize: obj['รางวัล'] || null,
        drawnAt: obj['รางวัล'] ? new Date().toISOString() : null,
      });
      if (obj['รางวัล']) prizes.add(obj['รางวัล']);
    }
    return { participants, prizes: [...prizes] };
  }

  // very small CSV line parser that respects quotes
  function parseCSVLine(line) {
    const fields = [];
    let i = 0;
    while (i < line.length) {
      if (line[i] === '"') {
        i++;
        let field = '';
        while (i < line.length) {
          if (line[i] === '"') {
            if (i + 1 < line.length && line[i + 1] === '"') { field += '"'; i += 2; continue; }
            i++; break;
          }
          field += line[i];
          i++;
        }
        fields.push(field);
        if (i < line.length && line[i] === ',') i++;
      } else {
        const comma = line.indexOf(',', i);
        if (comma === -1) { fields.push(line.slice(i)); i = line.length; }
        else { fields.push(line.slice(i, comma)); i = comma + 1; }
      }
    }
    return fields;
  }

  function downloadBlob(text, mime, filename) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---------- Utilities ----------
  function showToast(msg, type = 'info') {
    // remove existing
    const old = document.querySelector('.toast');
    if (old) old.remove();
    const toast = document.createElement('div');
    toast.className = 'toast';
    const colors = {
      info: 'bg:#3b82f6; color:#fff;',
      success: 'bg:#10b981; color:#fff;',
      warn: 'bg:#f59e0b; color:#fff;',
    };
    toast.style.cssText = `position:fixed; top:16px; left:50%; transform:translateX(-50%); padding:10px 16px; border-radius:10px; ${colors[type] || colors.info}; font-size:0.9rem; font-weight:600; z-index:1000; box-shadow:0 6px 18px rgba(0,0,0,0.15); pointer-events:none;`;
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  function escapeHtml(text) {
    if (text == null) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
  }

  function escapeCsv(text) {
    return String(text == null ? '' : text).replace(/"/g, '""');
  }

  function scrollToElement(el) {
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- Boot ----------
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose undoLastDraw globally for potential console use
  window.undoLastDraw = undoLastDraw;
})();