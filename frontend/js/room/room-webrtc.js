// ========== WEBRTC ==========

// Убедимся что log существует
if (typeof window.log !== 'function') {
    window.log = function(message, type) {
        console.log(`[${type || 'info'}] ${message}`);
    };
}

const peerConnections = new Map();
const remoteStreams = new Map();
const remoteAudioElements = new Map();
const remoteVideoElements = new Map();
let pendingOffers = new Set();

const peerConfig = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ],
    iceCandidatePoolSize: 10
};

// Экспорт
window.peerConnections = peerConnections;
window.remoteAudioElements = remoteAudioElements;
window.remoteVideoElements = remoteVideoElements;
window.remoteStreams = remoteStreams;

// ========== ИНИЦИАЛИЗАЦИЯ ЛОКАЛЬНОГО СТРИМА ==========
async function initLocalStream() {
    try {
        window.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        window.localStream.getAudioTracks().forEach(t => t.enabled = false);
        window.localStream.getVideoTracks().forEach(t => t.enabled = false);
        if (window.localVideo) {
            window.localVideo.srcObject = window.localStream;
        }
        if (window.log) window.log('✅ Медиа-поток получен', 'success');
        return true;
    } catch (err) {
        if (err.name === 'NotAllowedError') {
            if (window.log) window.log('⚠️ Доступ к медиа отклонен', 'warning');
            if (window.micBtn) window.micBtn.style.display = 'none';
            if (window.cameraBtn) window.cameraBtn.style.display = 'none';
        } else {
            if (window.log) window.log('⚠️ Ошибка медиа: ' + err.message, 'warning');
        }
        return false;
    }
}

// ========== СОЗДАНИЕ PEER CONNECTION ==========
async function createPeerConnection(targetUserId) {
    if (peerConnections.has(targetUserId)) {
        return peerConnections.get(targetUserId);
    }
    
    if (pendingOffers.has(targetUserId)) {
        if (window.log) window.log(`⚠️ Offer для ${targetUserId} уже отправляется`, 'warning');
        return null;
    }
    
    if (window.log) window.log(`🔗 Создание PeerConnection для ${targetUserId}`, 'info');
    
    const pc = new RTCPeerConnection(peerConfig);
    
    if (window.localStream) {
        window.localStream.getTracks().forEach(track => {
            pc.addTrack(track, window.localStream);
        });
    }
    
    const s = window.getSocket();
    
    pc.onicecandidate = (event) => {
        if (event.candidate && s && s.connected) {
            s.emit('webrtc-ice', { targetUserId, candidate: event.candidate, userId: window.userId, roomId: window.roomId });
        }
    };
    
    pc.onconnectionstatechange = () => {
        if (window.log) window.log(`🔗 Состояние PC с ${targetUserId}: ${pc.connectionState}`, 'info');
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            peerConnections.delete(targetUserId);
            pendingOffers.delete(targetUserId);
            removeRemoteUser(targetUserId);
        }
    };
    
    pc.ontrack = (event) => {
        if (window.log) window.log(`📥 Получен трек от ${targetUserId}: ${event.track.kind}`, 'success');
        const stream = event.streams[0];
        remoteStreams.set(targetUserId, stream);
        
        if (!remoteAudioElements.has(targetUserId)) {
            const audio = new Audio();
            audio.srcObject = stream;
            audio.autoplay = true;
            audio.dataset.userId = targetUserId;
            
            const userVolume = (window.userVolumes && window.userVolumes.get(targetUserId)) || 1;
            const masterVolumeSlider = document.getElementById('masterVolume');
            const masterVolume = masterVolumeSlider ? masterVolumeSlider.value : 100;
            audio.volume = userVolume * (masterVolume / 100);
            
            document.body.appendChild(audio);
            remoteAudioElements.set(targetUserId, audio);
            
            audio.play().catch(err => {
                if (window.log) window.log(`⚠️ Аудио для ${targetUserId} ожидает взаимодействия`, 'warning');
            });
        }
        
        if (stream.getVideoTracks().length > 0 && !remoteVideoElements.has(targetUserId)) {
            createRemoteVideoElement(targetUserId, stream);
        }
        
        if (typeof window.updateParticipantsVideos === 'function') {
            window.updateParticipantsVideos();
        }
    };
    
    peerConnections.set(targetUserId, pc);
    return pc;
}

function createRemoteVideoElement(userId, stream) {
    if (window.log) window.log(`📹 Создание видео-элемента для ${userId}`, 'info');
    
    const oldContainer = document.getElementById(`remote-video-${userId}`);
    if (oldContainer) oldContainer.remove();
    
    const user = window.currentUsers ? window.currentUsers.find(u => u.id === userId) : null;
    
    const container = document.createElement('div');
    container.className = 'remote-video-container';
    container.id = `remote-video-${userId}`;
    
    const video = document.createElement('video');
    video.className = 'remote-video';
    video.srcObject = stream;
    video.autoplay = true;
    video.playsInline = true;
    video.muted = false;
    
    container.appendChild(video);
    
    const label = document.createElement('div');
    label.className = 'remote-video-label';
    label.innerHTML = `
        <span class="remote-video-name">📹 ${user ? escapeHtml(user.name) : 'Участник'}</span>
        <div class="remote-video-volume">
            <span class="remote-video-volume-icon" onclick="window.toggleUserMute('${userId}')">🔊</span>
            <input type="range" class="remote-video-volume-slider" min="0" max="100" value="${((window.userVolumes && window.userVolumes.get(userId)) || 1) * 100}" 
                   oninput="window.adjustUserVolume('${userId}', this.value)">
        </div>
    `;
    container.appendChild(label);
    
    if (window.participantsVideos) {
        window.participantsVideos.appendChild(container);
    }
    remoteVideoElements.set(userId, container);
    
    video.play().catch(err => {
        if (window.log) window.log(`⚠️ Видео для ${userId} ожидает взаимодействия: ${err.message}`, 'warning');
    });
}

function removeRemoteUser(userId) {
    if (window.log) window.log(`🗑️ Удаление пользователя ${userId}`, 'info');
    const audio = remoteAudioElements.get(userId);
    if (audio) {
        audio.remove();
        remoteAudioElements.delete(userId);
    }
    const video = remoteVideoElements.get(userId);
    if (video) {
        video.remove();
        remoteVideoElements.delete(userId);
    }
    remoteStreams.delete(userId);
}

function updateParticipantsVideos() {
    remoteVideoElements.forEach((container, userId) => {
        const user = window.currentUsers ? window.currentUsers.find(u => u.id === userId) : null;
        if (user && user.camera) {
            container.style.display = 'block';
        } else {
            container.style.display = 'none';
        }
    });
}

function closeAllPeerConnections() {
    peerConnections.forEach((pc, userId) => {
        if (window.log) window.log(`🔌 Закрытие соединения с ${userId}`, 'info');
        pc.close();
    });
    peerConnections.clear();
    pendingOffers.clear();
    remoteAudioElements.forEach(a => a.remove());
    remoteAudioElements.clear();
    remoteVideoElements.forEach(v => v.remove());
    remoteVideoElements.clear();
}

// ========== СОЗДАНИЕ OFFER ==========
async function createAndSendOffer(targetUserId) {
    if (pendingOffers.has(targetUserId)) {
        if (window.log) window.log(`⚠️ Offer для ${targetUserId} уже создается`, 'warning');
        return;
    }
    
    pendingOffers.add(targetUserId);
    
    try {
        const pc = await createPeerConnection(targetUserId);
        if (!pc) {
            pendingOffers.delete(targetUserId);
            return;
        }
        
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        
        const s = window.getSocket();
        if (s && s.connected) {
            s.emit('webrtc-offer', { targetUserId, offer, userId: window.userId, roomId: window.roomId });
            if (window.log) window.log(`📤 Offer отправлен для ${targetUserId}`, 'success');
        }
    } catch (err) {
        if (window.log) window.log(`❌ Ошибка создания offer для ${targetUserId}: ${err.message}`, 'error');
    } finally {
        pendingOffers.delete(targetUserId);
    }
}

// ========== МЕДИА КНОПКИ ==========
window.toggleMic = async function() {
    if (!window.localStream && !(await initLocalStream())) return;
    window.isMicActive = !window.isMicActive;
    if (window.localStream) {
        window.localStream.getAudioTracks().forEach(t => t.enabled = window.isMicActive);
    }
    if (window.micBtn) window.micBtn.classList.toggle('active', window.isMicActive);
    const s = window.getSocket();
    if (s) s.emit('user-state-change', { userId: window.userId, type: 'mic', value: window.isMicActive });
};

window.toggleCamera = async function() {
    if (!window.localStream && !(await initLocalStream())) return;
    window.isCameraActive = !window.isCameraActive;
    if (window.localStream) {
        window.localStream.getVideoTracks().forEach(t => t.enabled = window.isCameraActive);
    }
    if (window.cameraBtn) window.cameraBtn.classList.toggle('active', window.isCameraActive);
    if (window.cameraContainer) window.cameraContainer.classList.toggle('active', window.isCameraActive);
    const s = window.getSocket();
    if (s) s.emit('user-state-change', { userId: window.userId, type: 'camera', value: window.isCameraActive });
    
    updateParticipantsVideos();
};



// Обновляем кнопки в header при изменении состояния
function updateHeaderButtons() {
    const micBtn = document.getElementById('micBtnHeader');
    const cameraBtn = document.getElementById('cameraBtnHeader');
    
    if (micBtn) {
        if (window.isMicActive) {
            micBtn.classList.add('active');
            micBtn.title = 'Выключить микрофон';
        } else {
            micBtn.classList.remove('active');
            micBtn.title = 'Включить микрофон';
        }
    }
    
    if (cameraBtn) {
        if (window.isCameraActive) {
            cameraBtn.classList.add('active');
            cameraBtn.title = 'Выключить камеру';
        } else {
            cameraBtn.classList.remove('active');
            cameraBtn.title = 'Включить камеру';
        }
    }
}

// Обновляем существующие функции toggleMic и toggleCamera
const originalToggleMic = window.toggleMic;
window.toggleMic = async function() {
    if (typeof originalToggleMic === 'function') {
        await originalToggleMic();
    } else {
        if (!window.localStream && !(await window.initLocalStream())) return;
        window.isMicActive = !window.isMicActive;
        if (window.localStream) {
            window.localStream.getAudioTracks().forEach(t => t.enabled = window.isMicActive);
        }
    }
    updateHeaderButtons();
    
    const s = window.getSocket();
    if (s) s.emit('user-state-change', { userId: window.userId, type: 'mic', value: window.isMicActive });
};

const originalToggleCamera = window.toggleCamera;
window.toggleCamera = async function() {
    if (typeof originalToggleCamera === 'function') {
        await originalToggleCamera();
    } else {
        if (!window.localStream && !(await window.initLocalStream())) return;
        window.isCameraActive = !window.isCameraActive;
        if (window.localStream) {
            window.localStream.getVideoTracks().forEach(t => t.enabled = window.isCameraActive);
        }
        if (window.cameraContainer) window.cameraContainer.classList.toggle('active', window.isCameraActive);
    }
    updateHeaderButtons();
    
    const s = window.getSocket();
    if (s) s.emit('user-state-change', { userId: window.userId, type: 'camera', value: window.isCameraActive });
    
    if (typeof window.updateParticipantsVideos === 'function') {
        window.updateParticipantsVideos();
    }
};

// Экспортируем функцию обновления
window.updateHeaderButtons = updateHeaderButtons;

// Helper для экранирования
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Экспорт функций
window.initLocalStream = initLocalStream;
window.createPeerConnection = createPeerConnection;
window.createRemoteVideoElement = createRemoteVideoElement;
window.removeRemoteUser = removeRemoteUser;
window.updateParticipantsVideos = updateParticipantsVideos;
window.closeAllPeerConnections = closeAllPeerConnections;
window.createAndSendOffer = createAndSendOffer;

console.log('✅ room-webrtc.js загружен');