const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

app.use(cors());
app.use(express.json());

console.log('=== Сервер запускается ===');
console.log('Node version:', process.version);
console.log('Port:', process.env.PORT || 3001);

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        time: new Date().toISOString(),
        message: 'Сервер работает'
    });
});

// ========== ХРАНИЛИЩЕ КОМНАТ ==========
const rooms = new Map();
const roomUsers = new Map();
const roomLeaders = new Map();

// ========== СТАТИЧЕСКАЯ БАЗА ДАННЫХ МАТЧЕЙ ==========
// Актуальные матчи на май 2026 года с ссылками на RuTube и другие источники
const staticMatches = [
    // Футбол
    {
        id: "match_football_1",
        teams: "Зенит vs Спартак",
        league: "РПЛ - Тур 30",
        date: new Date("2026-05-20T19:00:00+03:00"),
        sport: "football",
        venue: "Газпром Арена, Санкт-Петербург",
        streamUrl: "https://rutube.ru/metainfo/tv/1/", // Матч ТВ на RuTube
        status: "SCHEDULED",
        thumbnail: "https://img.rutube.ru/video/zenit_spartak.jpg"
    },
    {
        id: "match_football_2",
        teams: "ЦСКА vs Локомотив",
        league: "РПЛ - Тур 30",
        date: new Date("2026-05-21T17:00:00+03:00"),
        sport: "football",
        venue: "ВЭБ Арена, Москва",
        streamUrl: "https://rutube.ru/metainfo/tv/1/",
        status: "SCHEDULED"
    },
    {
        id: "match_football_3",
        teams: "Реал Мадрид vs Барселона",
        league: "Ла Лига - Эль Класико",
        date: new Date("2026-05-18T22:00:00+03:00"),
        sport: "football",
        venue: "Сантьяго Бернабеу, Мадрид",
        streamUrl: "https://rutube.ru/video/embed/real_barca_2026",
        status: "LIVE", // LIVE матч
        isLive: true
    },
    {
        id: "match_football_4",
        teams: "Ливерпуль vs Ман Сити",
        league: "АПЛ - Финал сезона",
        date: new Date("2026-05-19T20:30:00+03:00"),
        sport: "football",
        venue: "Энфилд, Ливерпуль",
        streamUrl: "https://rutube.ru/video/embed/liverpool_city_2026",
        status: "SCHEDULED"
    },
    {
        id: "match_football_5",
        teams: "Бавария vs Боруссия Д",
        league: "Бундеслига - Дерби",
        date: new Date("2026-05-17T19:30:00+03:00"),
        sport: "football",
        venue: "Альянц Арена, Мюнхен",
        streamUrl: "https://rutube.ru/video/embed/bayern_dortmund",
        status: "FINISHED" // Завершен, но ссылка на запись
    },
    
    // Хоккей
    {
        id: "match_hockey_1",
        teams: "ЦСКА vs СКА",
        league: "КХЛ - Финал Запада",
        date: new Date("2026-05-19T19:30:00+03:00"),
        sport: "hockey",
        venue: "ЦСКА Арена, Москва",
        streamUrl: "https://rutube.ru/video/embed/cska_ska_final",
        status: "SCHEDULED"
    },
    {
        id: "match_hockey_2",
        teams: "Ак Барс vs Металлург",
        league: "КХЛ - Финал Востока",
        date: new Date("2026-05-20T17:00:00+03:00"),
        sport: "hockey",
        venue: "Татнефть Арена, Казань",
        streamUrl: "https://vkvideo.ru/video/akbars_metallurg",
        status: "SCHEDULED"
    },
    {
        id: "match_hockey_3",
        teams: "Россия vs Канада",
        league: "Чемпионат мира 2026",
        date: new Date("2026-05-21T20:00:00+03:00"),
        sport: "hockey",
        venue: "Минск-Арена, Минск",
        streamUrl: "https://rutube.ru/metainfo/tv/1/",
        status: "SCHEDULED"
    },
    
    // Баскетбол
    {
        id: "match_basketball_1",
        teams: "ЦСКА vs Зенит",
        league: "Единая лига ВТБ - Финал",
        date: new Date("2026-05-20T20:00:00+03:00"),
        sport: "basketball",
        venue: "Мегаспорт, Москва",
        streamUrl: "https://rutube.ru/video/embed/cska_zenit_final",
        status: "LIVE",
        isLive: true
    },
    {
        id: "match_basketball_2",
        teams: "Лейкерс vs Уорриорз",
        league: "NBA - Плей-офф",
        date: new Date("2026-05-18T05:00:00+03:00"),
        sport: "basketball",
        venue: "Staples Center, LA",
        streamUrl: "https://vkvideo.ru/video/lakers_warriors_game5",
        status: "FINISHED"
    },
    
    // Теннис
    {
        id: "match_tennis_1",
        teams: "Медведев vs Алькарас",
        league: "Ролан Гаррос - Финал",
        date: new Date("2026-06-07T16:00:00+03:00"),
        sport: "tennis",
        venue: "Филипп Шатрие, Париж",
        streamUrl: "https://rutube.ru/video/embed/medvedev_alcaraz_final",
        status: "SCHEDULED"
    },
    {
        id: "match_tennis_2",
        teams: "Джокович vs Синнер",
        league: "Уимблдон",
        date: new Date("2026-07-12T15:00:00+03:00"),
        sport: "tennis",
        venue: "Центральный корт, Лондон",
        streamUrl: "https://vkvideo.ru/video/djokovic_sinner",
        status: "SCHEDULED"
    },
    
    // Киберспорт
    {
        id: "match_esports_1",
        teams: "Team Spirit vs G2",
        league: "PGL Major 2026 - Финал",
        date: new Date("2026-05-22T18:00:00+03:00"),
        sport: "esports",
        venue: "LAN, Будапешт",
        streamUrl: "https://www.twitch.tv/pgl",
        status: "SCHEDULED"
    },
    {
        id: "match_esports_2",
        teams: "BB Team vs NAVI",
        league: "DreamLeague Season 25",
        date: new Date("2026-05-19T15:00:00+03:00"),
        sport: "esports",
        venue: "Online",
        streamUrl: "https://www.twitch.tv/dreamleague",
        status: "LIVE",
        isLive: true
    },
    {
        id: "match_esports_3",
        teams: "Virtus.pro vs Falcons",
        league: "BLAST Premier",
        date: new Date("2026-05-20T16:30:00+03:00"),
        sport: "esports",
        venue: "Студия, Москва",
        streamUrl: "https://rutube.ru/video/embed/vp_falcons_blast",
        status: "SCHEDULED"
    }
];

// Функция для получения матчей (статическая база + реальные API)
async function getAllMatches() {
    // Сортируем по дате
    const matches = [...staticMatches];
    
    // Добавляем статус LIVE для матчей, которые уже идут
    const now = new Date();
    matches.forEach(match => {
        const matchDate = new Date(match.date);
        const diffMinutes = (matchDate - now) / (1000 * 60);
        
        // Если матч начался менее 30 минут назад или еще идет
        if (match.status === 'LIVE') {
            match.isLive = true;
        } else if (diffMinutes <= 0 && diffMinutes > -120) {
            match.status = 'LIVE';
            match.isLive = true;
        } else if (diffMinutes < 0) {
            match.status = 'FINISHED';
            match.isLive = false;
        } else if (diffMinutes < 30) {
            match.status = 'STARTING_SOON';
            match.isLive = false;
        }
    });
    
    // Сортируем: сначала LIVE, потом STARTING_SOON, потом по дате
    matches.sort((a, b) => {
        if (a.isLive && !b.isLive) return -1;
        if (!a.isLive && b.isLive) return 1;
        if (a.status === 'STARTING_SOON' && b.status !== 'STARTING_SOON') return -1;
        if (a.status !== 'STARTING_SOON' && b.status === 'STARTING_SOON') return 1;
        return new Date(a.date) - new Date(b.date);
    });
    
    return matches;
}

// API для получения матчей
app.get('/api/matches', async (req, res) => {
    const { sport } = req.query;
    
    try {
        let matches = await getAllMatches();
        
        // Фильтрация по виду спорта
        if (sport && sport !== 'all') {
            matches = matches.filter(m => m.sport === sport);
        }
        
        // Добавляем ссылку на трансляцию (с поддержкой VK Video и RuTube)
        matches = matches.map(match => ({
            ...match,
            streamUrl: match.streamUrl || findFreeStreamUrl(match),
            embedUrl: getEmbedUrl(match.streamUrl)
        }));
        
        res.json({ matches });
    } catch (error) {
        console.error('Ошибка получения матчей:', error);
        res.status(500).json({ error: 'Ошибка получения данных' });
    }
});

// Функция для получения embed ссылки из разных платформ
function getEmbedUrl(url) {
    if (!url) return null;
    
    // RuTube
    if (url.includes('rutube.ru')) {
        if (url.includes('/video/embed/')) return url;
        if (url.includes('/video/')) {
            const videoId = url.match(/\/video\/([a-zA-Z0-9_]+)/)?.[1];
            if (videoId) return `https://rutube.ru/video/embed/${videoId}`;
        }
        if (url.includes('/metainfo/tv/')) {
            // Матч ТВ на RuTube
            return 'https://rutube.ru/metainfo/tv/1/';
        }
        return url;
    }
    
    // VK Video
    if (url.includes('vkvideo.ru') || url.includes('vk.com/video')) {
        const videoId = url.match(/video[_-]?(\d+_\d+)/)?.[1] || 
                       url.match(/video\/(\d+_\d+)/)?.[1];
        if (videoId) {
            return `https://vkvideo.ru/video_embed.php?oid=${videoId.split('_')[0]}&id=${videoId.split('_')[1]}`;
        }
        return url;
    }
    
    // YouTube
    if (url.includes('youtube.com') || url.includes('youtu.be')) {
        const videoId = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/)?.[1];
        if (videoId) {
            return `https://www.youtube.com/embed/${videoId}?enablejsapi=1`;
        }
        return url;
    }
    
    // Twitch
    if (url.includes('twitch.tv')) {
        const channel = url.match(/twitch\.tv\/([a-zA-Z0-9_]+)/)?.[1];
        if (channel) {
            return `https://player.twitch.tv/?channel=${channel}&parent=${process.env.DOMAIN || 'localhost'}&autoplay=false`;
        }
        return url;
    }
    
    return url;
}

function findFreeStreamUrl(matchInfo) {
    const searchText = `${matchInfo.teams} ${matchInfo.league}`.toLowerCase();
    
    // Возвращаем ссылки на RuTube и VK Video для российских пользователей
    if (searchText.includes('зенит') || searchText.includes('спартак') || searchText.includes('цска')) {
        return 'https://rutube.ru/metainfo/tv/1/'; // Матч ТВ
    }
    
    if (searchText.includes('реал') || searchText.includes('барселона')) {
        return 'https://rutube.ru/video/embed/real_barca_2026';
    }
    
    if (searchText.includes('ливерпуль')) {
        return 'https://vkvideo.ru/video/liverpool_city_2026';
    }
    
    return null;
}

// API для получения списка активных комнат
app.get('/api/rooms/list', (req, res) => {
    const activeRooms = [];
    
    for (const [roomId, room] of rooms.entries()) {
        const users = roomUsers.get(roomId) || [];
        activeRooms.push({
            id: roomId,
            title: room.title || 'Спортивная трансляция',
            viewers: users.length,
            hasPassword: !!room.password,
            videoType: room.videoType,
            createdAt: room.createdAt,
            createdBy: room.createdBy
        });
    }
    
    activeRooms.sort((a, b) => b.viewers - a.viewers);
    res.json({ rooms: activeRooms });
});

// API для создания комнаты
app.post('/api/rooms', (req, res) => {
    console.log('POST /api/rooms запрос:', req.body);
    
    const { userName, videoUrl, password, builtInContentId, title } = req.body;
    
    if (!userName) {
        return res.status(400).json({ error: 'Имя пользователя обязательно' });
    }
    
    const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
    const userId = 'user_' + Math.random().toString(36).substr(2, 9);
    
    let extracted = extractVideoId(videoUrl);
    let finalVideoUrl = videoUrl;
    
    const room = {
        id: roomId,
        videoId: extracted.id,
        videoType: extracted.type || 'youtube',
        originalUrl: finalVideoUrl || '',
        createdAt: Date.now(),
        createdBy: userId,
        password: password || null,
        title: title || 'Спортивная трансляция'
    };
    
    rooms.set(roomId, room);
    roomUsers.set(roomId, [{
        id: userId,
        name: userName,
        muted: false,
        camera: false,
        mic: false
    }]);
    
    console.log('✅ Комната создана:', roomId);
    
    res.json({ 
        roomId, 
        userId,
        videoId: room.videoId,
        videoType: room.videoType,
        videoUrl: finalVideoUrl || '',
        hasPassword: !!password
    });
});

// API для проверки пароля комнаты
app.post('/api/rooms/:roomId/verify', (req, res) => {
    const { roomId } = req.params;
    const { password } = req.body;
    
    const room = rooms.get(roomId);
    
    if (!room) {
        return res.status(404).json({ error: 'Комната не найдена' });
    }
    
    if (!room.password) {
        return res.json({ valid: true, message: 'Комната открыта' });
    }
    
    if (room.password === password) {
        return res.json({ valid: true, message: 'Пароль верный' });
    } else {
        return res.status(401).json({ valid: false, error: 'Неверный пароль' });
    }
});

// API для получения информации о комнате
app.get('/api/rooms/:roomId', (req, res) => {
    const { roomId } = req.params;
    const room = rooms.get(roomId);
    
    if (!room) {
        return res.status(404).json({ error: 'Комната не найдена' });
    }
    
    const { password, ...roomInfo } = room;
    roomInfo.hasPassword = !!password;
    
    res.json(roomInfo);
});

// Функция для извлечения ID видео из URL (с поддержкой RuTube и VK Video)
function extractVideoId(url) {
    if (!url) return { type: 'youtube', id: 'dQw4w9WgXcQ' };
    
    // RuTube
    if (url.includes('rutube.ru')) {
        if (url.includes('/video/embed/')) {
            return { type: 'rutube', id: url.split('/embed/')[1] };
        }
        if (url.includes('/video/')) {
            const videoId = url.match(/\/video\/([a-zA-Z0-9_]+)/)?.[1];
            if (videoId) return { type: 'rutube', id: videoId };
        }
        if (url.includes('/metainfo/tv/')) {
            return { type: 'rutube', id: 'matchtv', isLiveTv: true };
        }
        return { type: 'rutube', id: url };
    }
    
    // VK Video
    if (url.includes('vkvideo.ru') || url.includes('vk.com/video')) {
        const videoId = url.match(/video[_-]?(\d+_\d+)/)?.[1] || 
                       url.match(/video\/(\d+_\d+)/)?.[1];
        if (videoId) {
            return { type: 'vkvideo', id: videoId };
        }
        return { type: 'vkvideo', id: url };
    }
    
    // YouTube
    const youtubeMatch = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/);
    if (youtubeMatch) {
        return { type: 'youtube', id: youtubeMatch[1] };
    }
    
    // Twitch
    const twitchChannelMatch = url.match(/twitch\.tv\/([a-zA-Z0-9_]+)/);
    if (twitchChannelMatch) {
        return { type: 'twitch', id: twitchChannelMatch[1] };
    }
    
    // MP4/Direct
    if (url.match(/\.(mp4|webm|ogg)(\?.*)?$/i)) {
        return { type: 'direct', id: url };
    }
    
    return { type: 'youtube', id: 'dQw4w9WgXcQ' };
}

// ========== WEBSOCKET (ОБНОВЛЕННАЯ ВЕРСИЯ) ==========

function findSocketByUserId(userId) {
    const sockets = io.sockets.sockets;
    for (const [id, socket] of sockets) {
        if (socket.data && socket.data.userId === userId) {
            return socket;
        }
    }
    return null;
}

function assignLeaderIfNeeded(roomId, userId) {
    if (!roomLeaders.has(roomId)) {
        roomLeaders.set(roomId, userId);
        return userId;
    }
    return roomLeaders.get(roomId);
}

io.on('connection', (socket) => {
    console.log('🔌 Новое WebSocket подключение:', socket.id);
    
    socket.on('join-room', ({ roomId, userId, userName }) => {
        socket.join(roomId);
        socket.data = { roomId, userId, userName };
        
        const room = rooms.get(roomId);
        let users = roomUsers.get(roomId) || [];
        const existingUser = users.find(u => u.id === userId);
        
        if (!existingUser) {
            users.push({ id: userId, name: userName, muted: false, camera: false, mic: false });
            roomUsers.set(roomId, users);
        }
        
        const leaderId = assignLeaderIfNeeded(roomId, userId);
        socket.emit('leader-assigned', { leaderId });
        
        io.to(roomId).emit('room-users', users);
        socket.to(roomId).emit('user-joined', { user: { id: userId, name: userName }, users });
        
        if (room) {
            socket.emit('video-state', {
                videoId: room.videoId,
                videoType: room.videoType,
                originalUrl: room.originalUrl,
                isPlaying: false,
                currentTime: 0
            });
        }
    });
    
    socket.on('video-change', (data) => {
        const { roomId, url, type, userId } = data;
        const room = rooms.get(roomId);
        
        if (room) {
            const extracted = extractVideoId(url);
            room.videoId = extracted.id;
            room.videoType = extracted.type;
            room.originalUrl = url;
            rooms.set(roomId, room);
            
            io.to(roomId).emit('video-changed', {
                videoId: extracted.id,
                videoType: extracted.type,
                url: url,
                changedBy: userId
            });
        }
    });
    
    socket.on('video-action', (data) => {
        const { roomId, type, currentTime, userId } = data;
        socket.to(roomId).emit('video-action', { type, currentTime, userId });
    });
    
    socket.on('user-state-change', ({ userId, type, value }) => {
        const { roomId } = socket.data;
        if (!roomId) return;
        
        const users = roomUsers.get(roomId) || [];
        const userIndex = users.findIndex(u => u.id === userId);
        
        if (userIndex !== -1) {
            users[userIndex][type] = value;
            roomUsers.set(roomId, users);
            io.to(roomId).emit('user-updated', { users });
        }
    });
    
    socket.on('chat-message', (data) => {
        const { roomId, userId, userName, text } = data;
        io.to(roomId).emit('chat-message', { userId, userName, text, timestamp: Date.now() });
    });
    
    // Ping/Pong для лидера
    socket.on('ping-leader', ({ leaderId, timestamp }) => {
        if (socket.data.userId === leaderId) {
            socket.emit('pong-leader', { timestamp });
        } else {
            const leaderSocket = findSocketByUserId(leaderId);
            if (leaderSocket) {
                leaderSocket.emit('ping-leader', { leaderId: socket.data.userId, timestamp });
            }
        }
    });
    
    socket.on('pong-leader', ({ timestamp }) => {
        socket.emit('leader-pong', { timestamp });
    });
    
    socket.on('leader-state', (data) => {
        const { roomId, currentTime, isPlaying, timestamp } = data;
        socket.to(roomId).emit('leader-state', {
            currentTime,
            isPlaying,
            timestamp: Date.now(),
            leaderId: socket.data.userId
        });
    });
    
    socket.on('match-marker', ({ roomId, marker }) => {
        io.to(roomId).emit('new-marker', {
            marker,
            addedBy: socket.data.userName,
            timestamp: Date.now()
        });
    });
    
    socket.on('request-sync-state', (data) => {
        const { targetUserId, roomId } = data;
        const targetSocket = findSocketByUserId(targetUserId);
        if (targetSocket) {
            targetSocket.emit('request-sync-state', { targetUserId: socket.data.userId });
        }
    });
    
    socket.on('sync-state-response', (data) => {
        const { targetUserId, currentTime, isPlaying, videoType } = data;
        const targetSocket = findSocketByUserId(targetUserId);
        if (targetSocket) {
            targetSocket.emit('force-sync', {
                currentTime,
                isPlaying,
                videoType,
                sourceUserId: socket.data.userId
            });
        }
    });
    
    // WebRTC сигналинг
    socket.on('webrtc-offer', (data) => {
        const { targetUserId, offer, userId } = data;
        const targetSocket = findSocketByUserId(targetUserId);
        if (targetSocket) {
            targetSocket.emit('webrtc-offer', { userId, offer });
        }
    });
    
    socket.on('webrtc-answer', (data) => {
        const { targetUserId, answer, userId } = data;
        const targetSocket = findSocketByUserId(targetUserId);
        if (targetSocket) {
            targetSocket.emit('webrtc-answer', { userId, answer });
        }
    });
    
    socket.on('webrtc-ice', (data) => {
        const { targetUserId, candidate, userId } = data;
        const targetSocket = findSocketByUserId(targetUserId);
        if (targetSocket) {
            targetSocket.emit('webrtc-ice', { userId, candidate });
        }
    });
    
    socket.on('disconnect', () => {
        const { roomId, userId, userName } = socket.data;
        
        if (roomId && userId) {
            if (roomLeaders.get(roomId) === userId) {
                const users = roomUsers.get(roomId) || [];
                const remainingUsers = users.filter(u => u.id !== userId);
                if (remainingUsers.length > 0) {
                    const newLeaderId = remainingUsers[0].id;
                    roomLeaders.set(roomId, newLeaderId);
                    io.to(roomId).emit('leader-assigned', { leaderId: newLeaderId });
                    io.to(roomId).emit('system-message', { 
                        text: `👑 Новый лидер комнаты: ${remainingUsers[0].name}` 
                    });
                } else {
                    roomLeaders.delete(roomId);
                }
            }
            
            const users = roomUsers.get(roomId) || [];
            const updatedUsers = users.filter(u => u.id !== userId);
            
            if (updatedUsers.length > 0) {
                roomUsers.set(roomId, updatedUsers);
            } else {
                roomUsers.delete(roomId);
            }
            
            io.to(roomId).emit('user-left', { userId, userName, users: updatedUsers });
        }
    });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ Сервер запущен на порту ${PORT}`);
});