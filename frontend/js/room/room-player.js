// ========== room-player.js (УЛУЧШЕННАЯ ВЕРСИЯ С ПОДДЕРЖКОЙ RuTube и VK Video) ==========

let hls = null;
let youtubePlayer = null;
let youtubePlayerContainer = null;
let isPlayerReady = false;
let isYoutubeSeeking = false;
let syncLock = false;
let pendingSyncTime = null;
let pendingPlayState = null;
let lastVideoLoadTime = 0;
const MIN_LOAD_INTERVAL = 2000;

// Новые переменные для RuTube и VK Video
let rutubePlayer = null;
let vkPlayer = null;
let currentIframePlayer = null;
let currentPlayerType = null;

// Переменные для синхронизации
let syncDebugInfo = [];
let lastSyncTime = 0;
let syncCorrectionCount = 0;
let dynamicSyncThreshold = 0.5;
let pingHistory = [];
let isLeader = false;
let leaderId = null;
let lastLeaderState = null;
let localCorrections = 0;

// Маркеры
let matchMarkers = [];
let markerColors = {
    goal: '#ff4444',
    dangerous: '#ffaa00',
    foul: '#ff6600',
    substitution: '#44ff44',
    card: '#ff00ff'
};

// Экспорт глобальных переменных
window.isPlayerReady = () => isPlayerReady;
window.setPlayerReady = (val) => { isPlayerReady = val; };
window.getCurrentVideoType = () => window.currentVideoType;
window.setCurrentVideoType = (type) => { window.currentVideoType = type; };
window.getCurrentVideoUrl = () => window.currentVideoUrl;
window.setCurrentVideoUrl = (url) => { window.currentVideoUrl = url; };
window.getHls = () => hls;
window.getYoutubePlayer = () => youtubePlayer;
window.getSyncLock = () => syncLock;
window.setSyncLock = (val) => { syncLock = val; };
window.getDynamicSyncThreshold = () => dynamicSyncThreshold;
window.setLeader = (val) => { isLeader = val; };
window.getIsLeader = () => isLeader;

function formatTime(s) {
    if (!s || isNaN(s)) return '00:00';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    if (h > 0) {
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ========== ОЧИСТКА ПЛЕЕРА ==========
function cleanupPlayer() {
    console.log('cleanupPlayer вызван');
    
    if (hls) {
        hls.destroy();
        hls = null;
    }
    
    if (youtubePlayer) {
        try {
            youtubePlayer.destroy();
        } catch (e) {
            if (window.log) window.log('⚠️ Ошибка при уничтожении YouTube плеера: ' + e.message, 'warning');
        }
        youtubePlayer = null;
    }
    
    // Очистка RuTube плеера
    if (rutubePlayer && rutubePlayer.destroy) {
        try {
            rutubePlayer.destroy();
        } catch (e) {}
        rutubePlayer = null;
    }
    
    if (window.playerDiv) {
        window.playerDiv.innerHTML = '';
    }
    
    if (youtubePlayerContainer) {
        youtubePlayerContainer.remove();
        youtubePlayerContainer = null;
    }
    
    currentIframePlayer = null;
    currentPlayerType = null;
    isPlayerReady = false;
    pendingSyncTime = null;
    pendingPlayState = null;
}

// ========== ЗАГРУЗКА RuTube ==========
function loadRutubeVideo(url) {
    console.log('loadRutubeVideo вызван:', url);
    window.currentVideoType = 'rutube';
    
    if (window.playerDiv) {
        window.playerDiv.innerHTML = '';
    }
    
    let embedUrl = url;
    
    // Конвертируем обычный URL в embed если нужно
    if (url.includes('rutube.ru')) {
        if (url.includes('/video/embed/')) {
            embedUrl = url;
        } else if (url.includes('/video/')) {
            const videoId = url.match(/\/video\/([a-zA-Z0-9_]+)/)?.[1];
            if (videoId) {
                embedUrl = `https://rutube.ru/video/embed/${videoId}`;
            }
        } else if (url.includes('/metainfo/tv/')) {
            // Матч ТВ прямой эфир
            embedUrl = 'https://rutube.ru/metainfo/tv/1/';
        }
    }
    
    // Добавляем параметры для API
    embedUrl += (embedUrl.includes('?') ? '&' : '?') + 'autoplay=0&mute=0';
    
    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.style.cssText = 'width:100%;height:100%;border:0';
    iframe.allow = 'autoplay; fullscreen; encrypted-media';
    iframe.allowFullscreen = true;
    iframe.id = 'rutube-player';
    
    window.playerDiv.appendChild(iframe);
    
    if (window.videoTypeBadge) {
        if (embedUrl.includes('/metainfo/tv/')) {
            window.videoTypeBadge.innerHTML = '📺 Матч ТВ (RuTube)';
        } else {
            window.videoTypeBadge.innerHTML = '📺 RuTube';
        }
    }
    
    if (window.videoControls) window.videoControls.style.display = 'flex';
    
    // Для RuTube синхронизация ограничена (есть только play/pause через iframe API)
    iframe.onload = () => {
        isPlayerReady = true;
        if (window.log) window.log('✅ RuTube плеер загружен', 'success');
        
        // Пытаемся получить доступ к API если возможно
        try {
            const rutubeApi = iframe.contentWindow;
            if (rutubeApi && typeof rutubeApi.postMessage === 'function') {
                rutubePlayer = {
                    iframe: iframe,
                    api: rutubeApi,
                    play: () => rutubeApi.postMessage({ method: 'play' }, '*'),
                    pause: () => rutubeApi.postMessage({ method: 'pause' }, '*'),
                    seekTo: (time) => rutubeApi.postMessage({ method: 'seek', value: time }, '*')
                };
                if (window.log) window.log('✅ RuTube API доступен', 'success');
            }
        } catch (e) {
            if (window.log) window.log('⚠️ RuTube API не доступен (синхронизация ограничена)', 'warning');
        }
    };
}

// ========== ЗАГРУЗКА VK Video ==========
function loadVKVideo(url) {
    console.log('loadVKVideo вызван:', url);
    window.currentVideoType = 'vkvideo';
    
    if (window.playerDiv) {
        window.playerDiv.innerHTML = '';
    }
    
    let embedUrl = url;
    
    // Конвертируем в embed URL
    if (url.includes('vkvideo.ru') || url.includes('vk.com/video')) {
        const videoId = url.match(/video[_-]?(\d+_\d+)/)?.[1] || 
                       url.match(/video\/(\d+_\d+)/)?.[1];
        
        if (videoId) {
            const [ownerId, videoIdNum] = videoId.split('_');
            embedUrl = `https://vkvideo.ru/video_embed.php?oid=${ownerId}&id=${videoIdNum}&autoplay=0`;
        }
    }
    
    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.style.cssText = 'width:100%;height:100%;border:0';
    iframe.allow = 'autoplay; fullscreen; encrypted-media';
    iframe.allowFullscreen = true;
    iframe.id = 'vk-player';
    
    window.playerDiv.appendChild(iframe);
    
    if (window.videoTypeBadge) window.videoTypeBadge.innerHTML = '📺 VK Video';
    if (window.videoControls) window.videoControls.style.display = 'flex';
    
    iframe.onload = () => {
        isPlayerReady = true;
        if (window.log) window.log('✅ VK Video плеер загружен', 'success');
    };
}

// ========== ЗАГРУЗКА YouTube (существующий код) ==========
function loadYouTubeVideo(url) {
    console.log('loadYouTubeVideo вызван:', url);
    window.currentVideoType = 'youtube';
    
    youtubePlayerContainer = document.createElement('div');
    youtubePlayerContainer.id = 'youtube-player';
    youtubePlayerContainer.style.cssText = 'width:100%;height:100%;background:#000';
    if (window.playerDiv) {
        window.playerDiv.appendChild(youtubePlayerContainer);
    }
    
    if (window.videoTypeBadge) window.videoTypeBadge.innerHTML = '📺 YouTube';
    if (window.videoControls) window.videoControls.style.display = 'flex';
    
    const videoId = extractYouTubeId(url);
    
    if (typeof YT === 'undefined' || typeof YT.Player === 'undefined') {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
        
        window.onYouTubeIframeAPIReady = () => {
            createYouTubePlayer(videoId);
        };
    } else {
        createYouTubePlayer(videoId);
    }
}

function extractYouTubeId(url) {
    const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/);
    return match ? match[1] : 'dQw4w9WgXcQ';
}

function createYouTubePlayer(videoId) {
    if (!youtubePlayerContainer) {
        if (window.log) window.log('❌ Контейнер YouTube не найден', 'error');
        return;
    }
    
    youtubePlayer = new YT.Player('youtube-player', {
        videoId: videoId,
        playerVars: { 
            autoplay: 0, 
            controls: 0, 
            enablejsapi: 1, 
            origin: window.location.origin,
            modestbranding: 1,
            rel: 0
        },
        events: {
            'onReady': () => { 
                isPlayerReady = true; 
                if (window.log) window.log('✅ YouTube готов', 'success');
                
                if (pendingSyncTime !== null) {
                    syncYouTubeTime(pendingSyncTime);
                    pendingSyncTime = null;
                }
                if (pendingPlayState !== null) {
                    pendingPlayState ? youtubePlayer.playVideo() : youtubePlayer.pauseVideo();
                    pendingPlayState = null;
                }
                
                setInterval(() => {
                    if (isLeader && window.getSocket()) {
                        sendLeaderState();
                    } else if (!isLeader && leaderId) {
                        measureLatencyToLeader();
                    }
                }, 3000);
                
                setInterval(() => {
                    if (isPlayerReady && !syncLock) {
                        updateProgressDisplay();
                    }
                }, 1000);
            },
            'onStateChange': onYouTubeStateChange,
            'onError': (e) => {
                if (window.log) window.log('❌ Ошибка YouTube: ' + e.data, 'error');
            }
        }
    });
}

function onYouTubeStateChange(event) {
    if (!isPlayerReady || syncLock) return;
    
    const state = event.data;
    let currentTime = 0;
    try { currentTime = youtubePlayer.getCurrentTime(); } catch (e) {}
    
    const s = window.getSocket();
    
    if (state === YT.PlayerState.PLAYING) {
        window.isPlaying = true;
        if (window.playPauseBtn) window.playPauseBtn.textContent = '⏸️';
        
        if (isLeader || !leaderId) {
            s?.emit('video-action', { roomId: window.roomId, type: 'play', userId: window.userId, currentTime });
        }
    } else if (state === YT.PlayerState.PAUSED) {
        window.isPlaying = false;
        if (window.playPauseBtn) window.playPauseBtn.textContent = '▶️';
        
        if (isLeader || !leaderId) {
            s?.emit('video-action', { roomId: window.roomId, type: 'pause', userId: window.userId, currentTime });
        }
    }
    
    if (state === YT.PlayerState.PLAYING || state === YT.PlayerState.PAUSED || state === YT.PlayerState.BUFFERING) {
        updateProgressDisplay();
    }
}

function updateProgressDisplay() {
    if (!isPlayerReady) return;
    
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        try {
            const currentTime = youtubePlayer.getCurrentTime();
            const duration = youtubePlayer.getDuration();
            if (duration && currentTime !== undefined && !isNaN(currentTime) && !isNaN(duration)) {
                if (window.progressFill) {
                    window.progressFill.style.width = (currentTime / duration) * 100 + '%';
                }
                if (window.timeDisplay) {
                    window.timeDisplay.textContent = formatTime(currentTime) + ' / ' + formatTime(duration);
                }
            }
        } catch (e) {}
    } else {
        const video = document.getElementById('html5-video');
        if (video && video.duration) {
            if (window.progressFill) {
                window.progressFill.style.width = (video.currentTime / video.duration) * 100 + '%';
            }
            if (window.timeDisplay) {
                window.timeDisplay.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
            }
        }
    }
}

// ========== ЗАГРУЗКА Twitch ==========
function loadTwitchVideo(url) {
    console.log('loadTwitchVideo вызван:', url);
    window.currentVideoType = 'twitch';
    const channel = extractTwitchChannel(url) || '';
    
    const container = document.createElement('div');
    container.id = 'twitch-player';
    container.style.cssText = 'width:100%;height:100%;background:#000';
    if (window.playerDiv) {
        window.playerDiv.appendChild(container);
    }
    
    if (window.videoTypeBadge) window.videoTypeBadge.innerHTML = '📺 Twitch (управление ограничено)';
    if (window.videoControls) window.videoControls.style.display = 'none';
    
    const iframe = document.createElement('iframe');
    iframe.src = `https://player.twitch.tv/?channel=${channel}&parent=${window.location.hostname}&autoplay=true`;
    iframe.style.cssText = 'width:100%;height:100%;border:0';
    iframe.allow = 'autoplay; fullscreen';
    iframe.allowFullscreen = true;
    
    container.appendChild(iframe);
    isPlayerReady = true;
    
    if (typeof window.addSystemMessage === 'function') {
        window.addSystemMessage('⚠️ Twitch не поддерживает синхронизацию управления');
    }
    if (window.log) window.log('✅ Twitch плеер загружен', 'success');
}

function extractTwitchChannel(url) {
    const match = url.match(/twitch\.tv\/([a-zA-Z0-9_]+)/);
    return match ? match[1] : null;
}

// ========== ЗАГРУЗКА ПРЯМОГО ВИДЕО ==========
window.loadDirectVideo = function(url) {
    console.log('loadDirectVideo вызвана с URL:', url);
    window.currentVideoType = 'direct';
    
    if (window.playerDiv) {
        window.playerDiv.innerHTML = '';
    }
    
    const video = document.createElement('video');
    video.src = url;
    video.controls = false;
    video.id = 'html5-video';
    video.style.cssText = 'width:100%;height:100%;object-fit:contain';
    window.playerDiv.appendChild(video);
    
    video.addEventListener('loadedmetadata', () => { 
        isPlayerReady = true;
        console.log('Видео загружено, длительность:', video.duration);
        if (window.timeDisplay) {
            window.timeDisplay.textContent = formatTime(0) + ' / ' + formatTime(video.duration);
        }
    });
    
    video.addEventListener('error', (e) => {
        console.error('Ошибка видео:', video.error);
        if (window.log) window.log('❌ Ошибка видео: ' + (video.error?.message || 'неизвестная ошибка'), 'error');
    });
    
    video.addEventListener('canplay', () => {
        console.log('Видео готово к воспроизведению');
    });
    
    if (window.videoTypeBadge) window.videoTypeBadge.innerHTML = '📺 Видеофайл';
    if (window.videoControls) window.videoControls.style.display = 'flex';
    
    setupVideoListeners(video);
    
    video.play().catch(err => {
        console.log('Автовоспроизведение заблокировано:', err);
        if (window.log) window.log('⚠️ Автовоспроизведение заблокировано браузером', 'warning');
    });
};

function setupVideoListeners(video) {
    const s = window.getSocket();
    
    video.addEventListener('play', () => {
        if (syncLock) return;
        console.log('Видео воспроизводится');
        window.isPlaying = true;
        if (window.playPauseBtn) window.playPauseBtn.textContent = '⏸️';
        
        if (isLeader || !leaderId) {
            s?.emit('video-action', { roomId: window.roomId, type: 'play', userId: window.userId, currentTime: video.currentTime });
        }
    });
    
    video.addEventListener('pause', () => {
        if (syncLock) return;
        console.log('Видео на паузе');
        window.isPlaying = false;
        if (window.playPauseBtn) window.playPauseBtn.textContent = '▶️';
        
        if (isLeader || !leaderId) {
            s?.emit('video-action', { roomId: window.roomId, type: 'pause', userId: window.userId, currentTime: video.currentTime });
        }
    });
    
    video.addEventListener('seeked', () => {
        if (syncLock) return;
        console.log('Перемотка на', video.currentTime);
        
        if (isLeader || !leaderId) {
            s?.emit('video-action', { roomId: window.roomId, type: 'seek', currentTime: video.currentTime, userId: window.userId });
        }
    });
    
    video.addEventListener('timeupdate', () => {
        if (video.duration && !syncLock) {
            if (window.progressFill) {
                window.progressFill.style.width = (video.currentTime / video.duration) * 100 + '%';
            }
            if (window.timeDisplay) {
                window.timeDisplay.textContent = formatTime(video.currentTime) + ' / ' + formatTime(video.duration);
            }
        }
    });
}

// ========== ОСНОВНАЯ ФУНКЦИЯ ЗАГРУЗКИ ==========
window.loadVideo = (skipSocket = false) => {
    console.log('loadVideo вызван, skipSocket:', skipSocket);
    
    const urlInput = window.videoUrlInput;
    if (!urlInput) {
        console.error('videoUrlInput не найден');
        return;
    }
    
    const url = urlInput.value.trim();
    if (!url) {
        if (window.log) window.log('⚠️ URL не указан', 'warning');
        return;
    }
    
    console.log('Загружаем видео по URL:', url);
    
    if (url === window.currentVideoUrl && !skipSocket) return;
    
    const now = Date.now();
    if (now - lastVideoLoadTime < MIN_LOAD_INTERVAL) return;
    lastVideoLoadTime = now;
    window.currentVideoUrl = url;
    
    cleanupPlayer();
    
    // Определяем тип видео и загружаем соответствующий плеер
    if (url.includes('rutube.ru')) {
        loadRutubeVideo(url);
    } else if (url.includes('vkvideo.ru') || url.includes('vk.com/video')) {
        loadVKVideo(url);
    } else if (url.includes('youtube.com') || url.includes('youtu.be')) {
        loadYouTubeVideo(url);
    } else if (url.includes('twitch.tv')) {
        loadTwitchVideo(url);
    } else {
        window.loadDirectVideo(url);
    }
    
    const s = window.getSocket();
    if (!skipSocket && s?.connected) {
        s.emit('video-change', { roomId: window.roomId, url, type: window.currentVideoType, userId: window.userId });
        if (typeof window.addSystemMessage === 'function') {
            window.addSystemMessage(`📺 ${window.userName} изменил видео`);
        }
    }
};

// ========== УПРАВЛЕНИЕ ВОСПРОИЗВЕДЕНИЕМ ==========
window.togglePlay = () => {
    console.log('togglePlay вызван');
    
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        try {
            const state = youtubePlayer.getPlayerState();
            if (state === YT.PlayerState.PLAYING) {
                youtubePlayer.pauseVideo();
            } else {
                youtubePlayer.playVideo();
            }
        } catch (e) {
            if (window.log) window.log('Ошибка togglePlay: ' + e.message, 'error');
        }
    } else if (window.currentVideoType === 'rutube' && rutubePlayer && rutubePlayer.api) {
        if (window.isPlaying) {
            rutubePlayer.pause();
        } else {
            rutubePlayer.play();
        }
    } else {
        const video = document.getElementById('html5-video');
        if (video) {
            if (video.paused) {
                video.play().catch(err => {
                    if (window.log) window.log('Ошибка воспроизведения: ' + err.message, 'error');
                });
            } else {
                video.pause();
            }
        } else {
            console.log('html5-video не найден');
        }
    }
};

window.seekTo = (e) => {
    const s = window.getSocket();
    
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        const rect = e.currentTarget.getBoundingClientRect();
        const duration = youtubePlayer.getDuration();
        if (duration && duration > 0) {
            const pos = (e.clientX - rect.left) / rect.width;
            const seekTime = Math.max(0, Math.min(pos * duration, duration));
            youtubePlayer.seekTo(seekTime, true);
            
            if (isLeader || !leaderId) {
                s?.emit('video-action', { 
                    roomId: window.roomId, 
                    type: 'seek', 
                    currentTime: seekTime,
                    userId: window.userId 
                });
            }
        }
    } else {
        const video = document.getElementById('html5-video');
        if (!video?.duration) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const seekTime = ((e.clientX - rect.left) / rect.width) * video.duration;
        video.currentTime = Math.max(0, Math.min(seekTime, video.duration));
    }
};

// ========== ФУНКЦИИ СИНХРОНИЗАЦИИ ==========
function measureLatencyToLeader() {
    if (!isLeader && leaderId) {
        const start = Date.now();
        const socket = window.getSocket();
        if (socket && socket.connected) {
            socket.emit('ping-leader', { leaderId, timestamp: start });
        }
    }
}

window.handleLeaderPong = function(originalTimestamp) {
    const latency = (Date.now() - originalTimestamp) / 2;
    pingHistory.push(latency);
    
    if (pingHistory.length > 10) pingHistory.shift();
    
    const avgLatency = pingHistory.reduce((a, b) => a + b, 0) / pingHistory.length;
    dynamicSyncThreshold = Math.min(1.0, Math.max(0.2, avgLatency * 1.5 + 0.1));
    
    if (window.log) {
        window.log(`📊 Задержка до лидера: ${latency.toFixed(0)}ms, порог: ${(dynamicSyncThreshold * 1000).toFixed(0)}ms`, 'info');
    }
};

function sendLeaderState() {
    if (!isLeader) return;
    
    let currentTime = 0;
    let isPlayingNow = false;
    
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        try {
            currentTime = youtubePlayer.getCurrentTime();
            isPlayingNow = youtubePlayer.getPlayerState() === 1;
        } catch (e) {}
    } else {
        const video = document.getElementById('html5-video');
        if (video) {
            currentTime = video.currentTime;
            isPlayingNow = !video.paused;
        }
    }
    
    if (currentTime > 86400 || isNaN(currentTime)) return;
    
    const socket = window.getSocket();
    if (socket && socket.connected) {
        socket.emit('leader-state', {
            roomId: window.roomId,
            currentTime: currentTime,
            isPlaying: isPlayingNow,
            timestamp: Date.now()
        });
    }
}

function syncYouTubeTime(targetTime, shouldSeek = true, forceSync = false) {
    if (!youtubePlayer || !isPlayerReady) {
        pendingSyncTime = targetTime;
        return;
    }
    
    if (!shouldSeek && !forceSync) return;
    
    try {
        const currentTime = youtubePlayer.getCurrentTime();
        
        if (currentTime === undefined || targetTime === undefined) return;
        if (isNaN(currentTime) || isNaN(targetTime)) return;
        if (currentTime > 86400 || targetTime > 86400) return;
        
        const threshold = forceSync ? 0.1 : dynamicSyncThreshold;
        const timeDiff = Math.abs(currentTime - targetTime);
        
        if (timeDiff > threshold) {
            if (window.log) window.log(`🔄 Синхронизация: ${currentTime.toFixed(2)}s -> ${targetTime.toFixed(2)}s (отклонение: ${(timeDiff * 1000).toFixed(0)}ms)`, 'info');
            
            syncLock = true;
            youtubePlayer.seekTo(targetTime, true);
            syncCorrectionCount++;
            
            syncDebugInfo.push({
                time: Date.now(),
                from: currentTime,
                to: targetTime,
                diff: timeDiff
            });
            if (syncDebugInfo.length > 20) syncDebugInfo.shift();
            
            setTimeout(() => {
                syncLock = false;
            }, 500);
        }
    } catch (error) {
        if (window.log) window.log('❌ Ошибка синхронизации: ' + error.message, 'error');
        syncLock = false;
    }
}

function handleVideoAction(data) {
    if (data.userId === window.userId || syncLock) return;
    if (leaderId && data.userId !== leaderId) return;
    
    if (window.log) window.log(`📥 Действие от ${data.userId}: ${data.type}`, 'info');
    
    if (window.currentVideoType === 'youtube') {
        if (!youtubePlayer || !isPlayerReady) {
            if (data.type === 'seek') pendingSyncTime = data.currentTime;
            if (data.type === 'play') pendingPlayState = true;
            if (data.type === 'pause') pendingPlayState = false;
            return;
        }
        
        if (data.type === 'play') {
            try {
                const state = youtubePlayer.getPlayerState();
                if (state !== YT.PlayerState.PLAYING) {
                    syncLock = true;
                    youtubePlayer.playVideo();
                    setTimeout(() => syncLock = false, 300);
                }
            } catch (e) {}
        } else if (data.type === 'pause') {
            try {
                const state = youtubePlayer.getPlayerState();
                if (state === YT.PlayerState.PLAYING) {
                    syncLock = true;
                    youtubePlayer.pauseVideo();
                    setTimeout(() => syncLock = false, 300);
                }
            } catch (e) {}
        } else if (data.type === 'seek' && data.currentTime !== undefined) {
            syncYouTubeTime(data.currentTime, true, false);
        }
    } else if (window.currentVideoType !== 'twitch' && window.currentVideoType !== 'rutube' && window.currentVideoType !== 'vkvideo') {
        const video = document.getElementById('html5-video');
        if (!video) return;
        
        if (data.type === 'play' && video.paused) {
            syncLock = true;
            video.play().then(() => setTimeout(() => syncLock = false, 300)).catch(() => syncLock = false);
        } else if (data.type === 'pause' && !video.paused) {
            syncLock = true;
            video.pause();
            setTimeout(() => syncLock = false, 300);
        } else if (data.type === 'seek' && data.currentTime !== undefined) {
            const timeDiff = Math.abs(video.currentTime - data.currentTime);
            if (timeDiff > dynamicSyncThreshold) {
                syncLock = true;
                video.currentTime = data.currentTime;
                setTimeout(() => syncLock = false, 300);
            }
        }
    }
}

function handleLeaderState(data) {
    if (isLeader) return;
    if (!isPlayerReady) {
        window.pendingVideoState = data;
        return;
    }
    
    const now = Date.now();
    const networkDelay = now - (data.timestamp || now);
    const adjustedTime = data.currentTime + (networkDelay / 1000);
    
    if (window.log && networkDelay > 100) {
        window.log(`📡 Сетевая задержка: ${networkDelay}ms, скорректированное время: ${adjustedTime.toFixed(2)}s`, 'info');
    }
    
    applyForceSync({
        currentTime: adjustedTime,
        isPlaying: data.isPlaying
    });
}

function applyForceSync(data) {
    const attempt = () => {
        if (!isPlayerReady) { 
            setTimeout(attempt, 500); 
            return; 
        }
        
        if (window.currentVideoType === 'youtube' && youtubePlayer) {
            if (data.currentTime !== undefined && data.currentTime < 86400 && data.currentTime >= 0) {
                const currentTime = youtubePlayer.getCurrentTime();
                const timeDiff = Math.abs(currentTime - data.currentTime);
                
                if (timeDiff > dynamicSyncThreshold) {
                    if (window.log) window.log(`🔄 Принудительная синхронизация: ${currentTime.toFixed(2)}s -> ${data.currentTime.toFixed(2)}s (отклонение: ${(timeDiff * 1000).toFixed(0)}ms)`, 'info');
                    syncLock = true;
                    youtubePlayer.seekTo(data.currentTime, true);
                    setTimeout(() => {
                        try {
                            if (data.isPlaying) {
                                youtubePlayer.playVideo();
                            } else {
                                youtubePlayer.pauseVideo();
                            }
                        } catch (e) {}
                        syncLock = false;
                    }, 500);
                    localCorrections++;
                }
            }
        } else if (window.currentVideoType !== 'youtube' && window.currentVideoType !== 'twitch') {
            const video = document.getElementById('html5-video');
            if (video && data.currentTime !== undefined && data.currentTime >= 0) {
                const timeDiff = Math.abs(video.currentTime - data.currentTime);
                if (timeDiff > dynamicSyncThreshold) {
                    video.currentTime = data.currentTime;
                    if (data.isPlaying) {
                        video.play().catch(() => {});
                    } else {
                        video.pause();
                    }
                }
            }
        }
    };
    attempt();
}

// ========== МАРКЕРЫ ==========
window.addMatchMarker = function(type, description) {
    let currentTime = 0;
    
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        currentTime = youtubePlayer.getCurrentTime();
    } else {
        const video = document.getElementById('html5-video');
        if (video) currentTime = video.currentTime;
    }
    
    const marker = {
        id: Date.now(),
        type: type,
        time: currentTime,
        description: description,
        addedBy: window.userName,
        timestamp: Date.now()
    };
    
    matchMarkers.push(marker);
    
    const socket = window.getSocket();
    if (socket) {
        socket.emit('match-marker', {
            roomId: window.roomId,
            marker: marker
        });
    }
    
    renderMarkersOnTimeline();
    
    if (typeof window.addSystemMessage === 'function') {
        const typeEmoji = {
            goal: '⚽ ГОЛ!!!',
            dangerous: '⚠️ Опасный момент!',
            foul: '🟨 Фол',
            substitution: '🔄 Замена',
            card: '🟥 Карточка'
        };
        window.addSystemMessage(`${typeEmoji[type] || '📍'} ${description} (${formatTime(currentTime)}) от ${window.userName}`);
    }
    
    if (window.log) window.log(`📍 Добавлен маркер: ${type} at ${currentTime.toFixed(2)}s`, 'success');
};

function renderMarkersOnTimeline() {
    const progressBarDiv = document.getElementById('progressBar');
    if (!progressBarDiv) return;
    
    const oldMarkers = progressBarDiv.querySelectorAll('.timeline-marker');
    oldMarkers.forEach(m => m.remove());
    
    const duration = getVideoDuration();
    if (!duration || duration <= 0) return;
    
    matchMarkers.forEach(marker => {
        const markerDiv = document.createElement('div');
        markerDiv.className = 'timeline-marker';
        markerDiv.style.cssText = `
            position: absolute;
            left: ${(marker.time / duration) * 100}%;
            width: 4px;
            height: 20px;
            background: ${markerColors[marker.type] || '#ffffff'};
            top: -8px;
            border-radius: 2px;
            cursor: pointer;
            z-index: 10;
            transition: transform 0.2s;
        `;
        markerDiv.title = `${marker.description} (${formatTime(marker.time)}) - ${marker.addedBy}`;
        markerDiv.onclick = (e) => {
            e.stopPropagation();
            seekToMarker(marker.time);
        };
        markerDiv.onmouseenter = () => { markerDiv.style.transform = 'scaleY(2)'; };
        markerDiv.onmouseleave = () => { markerDiv.style.transform = 'scaleY(1)'; };
        
        progressBarDiv.appendChild(markerDiv);
    });
}

function getVideoDuration() {
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        return youtubePlayer.getDuration();
    } else {
        const video = document.getElementById('html5-video');
        return video?.duration || 0;
    }
}

function seekToMarker(time) {
    if (window.currentVideoType === 'youtube' && youtubePlayer) {
        youtubePlayer.seekTo(time, true);
        if (typeof window.addSystemMessage === 'function') {
            window.addSystemMessage(`🎯 Перемотка к маркеру на ${formatTime(time)}`);
        }
    } else {
        const video = document.getElementById('html5-video');
        if (video) {
            video.currentTime = time;
        }
    }
}

window.getMatchMarkers = () => matchMarkers;
window.getSyncStats = () => ({
    corrections: syncCorrectionCount,
    localCorrections: localCorrections,
    currentThreshold: dynamicSyncThreshold,
    pingHistory: pingHistory,
    recentSyncs: syncDebugInfo.slice(-5),
    isLeader: isLeader,
    leaderId: leaderId
});

window.showMarkersPanel = function() {
    const panel = document.createElement('div');
    panel.id = 'markersPanel';
    panel.className = 'markers-panel';
    
    panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; margin-bottom: 10px;">
            <strong style="color: #e50914;">📍 Маркеры момента</strong>
            <button onclick="this.parentElement.parentElement.remove()" style="background: none; border: none; color: white; cursor: pointer;">✕</button>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 15px;">
            <button class="marker-btn goal" onclick="window.addMatchMarker('goal', 'ГОЛ!!!')">⚽ ГОЛ</button>
            <button class="marker-btn dangerous" onclick="window.addMatchMarker('dangerous', 'Опасный момент')">⚠️ Опасный момент</button>
            <button class="marker-btn foul" onclick="window.addMatchMarker('foul', 'Фол')">🟨 Фол</button>
            <button class="marker-btn card" onclick="window.addMatchMarker('card', 'Карточка')">🟥 Карточка</button>
            <button class="marker-btn substitution" onclick="window.addMatchMarker('substitution', 'Замена')">🔄 Замена</button>
        </div>
        <div id="markersList" style="max-height: 200px; overflow-y: auto;">
            ${matchMarkers.slice().reverse().map(m => `
                <div class="marker-item" onclick="window.seekToMarker(${m.time})">
                    <span style="color: ${markerColors[m.type]}">${m.type === 'goal' ? '⚽' : m.type === 'dangerous' ? '⚠️' : m.type === 'foul' ? '🟨' : m.type === 'card' ? '🟥' : '🔄'}</span>
                    <strong>${formatTime(m.time)}</strong> - ${escapeHtml(m.description)}<br>
                    <small style="color:#666">${escapeHtml(m.addedBy)}</small>
                </div>
            `).join('')}
            ${matchMarkers.length === 0 ? '<div style="color:#666; text-align:center;">Нет маркеров. Добавьте первый!</div>' : ''}
        </div>
    `;
    
    const playerWrapper = document.querySelector('.player-wrapper');
    if (playerWrapper) playerWrapper.appendChild(panel);
};

window.setLeaderId = function(id) {
    leaderId = id;
    isLeader = (id === window.userId);
    
    if (window.log) {
        if (isLeader) {
            window.log('👑 Вы стали лидером комнаты! Управление видео будет синхронизироваться с вами.', 'success');
            if (typeof window.addSystemMessage === 'function') {
                window.addSystemMessage('👑 Вы лидер комнаты! Ваши действия синхронизируются со всеми.');
            }
        } else {
            window.log(`👤 Лидер комнаты: ${id}`, 'info');
        }
    }
};

// Экспорт функций
window.cleanupPlayer = cleanupPlayer;
window.handleVideoAction = handleVideoAction;
window.handleLeaderState = handleLeaderState;
window.applyForceSync = applyForceSync;
window.syncYouTubeTime = syncYouTubeTime;
window.updateProgressDisplay = updateProgressDisplay;
window.renderMarkersOnTimeline = renderMarkersOnTimeline;
window.seekToMarker = seekToMarker;
window.formatTime = formatTime;

console.log('✅ room-player.js загружен (с поддержкой RuTube и VK Video)');
if (window.log) window.log('✅ room-player.js загружен с поддержкой RuTube, VK Video, Матч ТВ', 'success');