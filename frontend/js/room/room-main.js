// ========== ТОЧКА ВХОДА ==========

// Загрузка информации о комнате
async function loadRoom() {
    try {
        const response = await fetch('/api/rooms/' + window.roomId);
        if (!response.ok) throw new Error('Комната не найдена');
        
        const data = await response.json();
        
        if (data.videoId && window.videoUrlInput) {
            let url = data.videoType === 'youtube' 
                ? 'https://www.youtube.com/watch?v=' + data.videoId 
                : data.videoId;
            window.videoUrlInput.value = url;
            window.currentVideoUrl = url;
            setTimeout(() => {
                if (typeof window.loadVideo === 'function') {
                    window.loadVideo(true);
                }
            }, 1000);
        }
    } catch (err) {
        if (window.log) window.log('❌ Ошибка загрузки комнаты: ' + err.message, 'error');
    }
}

// Функции для микрофона и камеры в комнате
window.toggleMicInRoom = async function() {
    if (typeof window.toggleMic === 'function') {
        window.toggleMic();
    } else {
        console.log('toggleMic not ready yet');
        // Инициализируем если еще нет
        if (typeof window.initLocalStream === 'function') {
            await window.initLocalStream();
            if (typeof window.toggleMic === 'function') {
                window.toggleMic();
            }
        }
    }
};

window.toggleCameraInRoom = async function() {
    if (typeof window.toggleCamera === 'function') {
        window.toggleCamera();
    } else {
        console.log('toggleCamera not ready yet');
        // Инициализируем если еще нет
        if (typeof window.initLocalStream === 'function') {
            await window.initLocalStream();
            if (typeof window.toggleCamera === 'function') {
                window.toggleCamera();
            }
        }
    }
};

// Восстановление состояния медиа из localStorage
function restoreMediaState() {
    const savedMic = localStorage.getItem('micActive');
    const savedCamera = localStorage.getItem('cameraActive');
    
    if (savedMic === 'true') {
        setTimeout(() => {
            if (typeof window.toggleMic === 'function') {
                window.toggleMic();
            }
        }, 1000);
    }
    if (savedCamera === 'true') {
        setTimeout(() => {
            if (typeof window.toggleCamera === 'function') {
                window.toggleCamera();
            }
        }, 1500);
    }
}

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
    if (window.roomIdDisplay) {
        window.roomIdDisplay.textContent = window.roomId || 'Ошибка';
    }
    
    if (window.videoControls) {
        window.videoControls.style.display = 'none';
    }
    
    // Инициализация медиа
    if (typeof window.initLocalStream === 'function') {
        window.initLocalStream();
    }
    
    // Настройка сокета
    if (typeof window.setupSocketEvents === 'function' && typeof connectSocket === 'function') {
        const callbacks = window.setupSocketEvents(window.roomId, window.userId, window.userName);
        const socket = connectSocket(window.roomId, window.userId, window.userName, callbacks);
        window.setSocket(socket);
    } else {
        if (window.log) window.log('❌ Socket функции не найдены', 'error');
    }
    
    setTimeout(loadRoom, 500);
    setTimeout(() => {
        if (typeof window.switchTab === 'function') {
            window.switchTab('chat');
        }
    }, 100);
    
    // Восстанавливаем состояние микрофона и камеры
    restoreMediaState();
    
    const masterVolumeSlider = document.getElementById('masterVolume');
    if (masterVolumeSlider && typeof window.setMasterVolume === 'function') {
        window.setMasterVolume(100);
    }
});

// Очистка
window.addEventListener('beforeunload', () => {
    const hls = window.getHls?.();
    if (hls) hls.destroy();
    if (window.localStream) window.localStream.getTracks().forEach(t => t.stop());
    const s = window.getSocket();
    if (s) s.disconnect();
    if (typeof window.closeAllPeerConnections === 'function') {
        window.closeAllPeerConnections();
    }
});