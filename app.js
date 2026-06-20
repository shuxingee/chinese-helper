// app.js - 중국어 길잡이 비즈니스 로직 및 UI 컨트롤러
document.addEventListener('DOMContentLoaded', () => {
  // Lucide 아이콘 초기화
  if (window.lucide) {
    window.lucide.createIcons();
  }

  // API 서버 베이스 경로 자동 감지
  const API_BASE = window.location.protocol === 'file:' ? 'http://localhost:3000/api' : '/api';

  // ==========================================
  // 1. API SERVER CLIENT (DB & Authentication)
  // ==========================================
  const DB = {
    // 세션 정보는 브라우저 sessionStorage에 임시 저장합니다.
    getCurrentUser() {
      try {
        const data = sessionStorage.getItem('hanyujijabi_current_user');
        return data ? JSON.parse(data) : null;
      } catch (e) {
        console.error("Failed to parse current user:", e);
        sessionStorage.removeItem('hanyujijabi_current_user');
        return null;
      }
    },

    setCurrentUser(user) {
      try {
        sessionStorage.setItem('hanyujijabi_current_user', JSON.stringify(user));
      } catch (e) {
        console.error("Set current user failed:", e);
      }
    },

    clearCurrentUser() {
      try {
        sessionStorage.removeItem('hanyujijabi_current_user');
      } catch (e) {
        console.error("Clear current user failed:", e);
      }
    },

    // 회원가입 API 연동
    async signup(username, password, hskLevel) {
      const res = await fetch(`${API_BASE}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, hskLevel })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || '회원가입에 실패했습니다.');
      }
      return data.user;
    },

    // 로그인 API 연동
    async login(username, password) {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || '로그인에 실패했습니다.');
      }
      return data.user;
    },

    // HSK 수준 업데이트 API 연동
    async updateUserHsk(username, newHsk) {
      const res = await fetch(`${API_BASE}/users/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, hskLevel: newHsk })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'HSK 수준 변경에 실패했습니다.');
      }
      
      // 로컬 세션 정보 업데이트
      const current = this.getCurrentUser();
      if (current && current.username === username) {
        current.hskLevel = newHsk;
        this.setCurrentUser(current);
      }
    },

    // API Key 업데이트 API 연동
    async saveApiKey(username, apiKey) {
      const res = await fetch(`${API_BASE}/users/apikey`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, apiKey })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'API Key 변경에 실패했습니다.');
      }
      
      // 로컬 세션 정보 업데이트
      const current = this.getCurrentUser();
      if (current && current.username === username) {
        current.apiKey = apiKey;
        this.setCurrentUser(current);
      }
    },

    // 교정 이력 조회 API 연동
    async getHistory(username) {
      const res = await fetch(`${API_BASE}/history?username=${encodeURIComponent(username)}`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || '교정 일지를 불러오지 못했습니다.');
      }
      return await res.json();
    },

    // 교정 이력 저장 API 연동
    async saveHistory(username, originalText, hskLevel, result) {
      const res = await fetch(`${API_BASE}/history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, originalText, hskLevel, result })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || '교정 기록을 저장하는 데 실패했습니다.');
      }
      return data.historyItem;
    },

    // 교정 이력 단건 삭제 API 연동
    async deleteHistoryItem(id) {
      const res = await fetch(`${API_BASE}/history?id=${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || '기록 삭제에 실패했습니다.');
      }
    },

    // 교정 이력 전체 삭제 API 연동
    async clearHistory(username) {
      const res = await fetch(`${API_BASE}/history?username=${encodeURIComponent(username)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || '교정 일지 비우기에 실패했습니다.');
      }
    }
  };

  // State variables
  let currentUser = null;
  let currentAnalysisResult = null; 
  let activeDetailHistoryId = null;

  // ==========================================
  // 2. GENERAL APP LOGIC, THEME & TOASTS
  // ==========================================

  // 알림 토스트 표시 함수
  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'info';
    if (type === 'success') icon = 'check-circle';
    if (type === 'error') icon = 'alert-triangle';
    if (type === 'warning') icon = 'alert-circle';

    toast.innerHTML = `
      <i data-lucide="${icon}"></i>
      <span>${message}</span>
    `;
    container.appendChild(toast);
    
    if (window.lucide) {
      window.lucide.createIcons();
    }

    // 자동으로 사라짐 애니메이션 적용
    setTimeout(() => {
      toast.style.animation = 'toastIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse';
      toast.addEventListener('animationend', () => toast.remove());
    }, 4000);
  }

  // 통합 API 에러 핸들러
  function handleApiError(err, context = '') {
    console.error(`[API Error in ${context}]:`, err);
    if (err.message.includes('Failed to fetch') || err.message.includes('fetch')) {
      showToast('서버에 연결할 수 없습니다. 바탕 화면의 run_server.bat 파일을 실행해 주세요!', 'error');
    } else {
      showToast(err.message, 'error');
    }
  }

  // 테마 초기화 및 로컬스토리지 저장
  function initTheme() {
    const savedTheme = localStorage.getItem('hanyujijabi_theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    const isDark = savedTheme === 'dark' || (!savedTheme && systemPrefersDark);
    if (isDark) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
    updateThemeToggleIcon(isDark);
  }

  function updateThemeToggleIcon(isDark) {
    const btn = document.getElementById('btn-theme-toggle');
    if (!btn) return;
    if (isDark) {
      btn.innerHTML = `<i data-lucide="sun" style="width: 18px; height: 18px;"></i>`;
    } else {
      btn.innerHTML = `<i data-lucide="moon" style="width: 18px; height: 18px;"></i>`;
    }
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  // 테마 토글 버튼 리스너
  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark-mode');
    localStorage.setItem('hanyujijabi_theme', isDark ? 'dark' : 'light');
    updateThemeToggleIcon(isDark);
    showToast(`${isDark ? '어두운 다크 모드' : '학술용 라이트 모드'}로 전환되었습니다.`, 'info');
  });

  // ==========================================
  // 3. SCREEN ROUTING
  // ==========================================
  function showScreen(screenId) {
    // 로딩 화면 감추기
    document.getElementById('analyzer-loading').classList.add('hidden');
    // 모든 화면 감추기
    document.querySelectorAll('.app-screen').forEach(scr => scr.classList.remove('active'));
    
    const target = document.getElementById(screenId);
    if (target) {
      target.classList.add('active');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // 자동 세션 확인 (guest로 자동 로그인)
  async function checkSession() {
    initTheme();
    try {
      const user = await DB.login('guest', 'guest');
      await loginSuccess(user);
    } catch (err) {
      console.error("Auto login failed:", err);
      // 백엔드 실패 시 기본 guest 정보로 오프라인 구동 진행
      const fallbackUser = { username: 'guest', hskLevel: '5', apiKey: '' };
      await loginSuccess(fallbackUser);
    }
  }

  async function loginSuccess(user) {
    currentUser = user;
    
    // HSK 선택 드롭다운 설정
    document.getElementById('global-hsk-select').value = user.hskLevel;

    updateApiKeyStatus(user.apiKey);
    updateApiModeBadge();

    // 입력창 리셋
    document.getElementById('input-chinese-text').value = '';
    document.getElementById('char-count').textContent = '0 / 500자';

    // 메인으로 이동
    showScreen('screen-main');
    
    // 교정 기록 목록 렌더링 미리 실행
    renderHistory();
  }

  function updateApiKeyStatus(key) {
    const keyInput = document.getElementById('settings-api-key');
    const deleteBtn = document.getElementById('btn-delete-api-key');
    if (key) {
      keyInput.value = '••••••••••••••••••••';
      keyInput.disabled = true;
      deleteBtn.classList.remove('hidden');
    } else {
      keyInput.value = '';
      keyInput.disabled = false;
      deleteBtn.classList.add('hidden');
    }
  }

  function updateApiModeBadge() {
    const badge = document.getElementById('mode-status-badge');
    const textNode = document.getElementById('mode-status-text');
    const hasKey = currentUser && currentUser.apiKey;
    if (hasKey) {
      badge.className = 'mode-badge-status live';
      textNode.textContent = 'Gemini AI 실시간 교정';
    } else {
      badge.className = 'mode-badge-status mock';
      textNode.textContent = '오프라인 모의 분석';
    }
  }

  // HSK 수준 즉시 변경 핸들러 추가
  const globalHskSelect = document.getElementById('global-hsk-select');
  globalHskSelect.addEventListener('change', async () => {
    const newHsk = globalHskSelect.value;
    if (!currentUser) return;
    try {
      await DB.updateUserHsk(currentUser.username, newHsk);
      currentUser.hskLevel = newHsk;
      updateApiModeBadge();
      showToast(`HSK 수준이 HSK ${newHsk}급으로 설정되었습니다.`, 'success');
    } catch (err) {
      handleApiError(err, 'Change HSK Level');
    }
  });

  // ==========================================
  // 5. FIRST SCREEN INPUT & ANALYSIS LOGIC
  // ==========================================

  // 글자 수 계산
  document.getElementById('input-chinese-text').addEventListener('input', () => {
    const len = document.getElementById('input-chinese-text').value.length;
    document.getElementById('char-count').textContent = `${len} / 500자`;
  });

  // 텍스트 비우기
  document.getElementById('btn-clear-text').addEventListener('click', () => {
    document.getElementById('input-chinese-text').value = '';
    document.getElementById('char-count').textContent = '0 / 500자';
  });

  // 분석 시작
  document.getElementById('btn-analyze').addEventListener('click', async () => {
    const text = document.getElementById('input-chinese-text').value.trim();
    if (!text) {
      showToast('교정할 중국어 문장을 입력해 주세요.', 'error');
      return;
    }

    // 로딩 화면 노출
    showScreen('analyzer-loading');
    const hskLevel = currentUser.hskLevel;

    try {
      document.getElementById('loading-message').textContent = `서버에서 HSK ${hskLevel}급 수준에 부합하도록 문장 적절성을 정밀 분석 중입니다...`;
      
      const response = await fetch(`${API_BASE}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          username: currentUser.username,
          hskLevel
        })
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || '분석 중 오류가 발생했습니다.');
      }

      currentAnalysisResult = data.result;

      if (data.live) {
        showToast('Gemini AI가 실시간 중국어 문장을 교정했습니다!', 'success');
      } else if (data.mockMatched) {
        showToast('내장된 오문(Mock) 예제로 즉각 교정되었습니다.', 'success');
      } else {
        showToast('API Key가 입력되지 않아 일반 가이드라인을 출력합니다.', 'info');
      }

      renderAnalysisResult(currentAnalysisResult);

    } catch (error) {
      handleApiError(error, 'Analyze');
      showScreen('screen-main');
    }
  });

  // 결과 데이터 화면 렌더링
  function renderAnalysisResult(result) {
    document.getElementById('result-original').innerHTML = result.originalHighlighted;
    document.getElementById('result-corrected').innerHTML = result.correctedText;
    document.getElementById('result-error-type').textContent = result.errorType;
    document.getElementById('result-feedback-level').textContent = `HSK ${currentUser.hskLevel}급 맞춤 피드백`;
    document.getElementById('result-explanation').textContent = result.explanation;

    const list = document.getElementById('result-examples');
    const card = document.getElementById('result-examples-card');
    list.innerHTML = '';

    const examples = result.examples || [];
    if (examples.length > 0) {
      card.classList.remove('hidden');
      examples.forEach(ex => {
        const div = document.createElement('div');
        div.className = 'example-item';
        div.innerHTML = `
          <p class="example-zh font-serif">${ex.zh}</p>
          <p class="example-ko">${ex.ko}</p>
        `;
        list.appendChild(div);
      });
    } else {
      card.classList.add('hidden');
    }

    showScreen('screen-result');
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  // 결과 일지에 저장
  document.getElementById('btn-save-result').addEventListener('click', async () => {
    if (!currentAnalysisResult) return;

    try {
      const textVal = document.getElementById('input-chinese-text').value.trim();
      const history = await DB.getHistory(currentUser.username);
      
      const duplicate = history.find(h => h.originalText === textVal);
      if (duplicate) {
        showToast('이미 저장된 문장입니다.', 'warning');
        return;
      }

      await DB.saveHistory(currentUser.username, textVal, currentUser.hskLevel, currentAnalysisResult);
      showToast('교정 일지에 성공적으로 저장되었습니다!', 'success');
    } catch (err) {
      handleApiError(err, 'Save History');
    }
  });

  // 결과 화면에서 나가기
  document.getElementById('btn-exit-result').addEventListener('click', () => {
    document.getElementById('input-chinese-text').value = '';
    document.getElementById('char-count').textContent = '0 / 500자';
    currentAnalysisResult = null;
    showScreen('screen-main');
  });

  // ==========================================
  // 6. SAVED HISTORY SCREEN & GROUPS
  // ==========================================

  // 내가 저장한 문장 목록 보기 버튼 클릭
  document.getElementById('btn-go-to-history').addEventListener('click', async () => {
    await renderHistory();
    showScreen('screen-history-list');
  });

  // 돌아가기 버튼들
  document.getElementById('btn-back-from-history').addEventListener('click', () => {
    showScreen('screen-main');
  });

  document.getElementById('btn-back-to-list').addEventListener('click', () => {
    showScreen('screen-history-list');
  });

  // 날짜별 그룹 분할 로직 (ISO -> YYYY년 MM월 DD일)
  function groupHistoryByDate(history) {
    const groups = {};
    history.forEach(item => {
      if (!item.date) return;
      const dateObj = new Date(item.date);
      const dateHeader = `${dateObj.getFullYear()}년 ${(dateObj.getMonth() + 1)}월 ${dateObj.getDate()}일`;
      if (!groups[dateHeader]) {
        groups[dateHeader] = [];
      }
      groups[dateHeader].push(item);
    });
    return groups;
  }

  // 역사 기록 렌더링
  async function renderHistory() {
    if (!currentUser) return;
    
    try {
      const history = await DB.getHistory(currentUser.username);
      const searchVal = document.getElementById('search-history-input').value.toLowerCase().trim();
      const filterHsk = document.getElementById('filter-hsk-select').value;

      // 필터링 적용
      const filtered = history.filter(h => {
        const textMatch = h.originalText.toLowerCase().includes(searchVal) || 
                          h.result.explanation.toLowerCase().includes(searchVal) ||
                          h.result.errorType.toLowerCase().includes(searchVal);
        const hskMatch = filterHsk === 'all' || h.hskLevel.toString() === filterHsk.toString();
        return textMatch && hskMatch;
      });

      const emptyState = document.getElementById('history-empty-state');
      const listContainer = document.getElementById('history-grouped-list');
      
      listContainer.innerHTML = '';

      if (filtered.length === 0) {
        emptyState.classList.remove('hidden');
        return;
      }
      
      emptyState.classList.add('hidden');

      // 날짜별 그룹 생성
      const grouped = groupHistoryByDate(filtered);

      Object.keys(grouped).forEach(dateHeader => {
        const groupDiv = document.createElement('div');
        groupDiv.className = 'date-group';
        groupDiv.innerHTML = `
          <div class="date-group-title">
            <i data-lucide="calendar" style="width: 14px; height: 14px; margin-right: 6px;"></i>
            <span>${dateHeader}</span>
          </div>
          <div class="history-items-list"></div>
        `;
        
        const itemsList = groupDiv.querySelector('.history-items-list');
        
        grouped[dateHeader].forEach(item => {
          const itemCard = document.createElement('div');
          itemCard.className = 'history-card-item';
          
          const cleanCorrected = item.result.correctedText.replace(/<\/?mark>/g, '');
          
          const d = new Date(item.date);
          const timeStr = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
          
          itemCard.innerHTML = `
            <div class="history-card-content">
              <div class="history-card-original font-serif">${item.originalText}</div>
              <div class="history-card-corrected font-serif">
                <i data-lucide="corner-down-right" style="width: 14px; height: 14px; display: inline-block; vertical-align: -3px; margin-right: 2px;"></i>${cleanCorrected}
              </div>
              <div class="history-card-meta" style="margin-top: 0.4rem;">
                <span class="feedback-badge badge-error-type" style="padding: 0.15rem 0.45rem; font-size: 0.7rem;">${item.result.errorType}</span>
                <span class="badge badge-academic" style="padding: 0.15rem 0.45rem; font-size: 0.7rem;">HSK ${item.hskLevel}급</span>
                <span class="text-muted" style="font-size: 0.72rem;"><i data-lucide="clock" style="width: 11px; height: 11px; display: inline-block; vertical-align: -1px; margin-right: 2px;"></i>${timeStr}</span>
              </div>
            </div>
            <div class="history-card-arrow">
              <i data-lucide="chevron-right" style="width: 18px; height: 18px;"></i>
            </div>
          `;
          
          itemCard.addEventListener('click', () => {
            openHistoryDetail(item);
          });
          
          itemsList.appendChild(itemCard);
        });
        
        listContainer.appendChild(groupDiv);
      });

      if (window.lucide) {
        window.lucide.createIcons();
      }
    } catch (err) {
      handleApiError(err, 'Render History');
    }
  }

  // 필터 검색 리스너
  document.getElementById('search-history-input').addEventListener('input', () => renderHistory());
  document.getElementById('filter-hsk-select').addEventListener('change', () => renderHistory());

  // 일지 전체 삭제
  document.getElementById('btn-clear-history').addEventListener('click', async () => {
    try {
      const history = await DB.getHistory(currentUser.username);
      if (history.length === 0) {
        showToast('삭제할 학습 기록이 없습니다.', 'info');
        return;
      }

      if (confirm('저장된 모든 문장 교정 기록을 영구적으로 삭제하시겠습니까?')) {
        await DB.clearHistory(currentUser.username);
        await renderHistory();
        showToast('학습 일지가 완전히 초기화되었습니다.', 'info');
      }
    } catch (err) {
      handleApiError(err, 'Clear History');
    }
  });

  // 상세 기록 화면 오픈 (6.5)
  function openHistoryDetail(item) {
    activeDetailHistoryId = item.id;
    
    document.getElementById('detail-original').innerHTML = item.result.originalHighlighted;
    document.getElementById('detail-corrected').innerHTML = item.result.correctedText;
    document.getElementById('detail-error-type').textContent = item.result.errorType;
    document.getElementById('detail-feedback-level').textContent = `HSK ${item.hskLevel}급 맞춤 피드백`;
    
    const d = new Date(item.date);
    const dateStr = `${d.getFullYear()}.${(d.getMonth() + 1).toString().padStart(2, '0')}.${d.getDate().toString().padStart(2, '0')} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    document.getElementById('detail-save-date').innerHTML = `<i data-lucide="clock" style="width: 12px; height: 12px; display: inline-block; vertical-align: -1px;"></i> 저장일: ${dateStr}`;
    
    document.getElementById('detail-explanation').textContent = item.result.explanation;
    
    const list = document.getElementById('detail-examples');
    const card = document.getElementById('detail-examples-card');
    list.innerHTML = '';
    
    const examples = item.result.examples || [];
    if (examples.length > 0) {
      card.classList.remove('hidden');
      examples.forEach(ex => {
        const div = document.createElement('div');
        div.className = 'example-item';
        div.innerHTML = `
          <p class="example-zh font-serif">${ex.zh}</p>
          <p class="example-ko">${ex.ko}</p>
        `;
        list.appendChild(div);
      });
    } else {
      card.classList.add('hidden');
    }
    
    showScreen('screen-history-detail');
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  // 상세 화면에서 기록 삭제
  document.getElementById('btn-delete-detail-item').addEventListener('click', async () => {
    if (!activeDetailHistoryId) return;

    if (confirm('이 문장 교정 기록을 학습 일지에서 영구 삭제하시겠습니까?')) {
      try {
        await DB.deleteHistoryItem(activeDetailHistoryId);
        showToast('성공적으로 삭제되었습니다.', 'info');
        activeDetailHistoryId = null;
        await renderHistory();
        showScreen('screen-history-list');
      } catch (err) {
        handleApiError(err, 'Delete History Detail');
      }
    }
  });

  // ==========================================
  // 7. SETTINGS MODAL DIALOG (API Key Only)
  // ==========================================
  
  const openSettingsBtn = document.getElementById('btn-open-settings');
  const openSettingsBottomBtn = document.getElementById('btn-open-settings-bottom');
  const closeSettingsModalBtn = document.getElementById('btn-close-settings-modal');
  const okSettingsModalBtn = document.getElementById('btn-ok-settings-modal');
  const settingsModal = document.getElementById('modal-settings');

  function openSettingsModal() {
    if (!currentUser) return;
    updateApiKeyStatus(currentUser.apiKey);
    settingsModal.classList.remove('hidden');
  }

  function closeSettingsModal() {
    settingsModal.classList.add('hidden');
  }

  openSettingsBtn.addEventListener('click', openSettingsModal);
  openSettingsBottomBtn.addEventListener('click', openSettingsModal);
  closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
  okSettingsModalBtn.addEventListener('click', closeSettingsModal);

  // API Key 등록
  document.getElementById('settings-api-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const keyInput = document.getElementById('settings-api-key');
    if (keyInput.disabled) {
      showToast('이미 키가 등록되어 있습니다. 변경하려면 먼저 삭제해 주세요.', 'warning');
      return;
    }

    const key = keyInput.value.trim();
    if (!key) {
      showToast('Gemini API Key를 입력해 주세요.', 'error');
      return;
    }

    try {
      await DB.saveApiKey(currentUser.username, key);
      currentUser.apiKey = key;
      updateApiKeyStatus(key);
      updateApiModeBadge();

      showToast('Gemini API Key가 안전하게 저장되었습니다!', 'success');
      closeSettingsModal();
    } catch (err) {
      handleApiError(err, 'Save API Key');
    }
  });

  // API Key 삭제
  document.getElementById('btn-delete-api-key').addEventListener('click', async () => {
    if (confirm('저장된 API Key를 삭제하시겠습니까? 삭제 시 모의 분석 모드로 돌아갑니다.')) {
      try {
        await DB.saveApiKey(currentUser.username, '');
        currentUser.apiKey = '';
        updateApiKeyStatus('');
        updateApiModeBadge();

        showToast('API Key가 삭제되었습니다.', 'info');
      } catch (err) {
        handleApiError(err, 'Delete API Key');
      }
    }
  });

  // 초기 자동 세션 검사 시작
  checkSession();
});
