// Глобальная функция для подключения сокета
function connectSocket(roomId, userId, userName, callbacks) {
    console.log('🔌 Подключение к сокету...');
    
    const socket = io({
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000
    });
    
    socket.on('connect', () => {
        console.log('✅ Сокет подключен');
        if (callbacks.onConnect) callbacks.onConnect();
        socket.emit('join-room', { roomId, userId, userName });
    });
    
    socket.on('room-users', (users) => {
        console.log('📥 Получены пользователи:', users);
        if (callbacks.onRoomUsers) callbacks.onRoomUsers(users);
    });
    
    socket.on('user-joined', (data) => {
        if (callbacks.onUserJoined) callbacks.onUserJoined(data);
    });
    
    socket.on('user-left', (data) => {
        if (callbacks.onUserLeft) callbacks.onUserLeft(data);
    });
    
    socket.on('user-updated', (data) => {
        if (callbacks.onUserUpdated) callbacks.onUserUpdated(data);
    });
    
    socket.on('chat-message', (data) => {
        if (callbacks.onChatMessage) callbacks.onChatMessage(data);
    });
    
    socket.on('video-action', (data) => {
        console.log('📥 Video action received:', data);
        if (callbacks.onVideoAction) callbacks.onVideoAction(data);
    });
    
    socket.on('video-changed', (data) => {
        console.log('📥 Video changed:', data);
        if (callbacks.onVideoChanged) callbacks.onVideoChanged(data);
    });
    
    socket.on('video-state', (data) => {
        console.log('📥 Video state received:', data);
        if (callbacks.onVideoState) callbacks.onVideoState(data);
    });
    
    socket.on('request-sync-state', (data) => {
        console.log('📥 Request sync state:', data);
        if (callbacks.onRequestSyncState) callbacks.onRequestSyncState(data);
    });
    
    socket.on('force-sync', (data) => {
        console.log('📥 Force sync received:', data);
        if (callbacks.onForceSync) callbacks.onForceSync(data);
    });
    
    // ========== НОВЫЕ ОБРАБОТЧИКИ ДЛЯ ЛИДЕРА И МАРКЕРОВ ==========
    
    socket.on('leader-assigned', (data) => {
        console.log('👑 Назначен лидер:', data.leaderId);
        if (typeof window.setLeaderId === 'function') {
            window.setLeaderId(data.leaderId);
        }
        // Показываем уведомление в UI
        if (typeof window.addSystemMessage === 'function') {
            if (data.leaderId === userId) {
                window.addSystemMessage('👑 Вы стали лидером комнаты! Управление видео синхронизируется с вами.');
            } else {
                window.addSystemMessage(`👑 Лидер комнаты назначен. Синхронизация с лидером активна.`);
            }
        }
    });
    
    socket.on('leader-state', (data) => {
        console.log('📥 Leader state received:', data);
        if (typeof window.handleLeaderState === 'function') {
            window.handleLeaderState(data);
        }
    });
    
    socket.on('leader-pong', ({ timestamp }) => {
        if (typeof window.handleLeaderPong === 'function') {
            window.handleLeaderPong(timestamp);
        }
    });
    
    socket.on('new-marker', ({ marker, addedBy, timestamp }) => {
        console.log('📍 Новый маркер от', addedBy, marker);
        
        // Добавляем маркер от других пользователей
        if (!window.matchMarkers) window.matchMarkers = [];
        
        // Проверяем, нет ли уже такого маркера
        const exists = window.matchMarkers.some(m => m.id === marker.id);
        if (!exists) {
            window.matchMarkers.push(marker);
            
            // Обновляем отображение если панель открыта
            if (typeof window.renderMarkersOnTimeline === 'function') {
                window.renderMarkersOnTimeline();
            }
            
            // Показываем уведомление в чате
            if (typeof window.addSystemMessage === 'function') {
                const typeEmoji = {
                    goal: '⚽ ГОЛ!!!',
                    dangerous: '⚠️ Опасный момент!',
                    foul: '🟨 Фол',
                    card: '🟥 Карточка',
                    substitution: '🔄 Замена'
                };
                window.addSystemMessage(`${typeEmoji[marker.type] || '📍'} ${marker.description} (${window.formatTime ? window.formatTime(marker.time) : marker.time}) от ${addedBy}`);
            }
        }
    });
    
    socket.on('system-message', (data) => {
        if (typeof window.addSystemMessage === 'function') {
            window.addSystemMessage(data.text);
        }
    });
    
    socket.on('webrtc-offer', (data) => {
        console.log('📥 WebRTC offer received:', data);
        if (callbacks.onWebRTCOffer) callbacks.onWebRTCOffer(data);
    });
    
    socket.on('webrtc-answer', (data) => {
        console.log('📥 WebRTC answer received:', data);
        if (callbacks.onWebRTCAnswer) callbacks.onWebRTCAnswer(data);
    });
    
    socket.on('webrtc-ice', (data) => {
        console.log('📥 WebRTC ice received:', data);
        if (callbacks.onWebRTCIce) callbacks.onWebRTCIce(data);
    });
    
    socket.on('connect_error', (err) => {
        console.log('❌ Ошибка сокета: ' + err.message);
        if (typeof window.addSystemMessage === 'function') {
            window.addSystemMessage(`⚠️ Ошибка подключения: ${err.message}`);
        }
    });
    
    socket.on('disconnect', (reason) => {
        console.log('⚠️ Сокет отключен: ' + reason);
        if (callbacks.onDisconnect) callbacks.onDisconnect(reason);
        if (typeof window.addSystemMessage === 'function') {
            window.addSystemMessage(`⚠️ Отключено от сервера: ${reason}`);
        }
    });
    
    socket.on('reconnect', (attemptNumber) => {
        console.log('🔄 Сокет переподключен после ' + attemptNumber + ' попыток');
        if (callbacks.onConnect) callbacks.onConnect();
        socket.emit('join-room', { roomId, userId, userName });
        if (typeof window.addSystemMessage === 'function') {
            window.addSystemMessage(`✅ Переподключено к серверу`);
        }
    });
    
    socket.on('reconnect_error', (err) => {
        console.log('❌ Ошибка переподключения:', err);
    });
    
    return socket;
}

// Экспорт для использования в других файлах
if (typeof window !== 'undefined') {
    window.connectSocket = connectSocket;
}

// Для Node.js окружения (хотя этот файл обычно только для клиента)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { connectSocket };
}