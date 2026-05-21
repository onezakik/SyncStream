// ========== UI: ЧАТ, ПОЛЬЗОВАТЕЛИ, ГРОМКОСТЬ ==========

// Глобальные переменные UI
let userVolumes = new Map();
let userMuteStates = new Map();

window.userVolumes = userVolumes;
window.userMuteStates = userMuteStates;

// Инициализация chatHistory
if (typeof window.chatHistory === 'undefined') {
    window.chatHistory = [];
}

// Helper для экранирования
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ========== ОТЛАДКА ==========
window.toggleDebug = function() {
    const panel = document.getElementById('debugPanel');
    if (panel) panel.classList.toggle('visible');
};

// ========== ОБЩИЕ ФУНКЦИИ ==========
window.copyRoomCode = function() {
    navigator.clipboard.writeText(window.roomId);
    window.addSystemMessage('✅ Код комнаты скопирован');
};

window.leaveRoom = function() {
    if (confirm('Выйти из комнаты?')) {
        if (typeof window.closeAllPeerConnections === 'function') window.closeAllPeerConnections();
        const s = window.getSocket();
        if (s) s.disconnect();
        if (window.localStream) window.localStream.getTracks().forEach(t => t.stop());
        window.location.href = '/';
    }
};

window.inviteFriends = function() {
    navigator.clipboard.writeText(window.location.href);
    window.addSystemMessage('✅ Ссылка скопирована');
};

window.toggleFullscreen = function() {
    const wrapper = document.querySelector('.player-wrapper');
    if (!document.fullscreenElement && wrapper) {
        wrapper.requestFullscreen();
    } else {
        document.exitFullscreen();
    }
};

// ========== ВКЛАДКИ ==========
window.switchTab = function(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    
    const tabs = document.querySelectorAll('.tab');
    for (let i = 0; i < tabs.length; i++) {
        if (tab === 'chat' && tabs[i].textContent.includes('Чат')) {
            tabs[i].classList.add('active');
        } else if (tab === 'users' && tabs[i].textContent.includes('Участники')) {
            tabs[i].classList.add('active');
        }
    }
    
    if (tab === 'chat') {
        if (window.tabContent) {
            window.tabContent.innerHTML = `
                <div class="chat-messages" id="chatMessages"></div>
                <div class="chat-input">
                    <input type="text" id="messageInput" placeholder="Сообщение..." onkeypress="if(event.key==='Enter') window.sendMessage()">
                    <button onclick="window.sendMessage()">➤</button>
                </div>
            `;
        }
        window.restoreChatHistory();
    } else {
        if (window.tabContent) {
            window.tabContent.innerHTML = `
                <div class="users-header">
                    <span class="users-title">👥 Участники (<span id="userCountDisplay">0</span>)</span>
                    <button class="mute-all-btn" id="muteAllBtn" onclick="window.muteAllExceptSelf()" title="Заглушить всех">🔊</button>
                </div>
                <div class="users-list" id="usersList"></div>
            `;
        }
        if (window.currentUsers && window.currentUsers.length > 0) {
            window.updateUsersList(window.currentUsers);
        }
    }
};

// ========== ЧАТ ==========
window.sendMessage = function() {
    const input = document.getElementById('messageInput');
    const s = window.getSocket();
    if (!input || !input.value.trim() || !s || !s.connected) return;
    
    s.emit('chat-message', {
        roomId: window.roomId,
        userId: window.userId,
        userName: window.userName,
        text: input.value.trim()
    });
    input.value = '';
};

window.addChatMessage = function(data) {
    const messages = document.getElementById('chatMessages');
    const time = new Date(data.timestamp || Date.now()).toLocaleTimeString();
    
    if (!window.chatHistory) window.chatHistory = [];
    window.chatHistory.push({ userName: data.userName, text: data.text, time, system: false });
    
    if (messages) {
        const msg = document.createElement('div');
        msg.className = 'chat-message';
        msg.innerHTML = `
            <div class="message-header">
                <span class="message-author">${escapeHtml(data.userName)}</span>
                <span class="message-time">${time}</span>
            </div>
            <div class="message-text">${escapeHtml(data.text)}</div>
        `;
        messages.appendChild(msg);
        messages.scrollTop = messages.scrollHeight;
    }
};

window.addSystemMessage = function(text) {
    const messages = document.getElementById('chatMessages');
    
    if (!window.chatHistory) window.chatHistory = [];
    window.chatHistory.push({ text, system: true });
    
    if (messages) {
        const msg = document.createElement('div');
        msg.className = 'chat-message system';
        msg.textContent = text;
        messages.appendChild(msg);
        messages.scrollTop = messages.scrollHeight;
    }
};

window.restoreChatHistory = function() {
    const messages = document.getElementById('chatMessages');
    if (!messages) return;
    
    messages.innerHTML = '';
    if (!window.chatHistory) window.chatHistory = [];
    
    if (window.chatHistory.length === 0) {
        messages.innerHTML = '<div class="chat-message system">Добро пожаловать в чат!</div>';
    } else {
        window.chatHistory.forEach(msg => {
            const msgDiv = document.createElement('div');
            msgDiv.className = 'chat-message' + (msg.system ? ' system' : '');
            if (msg.system) {
                msgDiv.textContent = msg.text;
            } else {
                msgDiv.innerHTML = `
                    <div class="message-header">
                        <span class="message-author">${escapeHtml(msg.userName)}</span>
                        <span class="message-time">${msg.time}</span>
                    </div>
                    <div class="message-text">${escapeHtml(msg.text)}</div>
                `;
            }
            messages.appendChild(msgDiv);
        });
    }
    messages.scrollTop = messages.scrollHeight;
};

// ========== СПИСОК ПОЛЬЗОВАТЕЛЕЙ ==========
window.updateUsersList = function(users) {
    window.currentUsers = users;
    if (window.userCount) window.userCount.textContent = users.length;
    
    const userCountDisplay = document.getElementById('userCountDisplay');
    if (userCountDisplay) userCountDisplay.textContent = users.length;
    
    const usersList = document.getElementById('usersList');
    if (!usersList) return;
    
    if (users.length === 0) {
        usersList.innerHTML = '<div class="user-card">Ожидание участников...</div>';
        return;
    }
    
    // Проверяем, все ли пользователи (кроме себя) заглушены
    let allOthersMuted = true;
    users.forEach(user => {
        if (user.id !== window.userId && !userMuteStates.get(user.id)) {
            allOthersMuted = false;
        }
    });
    
    // Обновляем кнопку "Заглушить всех"
    const muteAllBtn = document.getElementById('muteAllBtn');
    if (muteAllBtn) {
        if (users.length <= 1) {
            muteAllBtn.style.opacity = '0.5';
            muteAllBtn.disabled = true;
        } else {
            muteAllBtn.style.opacity = '1';
            muteAllBtn.disabled = false;
            if (allOthersMuted) {
                muteAllBtn.classList.add('active');
                muteAllBtn.innerHTML = '🔇';
                muteAllBtn.title = 'Включить всех';
            } else {
                muteAllBtn.classList.remove('active');
                muteAllBtn.innerHTML = '🔊';
                muteAllBtn.title = 'Заглушить всех';
            }
        }
    }
    
    usersList.innerHTML = users.map(user => `
        <div class="user-card ${userMuteStates.get(user.id) ? 'muted' : ''}" data-user-id="${user.id}">
            <div class="user-avatar">${user.name ? user.name.charAt(0).toUpperCase() : '?'}</div>
            <div class="user-info">
                <div class="user-name">
                    ${escapeHtml(user.name || 'Аноним')} ${user.id === window.userId ? '(Вы)' : ''}
                    ${user.mic ? '<span class="audio-indicator"></span>' : ''}
                </div>
                <div class="user-status">
                    <span class="status-badge online">● онлайн</span>
                    ${user.mic ? '🎤' : '🎤❌'} ${user.camera ? '📹' : '📹❌'}
                </div>
                ${user.id !== window.userId ? `
                <div class="user-volume-control">
                    <span class="volume-icon" onclick="window.toggleUserMute('${user.id}')">${userMuteStates.get(user.id) ? '🔇' : '🔊'}</span>
                    <input type="range" class="volume-slider" min="0" max="100" value="${Math.round((userVolumes.get(user.id) || 1) * 100)}" 
                           oninput="window.adjustUserVolume('${user.id}', this.value)">
                    <span class="volume-value">${Math.round((userVolumes.get(user.id) || 1) * 100)}%</span>
                </div>
                ` : ''}
            </div>
        </div>
    `).join('');
    
    if (typeof window.updateParticipantsVideos === 'function') {
        window.updateParticipantsVideos();
    }
};

// ========== ГРОМКОСТЬ ==========
window.setMasterVolume = function(value) {
    const volume = parseInt(value) / 100;
    const volumeValue = document.getElementById('masterVolumeValue');
    if (volumeValue) volumeValue.textContent = value + '%';
    
    if (window.remoteAudioElements) {
        window.remoteAudioElements.forEach((audio, userId) => {
            const uVolume = userVolumes.get(userId) || 1;
            audio.volume = volume * uVolume;
        });
    }
};

window.adjustUserVolume = function(targetUserId, volumeValue) {
    const volume = parseInt(volumeValue) / 100;
    userVolumes.set(targetUserId, volume);
    
    if (window.remoteAudioElements) {
        const audio = window.remoteAudioElements.get(targetUserId);
        if (audio) {
            const masterVolumeSlider = document.getElementById('masterVolume');
            const masterVolume = masterVolumeSlider ? masterVolumeSlider.value : 100;
            audio.volume = volume * (masterVolume / 100);
        }
    }
    
    // Обновить отображение
    const volumeSpans = document.querySelectorAll(`.volume-value`);
    volumeSpans.forEach(span => {
        const card = span.closest(`.user-card[data-user-id="${targetUserId}"]`);
        if (card) span.textContent = Math.round(volume * 100) + '%';
    });
    
    // Обновляем слайдер в remote video
    const remoteSlider = document.querySelector(`.remote-video-volume-slider[oninput*="${targetUserId}"]`);
    if (remoteSlider) remoteSlider.value = volume * 100;
};

window.toggleUserMute = function(targetUserId) {
    if (!window.remoteAudioElements) return;
    const audio = window.remoteAudioElements.get(targetUserId);
    if (!audio) return;
    
    audio.muted = !audio.muted;
    userMuteStates.set(targetUserId, audio.muted);
    
    const userCard = document.querySelector(`.user-card[data-user-id="${targetUserId}"]`);
    if (userCard) {
        const icon = userCard.querySelector('.volume-icon');
        if (icon) icon.textContent = audio.muted ? '🔇' : '🔊';
        userCard.classList.toggle('muted', audio.muted);
    }
    
    // Обновляем иконку в remote video
    const remoteIcon = document.querySelector(`.remote-video-volume-icon[onclick*="${targetUserId}"]`);
    if (remoteIcon) remoteIcon.textContent = audio.muted ? '🔇' : '🔊';
    
    // Обновляем состояние кнопки "Заглушить всех"
    let allOthersMuted = true;
    if (window.currentUsers) {
        window.currentUsers.forEach(user => {
            if (user.id !== window.userId && !userMuteStates.get(user.id)) {
                allOthersMuted = false;
            }
        });
    }
    
    const muteAllBtn = document.getElementById('muteAllBtn');
    if (muteAllBtn && window.currentUsers && window.currentUsers.length > 1) {
        if (allOthersMuted) {
            muteAllBtn.classList.add('active');
            muteAllBtn.innerHTML = '🔇';
            muteAllBtn.title = 'Включить всех';
        } else {
            muteAllBtn.classList.remove('active');
            muteAllBtn.innerHTML = '🔊';
            muteAllBtn.title = 'Заглушить всех';
        }
    }
};

window.muteAllExceptSelf = function() {
    if (!window.remoteAudioElements) return;
    
    // Проверяем, все ли уже заглушены
    let allMuted = true;
    window.remoteAudioElements.forEach((audio, userId) => {
        if (!audio.muted) {
            allMuted = false;
        }
    });
    
    // Если все заглушены - включаем всех, иначе - глушим всех
    const newMuteState = !allMuted;
    
    window.remoteAudioElements.forEach((audio, userId) => {
        audio.muted = newMuteState;
        userMuteStates.set(userId, newMuteState);
        
        const userCard = document.querySelector(`.user-card[data-user-id="${userId}"]`);
        if (userCard) {
            const icon = userCard.querySelector('.volume-icon');
            if (icon) icon.textContent = newMuteState ? '🔇' : '🔊';
            userCard.classList.toggle('muted', newMuteState);
        }
        
        const remoteIcon = document.querySelector(`.remote-video-volume-icon[onclick*="${userId}"]`);
        if (remoteIcon) remoteIcon.textContent = newMuteState ? '🔇' : '🔊';
    });
    
    const muteAllBtn = document.getElementById('muteAllBtn');
    if (muteAllBtn) {
        if (newMuteState) {
            muteAllBtn.classList.add('active');
            muteAllBtn.innerHTML = '🔇';
            muteAllBtn.title = 'Включить всех';
        } else {
            muteAllBtn.classList.remove('active');
            muteAllBtn.innerHTML = '🔊';
            muteAllBtn.title = 'Заглушить всех';
        }
    }
    
    window.addSystemMessage(newMuteState ? '🔇 Все заглушены' : '🔊 Звук включен для всех');
};

console.log('✅ room-ui.js загружен');