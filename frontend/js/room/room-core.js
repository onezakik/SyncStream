// ========== ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ ==========
window.SYNC_THRESHOLD = 1.0;

// Параметры URL и пользователь
const urlParams = new URLSearchParams(window.location.search);
const roomId = urlParams.get('roomId');
const userName = localStorage.getItem('userName') || 'Аноним_' + Math.floor(Math.random() * 1000);
const userId = localStorage.getItem('userId') || 'user_' + Math.random().toString(36).substr(2, 9);

localStorage.setItem('userId', userId);

// DOM элементы
const roomIdDisplay = document.getElementById('roomIdDisplay');
const connectionStatus = document.getElementById('connectionStatus');
const userCount = document.getElementById('userCount');
const tabContent = document.getElementById('tabContent');
const videoTypeBadge = document.getElementById('videoTypeBadge');
const videoControls = document.getElementById('videoControls');
const playPauseBtn = document.getElementById('playPauseBtn');
const progressFill = document.getElementById('progressFill');
const timeDisplay = document.getElementById('timeDisplay');
const progressBar = document.getElementById('progressBar');
const micBtn = document.getElementById('micBtn');
const cameraBtn = document.getElementById('cameraBtn');
const cameraContainer = document.getElementById('cameraContainer');
const localVideo = document.getElementById('localVideo');
const videoUrlInput = document.getElementById('videoUrlInput');
const playerDiv = document.getElementById('player');
const participantsVideos = document.getElementById('participantsVideos');
const urlInputContainer = document.getElementById('urlInputContainer');

// Глобальное состояние
let currentVideoUrl = '';
let currentVideoType = 'youtube';
let isPlaying = false;
let currentUsers = [];
let chatHistory = [];

// Медиа
let localStream = null;
let isMicActive = false;
let isCameraActive = false;

// Сокет - используем уникальное имя
let _socketInstance = null;

// Функция логирования
window.log = function(message, type = 'info') {
    const time = new Date().toLocaleTimeString();
    let emoji = 'ℹ️';
    
    if (type === 'error') { emoji = '❌'; }
    else if (type === 'success') { emoji = '✅'; }
    else if (type === 'warning') { emoji = '⚠️'; }
    
    console.log(`[${type}] ${time}: ${message}`);
    
    const debugLog = document.getElementById('debugLog');
    if (debugLog) {
        debugLog.innerHTML += `<div>[${time}] ${emoji} ${message}</div>`;
        debugLog.scrollTop = debugLog.scrollHeight;
    }
};

// Функции для работы с сокетом
window.getSocket = function() { return _socketInstance; };
window.setSocket = function(s) { 
    _socketInstance = s; 
    window.log('✅ Сокет установлен', 'success');
};

// Инициализация chatHistory
if (!window.chatHistory) {
    window.chatHistory = [];
}

// Экспорт в глобальную область (без конфликтующих имен)
window.roomId = roomId;
window.userId = userId;
window.userName = userName;
window.currentUsers = currentUsers;
window.chatHistory = chatHistory;
window.currentVideoUrl = currentVideoUrl;
window.currentVideoType = currentVideoType;
window.isPlaying = isPlaying;
window.localStream = localStream;
window.isMicActive = isMicActive;
window.isCameraActive = isCameraActive;

// DOM элементы в глобальную область
window.roomIdDisplay = roomIdDisplay;
window.connectionStatus = connectionStatus;
window.userCount = userCount;
window.tabContent = tabContent;
window.videoTypeBadge = videoTypeBadge;
window.videoControls = videoControls;
window.playPauseBtn = playPauseBtn;
window.progressFill = progressFill;
window.timeDisplay = timeDisplay;
window.progressBar = progressBar;
window.micBtn = micBtn;
window.cameraBtn = cameraBtn;
window.cameraContainer = cameraContainer;
window.localVideo = localVideo;
window.videoUrlInput = videoUrlInput;
window.playerDiv = playerDiv;
window.participantsVideos = participantsVideos;
window.urlInputContainer = urlInputContainer;

// Флаги
window.DEBUG = true;
window.isPlayerReady = false;
window.syncLock = false;

console.log('✅ room-core.js загружен');
window.log('📋 roomId: ' + roomId, 'info');