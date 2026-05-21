let selectedContentId = null;

function fillExample(type) {
    const input = document.getElementById('videoUrl');
    switch(type) {
        case 'youtube':
            input.value = 'https://www.youtube.com/watch?v=jfKfPfyJRdk';
            break;
        case 'twitch':
            input.value = 'https://www.twitch.tv/xqc';
            break;
        case 'mp4':
            input.value = 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/1080/Big_Buck_Bunny_1080_10s_1MB.mp4';
            break;
    }
    selectedContentId = null;
}

// Проверка отложенной трансляции из расписания
function checkPendingStream() {
    const pendingUrl = localStorage.getItem('pendingStreamUrl');
    const pendingTitle = localStorage.getItem('pendingStreamTitle');
    
    if (pendingUrl) {
        const videoUrlInput = document.getElementById('videoUrl');
        if (videoUrlInput) {
            videoUrlInput.value = pendingUrl;
            if (pendingTitle) {
                const userNameInput = document.getElementById('userName');
                if (userNameInput && !userNameInput.value) {
                    userNameInput.value = pendingTitle.split(' vs ')[0] + ' болельщик';
                }
            }
        }
        localStorage.removeItem('pendingStreamUrl');
        localStorage.removeItem('pendingStreamTitle');
    }
}

// Функция проверки сервера
async function checkServer() {
    const statusDiv = document.getElementById('serverStatus');
    
    try {
        console.log('🔄 Проверка сервера...');
        
        const ports = [3001, 3000, 5000, 8080];
        
        for (const port of ports) {
            try {
                const response = await fetch(`http://localhost:${port}/api/health`);
                if (response.ok) {
                    const data = await response.json();
                    console.log(`✅ Сервер найден на порту ${port}:`, data);
                    if (statusDiv) {
                        statusDiv.className = 'server-status';
                        statusDiv.innerHTML = `🟢 Сервер работает на порту ${port}`;
                    }
                    return true;
                }
            } catch (e) {
                // Пробуем следующий порт
            }
        }
        
        throw new Error('Сервер не найден');
        
    } catch (error) {
        console.error('❌ Сервер не отвечает:', error);
        if (statusDiv) {
            statusDiv.className = 'server-status';
            statusDiv.innerHTML = `🔴 Сервер не запущен! Запустите: node server.js`;
        }
        return false;
    }
}

// Создание комнаты
const createForm = document.getElementById('createRoomForm');
if (createForm) {
    createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const userName = document.getElementById('userName').value.trim();
        const videoUrl = document.getElementById('videoUrl').value.trim();
        const password = document.getElementById('roomPassword').value.trim();
        
        console.log('📤 Создание комнаты:', { userName, videoUrl, hasPassword: !!password });
        
        if (!userName) {
            alert('Введите имя');
            return;
        }
        
        const requestBody = { 
            userName, 
            videoUrl: videoUrl || null,
            password: password || null
        };
        
        if (selectedContentId) {
            requestBody.builtInContentId = selectedContentId;
        }
        
        try {
            const response = await fetch('/api/rooms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });
            
            console.log('📥 Статус:', response.status);
            
            const data = await response.json();
            console.log('📥 Данные:', data);
            
            if (!response.ok) {
                throw new Error(data.error || 'Ошибка');
            }
            
            localStorage.setItem('userId', data.userId);
            localStorage.setItem('userName', userName);
           
            window.location.href = `/room.html?roomId=${data.roomId}`;
            
        } catch (error) {
            console.error('❌ Ошибка:', error);
            alert('Ошибка: ' + error.message + '\n\nПроверьте, запущен ли сервер (node server.js)');
        }
    });
}

// Присоединение к комнате
const joinForm = document.getElementById('joinRoomForm');
if (joinForm) {
    joinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const userName = document.getElementById('joinUserName').value.trim();
        const roomId = document.getElementById('roomId').value.toUpperCase().trim();
        const password = document.getElementById('joinPassword').value;
        
        if (!userName || !roomId) {
            alert('Заполните все поля');
            return;
        }
        
        try {
            const verifyResponse = await fetch(`/api/rooms/${roomId}/verify`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password })
            });
            
            if (!verifyResponse.ok) {
                const error = await verifyResponse.json();
                if (verifyResponse.status === 401) {
                    document.getElementById('joinPasswordGroup').style.display = 'block';
                    alert('Неверный пароль');
                    return;
                }
                throw new Error(error.error || 'Ошибка доступа');
            }
            
            localStorage.setItem('userName', userName);
        
            window.location.href = `/room.html?roomId=${roomId}`;
            
        } catch (error) {
            console.error('❌ Ошибка:', error);
            alert('Ошибка: ' + error.message);
        }
    });
}

// Проверяем пароль при вводе ID комнаты
const roomIdInput = document.getElementById('roomId');
if (roomIdInput) {
    roomIdInput.addEventListener('blur', async () => {
        const roomId = roomIdInput.value.toUpperCase().trim();
        if (roomId.length < 4) return;
        
        try {
            const response = await fetch(`/api/rooms/${roomId}`);
            if (response.ok) {
                const room = await response.json();
                if (room.hasPassword) {
                    document.getElementById('joinPasswordGroup').style.display = 'block';
                } else {
                    document.getElementById('joinPasswordGroup').style.display = 'none';
                }
            }
        } catch (error) {
            document.getElementById('joinPasswordGroup').style.display = 'none';
        }
    });
}

// Запуск
checkServer();
checkPendingStream();
setInterval(checkServer, 5000);