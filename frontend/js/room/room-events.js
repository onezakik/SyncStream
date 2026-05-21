// ========== ОБРАБОТЧИКИ СОБЫТИЙ СОКЕТА ==========

function setupSocketEvents(roomId, userId, userName) {
    return {
        onConnect: () => {
            if (window.connectionStatus) {
                window.connectionStatus.classList.add('connected');
            }
            if (typeof window.addSystemMessage === 'function') {
                window.addSystemMessage('✅ Подключено к серверу');
            }
            window.log?.('Сокет подключен', 'success');
        },
        
        onRoomUsers: (users) => {
            if (typeof window.updateUsersList === 'function') {
                window.updateUsersList(users);
            }
            
            users.forEach(user => {
                if (user.id !== userId && window.peerConnections && !window.peerConnections.has(user.id)) {
                    setTimeout(() => {
                        if (typeof window.createAndSendOffer === 'function') {
                            window.createAndSendOffer(user.id);
                        }
                    }, Math.random() * 1000);
                }
            });
        },
        
        onUserJoined: (data) => {
            if (typeof window.updateUsersList === 'function') {
                window.updateUsersList(data.users);
            }
            if (typeof window.addSystemMessage === 'function') {
                window.addSystemMessage(`⚽ ${data.user.name} присоединился`);
            }
            
            if (data.user.id !== userId) {
                setTimeout(() => {
                    if (typeof window.createAndSendOffer === 'function') {
                        window.createAndSendOffer(data.user.id);
                    }
                }, 500);
            }
        },
        
        onUserLeft: (data) => {
            if (typeof window.updateUsersList === 'function') {
                window.updateUsersList(data.users);
            }
            if (typeof window.addSystemMessage === 'function') {
                window.addSystemMessage(`👋 ${data.userName} покинул комнату`);
            }
            
            if (window.peerConnections) {
                const pc = window.peerConnections.get(data.userId);
                if (pc) {
                    pc.close();
                    window.peerConnections.delete(data.userId);
                }
            }
            
            if (window.pendingOffers) {
                window.pendingOffers.delete(data.userId);
            }
            
            if (typeof window.removeRemoteUser === 'function') {
                window.removeRemoteUser(data.userId);
            }
        },
        
        onUserUpdated: (data) => {
            if (typeof window.updateUsersList === 'function') {
                window.updateUsersList(data.users);
            }
        },
        
        onChatMessage: (data) => {
            if (typeof window.addChatMessage === 'function') {
                window.addChatMessage(data);
            }
        },
        
        onVideoAction: (data) => {
            window.log?.(`📥 Действие от ${data.userId}: ${data.type}`, 'info');
            if (typeof window.handleVideoAction === 'function') {
                window.handleVideoAction(data);
            }
        },
        
        onVideoChanged: (data) => {
            if (data.changedBy !== userId) {
                if (window.videoUrlInput) {
                    window.videoUrlInput.value = data.url;
                }
                window.currentVideoUrl = data.url;
                setTimeout(() => {
                    if (typeof window.loadVideo === 'function') {
                        window.loadVideo(true);
                    }
                }, 500);
                if (typeof window.addSystemMessage === 'function') {
                    window.addSystemMessage(`📺 Видео изменено`);
                }
            }
        },
        
        onVideoState: (data) => {
            window.log?.(`📥 Video state received: ${JSON.stringify(data)}`, 'info');
            
            // Применяем состояние если плеер готов
            if (window.isPlayerReady && typeof window.applyForceSync === 'function') {
                window.applyForceSync(data);
            } else {
                // Сохраняем для применения после загрузки
                window.pendingVideoState = data;
                window.log?.('⏳ Состояние сохранено для применения после загрузки', 'info');
            }
        },
        
        onRequestSyncState: (data) => {
            if (window.isPlayerReady && window.isPlayerReady()) {
                let currentTime = 0;
                let isPlayingNow = false;
                
                if (window.getCurrentVideoType && window.getCurrentVideoType() === 'youtube' && window.getYoutubePlayer && window.getYoutubePlayer()) {
                    try {
                        currentTime = window.getYoutubePlayer().getCurrentTime();
                        isPlayingNow = window.getYoutubePlayer().getPlayerState() === 1;
                    } catch (e) {
                        window.log?.('Ошибка получения состояния YouTube: ' + e.message, 'warning');
                    }
                } else {
                    const v = document.getElementById('html5-video');
                    if (v) {
                        currentTime = v.currentTime;
                        isPlayingNow = !v.paused;
                    }
                }
                
                // Проверяем валидность времени
                if (currentTime > 86400 || isNaN(currentTime)) {
                    currentTime = 0;
                }
                
                const socket = window.getSocket?.();
                if (socket) {
                    socket.emit('sync-state-response', {
                        targetUserId: data.targetUserId,
                        currentTime: currentTime,
                        isPlaying: isPlayingNow,
                        videoType: window.getCurrentVideoType?.()
                    });
                    window.log?.(`📤 Отправлено состояние: ${currentTime.toFixed(1)}s, играет: ${isPlayingNow}`, 'success');
                }
            }
        },
        
        onForceSync: (data) => {
            window.log?.(`📥 Принудительная синхронизация: ${JSON.stringify(data)}`, 'info');
            
            if (typeof window.applyForceSync === 'function') {
                window.applyForceSync(data);
            } else if (window.isPlayerReady && window.isPlayerReady()) {
                // Fallback если applyForceSync не определена
                const attempt = () => {
                    if (window.getCurrentVideoType && window.getCurrentVideoType() === 'youtube') {
                        const ytPlayer = window.getYoutubePlayer?.();
                        if (ytPlayer && data.currentTime !== undefined && data.currentTime < 86400) {
                            window.log?.(`🔄 Синхронизация на ${data.currentTime.toFixed(1)}s`, 'info');
                            if (window.setSyncLock) window.setSyncLock(true);
                            ytPlayer.seekTo(data.currentTime, true);
                            setTimeout(() => {
                                if (data.isPlaying) {
                                    ytPlayer.playVideo();
                                } else {
                                    ytPlayer.pauseVideo();
                                }
                                if (window.setSyncLock) window.setSyncLock(false);
                            }, 500);
                        }
                    } else {
                        const video = document.getElementById('html5-video');
                        if (video && data.currentTime !== undefined) {
                            video.currentTime = data.currentTime;
                            data.isPlaying ? video.play().catch(() => {}) : video.pause();
                        }
                    }
                };
                attempt();
            } else {
                // Сохраняем для применения после загрузки
                window.pendingVideoState = data;
                window.log?.('⏳ Синхронизация отложена до готовности плеера', 'info');
            }
        },
        
        onDisconnect: (reason) => {
            if (window.connectionStatus) {
                window.connectionStatus.classList.remove('connected');
            }
            if (typeof window.addSystemMessage === 'function') {
                window.addSystemMessage(`⚠️ Отключено от сервера: ${reason}`);
            }
            window.log?.(`Сокет отключен: ${reason}`, 'warning');
        },
        
        onWebRTCOffer: async (data) => {
            window.log?.(`📥 Получен offer от ${data.userId}`, 'info');
            
            try {
                let pc;
                if (typeof window.createPeerConnection === 'function') {
                    pc = await window.createPeerConnection(data.userId);
                }
                
                if (!pc) {
                    window.log?.('❌ Не удалось создать PeerConnection', 'error');
                    return;
                }
                
                await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                
                const socket = window.getSocket?.();
                if (socket) {
                    socket.emit('webrtc-answer', {
                        targetUserId: data.userId,
                        answer,
                        userId,
                        roomId
                    });
                    window.log?.(`📤 Answer отправлен для ${data.userId}`, 'success');
                }
            } catch (err) {
                window.log?.(`❌ Ошибка обработки offer: ${err.message}`, 'error');
            }
        },
        
        onWebRTCAnswer: async (data) => {
            window.log?.(`📥 Получен answer от ${data.userId}`, 'info');
            
            if (window.peerConnections) {
                const pc = window.peerConnections.get(data.userId);
                if (pc) {
                    try {
                        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
                        window.log?.(`✅ Answer установлен для ${data.userId}`, 'success');
                    } catch (err) {
                        window.log?.(`❌ Ошибка установки answer: ${err.message}`, 'error');
                    }
                }
            }
        },
        
        onWebRTCIce: async (data) => {
            if (window.peerConnections) {
                const pc = window.peerConnections.get(data.userId);
                if (pc) {
                    try {
                        await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
                        window.log?.(`🧊 ICE кандидат добавлен для ${data.userId}`, 'info');
                    } catch (err) {
                        window.log?.(`❌ Ошибка добавления ICE: ${err.message}`, 'error');
                    }
                }
            }
        }
    };
}

// Экспорт в глобальную область
if (typeof window !== 'undefined') {
    window.setupSocketEvents = setupSocketEvents;
}

// Для Node.js окружения
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { setupSocketEvents };
}